import * as THREE from 'three';
import { Animator, type Motion } from '../character/animation';
import { applyPose } from '../character/applyPose';
import { groundFeet } from '../character/grounding';
import { createMaterials, type PlayerMaterials } from '../character/materials';
import { MOTIONS, WALK_GROUND_SPEED } from '../character/motions';
import type { Pose } from '../character/poses';
import { REACTIONS } from '../character/reactions';
import { createRig, type Rig } from '../character/rig';
import { buildEnemy } from '../enemy/buildEnemy';
import { ENEMY_MOTIONS } from '../enemy/enemyMotions';
import { ENEMIES, STAGE, type AttackId, type EnemyKind } from './rules';
import type { EnemyState, GameEvent, GameState } from './sim';
import { createGameStage, type GameStage } from './stage';

/** The VRM player model driven from the invisible pose rig. */
export interface PlayerModel {
  group: THREE.Group;
  retarget(rig: Rig, pose: Pose, dt: number, fistAmount?: number, expressions?: Record<string, number>): void;
}

export interface GameView {
  /** Starts the render loop calling onFrame once per animation frame. */
  start(onFrame: () => void): void;
  update(state: GameState, dt: number, events: GameEvent[]): void;
  render(): void;
  /** Attach the VRM player model (replaces any previously attached model). */
  setPlayerModel(model: PlayerModel): void;
  /** Called when a new run starts: clears transient actors and snaps the camera. */
  reset(): void;
  resize(): void;
  dispose(): void;
}

const CAMERA_Z = 6.4;
const CAMERA_Y = 2.0;
const LOOK_Y = 1.0;
const LOOK_AHEAD = 0.9;
const PLAYER_Z = 0.04;

const PLAYER_MOTIONS = new Map<string, Motion>([...MOTIONS, ...REACTIONS].map((m) => [m.id, m]));
const ALL_ENEMY_MOTIONS = new Map<string, Motion>(ENEMY_MOTIONS.map((m) => [m.id, m]));

interface PlayerActor {
  root: THREE.Group;
  rig: Rig;
  animator: Animator;
  key: string;
  time: number;
}

interface EnemyActor {
  id: number;
  kind: EnemyKind;
  root: THREE.Group;
  rig: Rig;
  animator: Animator;
  key: string;
  time: number;
  zOffset: number;
  flashMats: THREE.MeshToonMaterial[];
  allMats: THREE.Material[];
  flashOn: boolean;
  fading: boolean;
  bar: THREE.Group;
  barFill: THREE.Mesh;
  alive: boolean;
  opacity: number;
}

interface Spark {
  group: THREE.Group;
  mats: THREE.MeshBasicMaterial[];
  shards: Array<{ mesh: THREE.Mesh; vx: number; vy: number; spin: number }>;
  age: number;
  life: number;
  spin: number;
  scale: number;
}

interface Slash {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  spin: number;
  scale: number;
  baseRot: number;
  x: number;
  y: number;
  facing: 1 | -1;
}

/** Per-attack slash arc palette/timing (crescent flash spawned at activeStart). */
const SLASH_STYLES: Record<
  AttackId,
  { color: number; y: number; offset: number; scale: number; start: number; spin: number; life: number }
> = {
  punch: { color: 0xfff0c2, y: 1.1, offset: 0.36, scale: 0.62, start: -0.6, spin: 0.8, life: 0.18 },
  kick: { color: 0xffd27a, y: 1.05, offset: 0.4, scale: 0.72, start: -0.45, spin: 0.7, life: 0.2 },
  high: { color: 0xffc24a, y: 1.32, offset: 0.38, scale: 0.9, start: -0.3, spin: 1.1, life: 0.24 },
  low: { color: 0x7fe8ff, y: 0.55, offset: 0.42, scale: 0.75, start: -0.2, spin: 0.5, life: 0.2 },
  upper: { color: 0xff9ad5, y: 1.05, offset: 0.32, scale: 0.72, start: 0.5, spin: 1.0, life: 0.22 },
  rush: { color: 0x9fd4ff, y: 1.08, offset: 0.45, scale: 0.85, start: -0.2, spin: 0.7, life: 0.24 },
  elbow: { color: 0xffb070, y: 1.2, offset: 0.28, scale: 0.5, start: -0.5, spin: 0.8, life: 0.16 },
  knee: { color: 0xffd07a, y: 1.0, offset: 0.32, scale: 0.52, start: -0.25, spin: 0.5, life: 0.16 },
  axe: { color: 0xa8c8ff, y: 1.35, offset: 0.35, scale: 0.92, start: 1.15, spin: -0.9, life: 0.24 },
};

function createStarGeometry(points: number, outer: number, inner: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

export function createGameView(canvas: HTMLCanvasElement): GameView {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 140);
  camera.position.set(STAGE.cameraMinX, CAMERA_Y, CAMERA_Z);
  camera.lookAt(STAGE.cameraMinX, LOOK_Y, 0);

  // ------------------------------------------------------------------ stage
  const stageMats: PlayerMaterials = createMaterials();
  const stage: GameStage = createGameStage(stageMats);
  scene.add(stage.root, stage.backdrop);

  // ------------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight(0xffd9b8, 0x5d4b7c, 0.85);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffb27c, 3.0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 4.5;
  key.shadow.camera.bottom = -4.5;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 22;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  scene.add(key, key.target);

  const rim = new THREE.DirectionalLight(0x8f9cff, 1.4);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffc7a8, 0.5);
  scene.add(fill);

  // ------------------------------------------------------------------ player
  // Invisible pose rig: motions are applied to it and retargeted onto the VRM.
  const playerRig = createRig();
  playerRig.root.rotation.y = Math.PI / 2;
  playerRig.root.position.set(STAGE.startX, 0, PLAYER_Z);
  const player: PlayerActor = {
    root: playerRig.root,
    rig: playerRig,
    animator: new Animator([...MOTIONS, ...REACTIONS]),
    key: '',
    time: 0,
  };
  let playerModel: PlayerModel | null = null;

  // ------------------------------------------------------------------ enemies, bars, sparks
  const enemies = new Map<number, EnemyActor>();
  const sparks: Spark[] = [];
  const sparkGroup = new THREE.Group();
  scene.add(sparkGroup);
  const starGeometry = createStarGeometry(5, 1, 0.4);
  const ringGeometry = new THREE.RingGeometry(0.34, 0.46, 28);
  const shockRingGeometry = new THREE.RingGeometry(0.5, 0.545, 32);
  const coreGeometry = new THREE.CircleGeometry(0.24, 20);
  const shardGeometry = new THREE.PlaneGeometry(0.05, 0.18);
  shardGeometry.translate(0, 0.09, 0);
  const slashGeometry = new THREE.RingGeometry(0.6, 0.92, 30, 1, -0.95, 1.9);
  const slashGroup = new THREE.Group();
  scene.add(slashGroup);
  const slashes: Slash[] = [];

  // Ambient glowing embers / dust motes drifting across the sunset stage.
  const moteCount = 80;
  const motePositions = new Float32Array(moteCount * 3);
  const moteDrift = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3] = (Math.random() - 0.5) * 15;
    motePositions[i * 3 + 1] = 0.15 + Math.random() * 3.6;
    motePositions[i * 3 + 2] = -2.4 + Math.random() * 5.6;
    moteDrift[i * 3] = (Math.random() - 0.5) * 0.24;
    moteDrift[i * 3 + 1] = 0.06 + Math.random() * 0.18;
    moteDrift[i * 3 + 2] = (Math.random() - 0.5) * 0.1;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteCanvas = document.createElement('canvas');
  moteCanvas.width = 32;
  moteCanvas.height = 32;
  const moteCtx = moteCanvas.getContext('2d');
  if (moteCtx) {
    const grad = moteCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,245,210,1)');
    grad.addColorStop(0.35, 'rgba(255,200,130,0.75)');
    grad.addColorStop(1, 'rgba(255,150,90,0)');
    moteCtx.fillStyle = grad;
    moteCtx.fillRect(0, 0, 32, 32);
  }
  const moteTex = new THREE.CanvasTexture(moteCanvas);
  const moteMat = new THREE.PointsMaterial({
    size: 0.11,
    map: moteTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    color: 0xffe2b0,
    sizeAttenuation: true,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  scene.add(motes);

  // Screen-space impact feedback (flash overlay + combo popup).
  const parentEl = canvas.parentElement;
  const flashEl = document.createElement('div');
  flashEl.className = 'hit-flash';
  flashEl.setAttribute('aria-hidden', 'true');
  parentEl?.appendChild(flashEl);
  const comboEl = document.createElement('div');
  comboEl.className = 'combo-pop';
  comboEl.setAttribute('aria-hidden', 'true');
  parentEl?.appendChild(comboEl);
  let flashLevel = 0;
  let camKick = 0;
  let comboCount = 0;
  let comboTimer = 0;
  let lastSlashSerial = -1;

  function createHpBar(): { bar: THREE.Group; fill: THREE.Mesh } {
    const bar = new THREE.Group();
    const background = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.066),
      new THREE.MeshBasicMaterial({ color: 0x261d36, transparent: true, opacity: 0.86, depthWrite: false }),
    );
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.036), new THREE.MeshBasicMaterial({ color: 0xff7f52 }));
    fill.position.z = 0.002;
    bar.add(background, fill);
    return { bar, fill };
  }

  function createEnemyActor(enemy: EnemyState): EnemyActor {
    const rig = createRig();
    const mats = createMaterials();
    buildEnemy(rig, mats, enemy.kind);
    const def = ENEMIES[enemy.kind];
    rig.root.scale.setScalar(def.scale);
    rig.root.rotation.y = enemy.facing === 1 ? Math.PI / 2 : -Math.PI / 2;
    const zOffset = -0.04 - (enemy.id % 2) * 0.06;
    rig.root.position.set(enemy.x, 0, zOffset);
    rig.root.name = `enemy-${enemy.id}`;
    scene.add(rig.root);

    const allMats = new Set<THREE.Material>();
    rig.root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.material) {
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of list) allMats.add(m);
      }
    });
    const allMatList = [...allMats];
    const flashMats = allMatList.filter((m): m is THREE.MeshToonMaterial => (m as THREE.MeshToonMaterial).isMeshToonMaterial === true);

    const { bar, fill } = createHpBar();
    bar.position.set(enemy.x, 1.66 * def.scale, zOffset + 0.03);
    scene.add(bar);

    const actor: EnemyActor = {
      id: enemy.id,
      kind: enemy.kind,
      root: rig.root,
      rig,
      animator: new Animator(ENEMY_MOTIONS),
      key: '',
      time: 0,
      zOffset,
      flashMats,
      allMats: allMatList,
      flashOn: false,
      fading: false,
      bar,
      barFill: fill,
      alive: true,
      opacity: 1,
    };
    return actor;
  }

  function removeEnemyActor(actor: EnemyActor): void {
    actor.alive = false;
    scene.remove(actor.root);
    scene.remove(actor.bar);
    actor.bar.children.forEach((child) => {
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      (mesh.material as THREE.Material | undefined)?.dispose();
    });
    actor.root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    actor.allMats.forEach((m) => m.dispose());
  }

  function spawnSpark(x: number, y: number, kind: 'player' | 'heavy' | 'enemy' | 'kill'): void {
    const palette =
      kind === 'enemy'
        ? { star: 0xffc0b0, ring: 0xff5f5f, core: 0xffffff }
        : kind === 'kill'
          ? { star: 0xfff6d8, ring: 0xff4f7a, core: 0xffffff }
          : kind === 'heavy'
            ? { star: 0xfff0b0, ring: 0xff8b3d, core: 0xffffff }
            : { star: 0xfff4cf, ring: 0xffc25e, core: 0xffffff };
    const mats: THREE.MeshBasicMaterial[] = [];
    const mk = (color: number, opacity = 1): THREE.MeshBasicMaterial => {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      mat.userData.base = opacity;
      mats.push(mat);
      return mat;
    };
    const group = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, mat: THREE.MeshBasicMaterial, rot = 0, order = 20): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.z = rot;
      mesh.renderOrder = order;
      group.add(mesh);
      return mesh;
    };
    add(coreGeometry, mk(palette.core, 0.9), 0, 19);
    add(ringGeometry, mk(palette.ring, 0.95), 0, 20);
    add(shockRingGeometry, mk(palette.star, 0.8), 0, 19);
    add(starGeometry, mk(palette.star), 0, 22);
    add(starGeometry, mk(palette.core, 0.85), Math.PI / 5, 21);
    const big = kind === 'heavy' || kind === 'kill';
    const count = big ? 13 : 7;
    const shards: Spark['shards'] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const speed = (big ? 2.7 : 1.9) * (0.55 + Math.random() * 0.75);
      const mesh = add(shardGeometry, mk(i % 3 === 0 ? palette.ring : palette.star, 0.95), angle - Math.PI / 2, 23);
      mesh.scale.setScalar(0.7 + Math.random() * 0.8);
      shards.push({
        mesh,
        vx: Math.cos(angle) * speed * 0.55,
        vy: Math.sin(angle) * speed * 0.55,
        spin: (Math.random() - 0.5) * 14,
      });
    }
    group.position.set(x, y, 0.55);
    sparkGroup.add(group);
    sparks.push({
      group,
      mats,
      shards,
      age: 0,
      life: big ? 0.42 : 0.32,
      spin: (Math.random() - 0.5) * 1.8,
      scale: kind === 'kill' ? 0.5 : kind === 'heavy' ? 0.38 : kind === 'enemy' ? 0.24 : 0.27,
    });
  }

  function disposeSpark(spark: Spark): void {
    sparkGroup.remove(spark.group);
    for (const mat of spark.mats) mat.dispose();
  }

  function triggerFlash(kind: 'light' | 'heavy' | 'kill' | 'enemy'): void {
    const bg =
      kind === 'enemy'
        ? 'radial-gradient(circle at 50% 50%, rgba(255,80,80,0.55), rgba(160,20,40,0) 72%)'
        : kind === 'kill'
          ? 'radial-gradient(circle at 55% 44%, rgba(255,255,240,1), rgba(255,170,90,0.8) 32%, rgba(255,80,120,0) 78%)'
          : kind === 'heavy'
            ? 'radial-gradient(circle at 55% 45%, rgba(255,248,215,0.95), rgba(255,160,80,0.62) 34%, rgba(255,90,60,0) 76%)'
            : 'radial-gradient(circle at 55% 45%, rgba(255,250,235,0.72), rgba(255,200,120,0) 62%)';
    flashEl.style.background = bg;
    flashLevel = Math.max(flashLevel, kind === 'kill' ? 0.95 : kind === 'heavy' ? 0.72 : kind === 'enemy' ? 0.5 : 0.32);
  }

  function registerHit(killed: boolean): void {
    if (comboTimer <= 0) comboCount = 0;
    comboCount += 1;
    comboTimer = 1.6;
    const count = comboCount;
    comboEl.textContent = killed ? `K.O.!! ${count} HIT` : count >= 2 ? `${count} HIT COMBO!` : 'HIT!';
    comboEl.classList.remove('is-show', 'is-kill', 'is-big');
    void comboEl.offsetWidth; // restart the CSS pop animation
    if (killed) comboEl.classList.add('is-kill');
    else if (count >= 3) comboEl.classList.add('is-big');
    comboEl.classList.add('is-show');
  }

  function spawnSlash(state: GameState): void {
    const p = state.player;
    const attack = p.attack;
    if (p.action !== 'attack' || !attack) return;
    if (p.attackSerial === lastSlashSerial) return;
    if (p.actionTime + 1e-9 < attack.activeStart) return;
    lastSlashSerial = p.attackSerial;
    const style = SLASH_STYLES[attack.id];
    const copies = attack.heavy ? 2 : 1;
    for (let k = 0; k < copies; k++) {
      const mat = new THREE.MeshBasicMaterial({
        color: style.color,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(slashGeometry, mat);
      mesh.renderOrder = 18;
      slashGroup.add(mesh);
      slashes.push({
        mesh,
        mat,
        age: 0,
        life: style.life * (1 - k * 0.15),
        spin: style.spin * (k ? -0.6 : 1),
        scale: style.scale * (1 - k * 0.25),
        baseRot: style.start + k * 0.45,
        x: p.x + p.facing * (style.offset + k * 0.1),
        y: style.y + k * 0.05,
        facing: p.facing,
      });
    }
  }

  // ------------------------------------------------------------------ camera helpers
  let camX = STAGE.cameraMinX;
  let viewTime = 0;
  let aspect = 16 / 9;

  function desiredCamX(state?: GameState): number {
    if (!state) return STAGE.cameraMinX;
    return Math.min(Math.max(state.player.x + LOOK_AHEAD, STAGE.cameraMinX), STAGE.cameraMaxX);
  }

  function applyCamera(shake: number, kick = 0): void {
    const sx = shake > 0 ? Math.sin(viewTime * 115) * shake * 0.85 : 0;
    const sy = shake > 0 ? Math.cos(viewTime * 97) * shake * 0.6 : 0;
    camera.position.set(camX + sx, CAMERA_Y + sy, CAMERA_Z - kick * 1.2);
    camera.lookAt(camX + sx * 0.3, LOOK_Y - sy * 0.3, 0);
    if (shake > 0) camera.rotateZ(Math.sin(viewTime * 150) * shake * 0.4);
    key.position.set(camX - 3.2, 5.2, 5.2);
    key.target.position.set(camX, 0.9, 0);
    rim.position.set(camX + 2.6, 3.4, -5.5);
    fill.position.set(camX + 3.6, 1.6, 4.2);
    stage.followCamera(camX, aspect);
  }

  function resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    aspect = width / Math.max(1, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = aspect;
    // Open the lens on narrow / portrait screens so the one-lane fight still fits.
    camera.fov = aspect >= 1.3 ? 30 : 30 + (1.3 - aspect) * 22;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  // ------------------------------------------------------------------ animation drivers
  function updatePlayer(state: GameState, dt: number): void {
    const p = state.player;
    let id = 'idle';
    let key = 'idle';
    let speed = 1;
    let blend = 0.1;

    if (state.phase === 'gameover' || p.action === 'down') {
      id = 'down';
      key = 'down';
      blend = 0.04;
    } else if (p.action === 'attack' && p.attack) {
      id = p.attack.motion;
      key = `${id}#${p.attackSerial}`;
      speed = p.attack.speed;
      blend = 0.05;
    } else if (p.action === 'hurt') {
      id = 'hurt';
      key = 'hurt';
      speed = 0.42 / STAGE.hurtTime;
      blend = 0.04;
    } else if (state.phase === 'playing' && p.action === 'walk') {
      id = 'walk';
      key = 'walk';
      // Play the walk in sync with the ground speed so the planted foot does not skid.
      speed = STAGE.playerSpeed / WALK_GROUND_SPEED;
      blend = 0.13;
    }

    if (key !== player.key) {
      if (PLAYER_MOTIONS.has(id)) player.animator.play(id, { blendDuration: player.key === '' ? 0 : blend, speed });
      player.key = key;
    }
    player.time += dt;
    const pose = player.animator.update(dt);
    applyPose(player.rig, pose);
    player.root.position.set(p.x, 0, PLAYER_Z);
    player.root.rotation.y = p.facing === 1 ? Math.PI / 2 : -Math.PI / 2;
    groundFeet(player.rig, 0, dt);
    if (playerModel) {
      playerModel.group.position.copy(player.root.position);
      playerModel.group.rotation.copy(player.root.rotation);
      const expressions = ((): Record<string, number> => {
        if (p.action === 'down') return { sad: 0.55, blink: 1 };
        if (p.action === 'attack' && p.attack) {
          const inWindow = p.actionTime >= p.attack.activeStart && p.actionTime <= p.attack.activeEnd;
          const angry = p.attack.id === 'high' || p.attack.id === 'upper' || p.attack.id === 'rush' || p.attack.id === 'axe' ? 0.7 : p.attack.id === 'kick' || p.attack.id === 'low' || p.attack.id === 'knee' || p.attack.id === 'elbow' ? 0.6 : 0.55;
          return { angry, aa: inWindow ? 0.45 : 0.1 };
        }
        if (p.action === 'hurt') return { surprised: 0.5, sad: 0.35, oh: 0.45, blink: 1 };
        if (p.action === 'walk') return { relaxed: 0.25 };
        return { relaxed: 0.4 };
      })();
      playerModel.retarget(player.rig, pose, dt, p.action === 'hurt' ? 0.75 : p.action === 'down' ? 0.55 : p.action === 'walk' ? 0.85 : p.action === 'idle' ? 0.85 : 1, expressions);
    }
  }

  function updateEnemy(actor: EnemyActor, enemy: EnemyState, dt: number): void {
    let id = 'idle';
    let key = 'idle';
    let speed = 1;
    let blend = 0.13;

    switch (enemy.action) {
      case 'approach':
        id = 'walk';
        key = 'walk';
        blend = 0.14;
        break;
      case 'attack': {
        const def = ENEMIES[enemy.kind];
        const move = def.attacks.find((m) => m.id === enemy.attackId) ?? def.attacks[0];
        id = move?.motion ?? 'attack';
        key = `${id}#${enemy.attackSerial}`;
        blend = 0.05;
        break;
      }
      case 'hurt':
        id = 'hurt';
        key = 'hurt';
        blend = 0.04;
        break;
      case 'getup':
        id = 'getup';
        key = 'getup';
        blend = 0.06;
        break;
      case 'down':
      case 'defeated':
        id = 'down';
        key = 'down';
        blend = 0.05;
        break;
      default:
        break;
    }

    if (key !== actor.key) {
      if (ALL_ENEMY_MOTIONS.has(id)) actor.animator.play(id, { blendDuration: actor.key === '' ? 0 : blend, speed });
      actor.key = key;
    }
    actor.time += dt;
    const pose = actor.animator.update(dt);
    applyPose(actor.rig, pose);
    actor.root.position.set(enemy.x, 0, actor.zOffset);
    actor.root.rotation.y = enemy.facing === 1 ? Math.PI / 2 : -Math.PI / 2;
    groundFeet(actor.rig, 0, dt);

    // Hit flash (white-hot emissive + brief scale pop on all toon materials).
    const def = ENEMIES[enemy.kind];
    const flashing = enemy.flash > 0 && enemy.action !== 'defeated';
    if (flashing !== actor.flashOn) {
      actor.flashOn = flashing;
      for (const mat of actor.flashMats) {
        mat.emissive.setHex(flashing ? 0xfff0c8 : 0x000000);
        mat.emissiveIntensity = flashing ? 0.9 : 1;
      }
    }
    actor.rig.root.scale.setScalar(def.scale * (1 + Math.max(0, enemy.flash) * 0.55));

    // HP bar.
    const visible = enemy.hp > 0 && enemy.action !== 'defeated';
    actor.bar.visible = visible;
    if (visible) {
      actor.bar.position.set(enemy.x, 1.66 * def.scale, actor.zOffset + 0.03);
      const ratio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
      actor.barFill.scale.x = Math.max(0.001, ratio);
      actor.barFill.position.x = -0.2 * (1 - ratio);
    }

    // Fade out defeated bodies during the last moments before they are removed.
    if (enemy.action === 'defeated') {
      const fadeLength = 0.45;
      const fadeStart = def.defeatTime - fadeLength;
      if (enemy.actionTime > fadeStart) {
        const opacity = Math.max(0, Math.min(1, (def.defeatTime - enemy.actionTime) / fadeLength));
        if (!actor.fading) {
          actor.fading = true;
          for (const mat of actor.allMats) {
            mat.transparent = true;
            mat.needsUpdate = true;
          }
        }
        for (const mat of actor.allMats) mat.opacity = opacity;
        actor.opacity = opacity;
      }
    }
  }

  function updateSparks(dt: number): void {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const spark = sparks[i]!;
      spark.age += dt;
      const t = Math.min(1, spark.age / spark.life);
      if (t >= 1) {
        disposeSpark(spark);
        sparks.splice(i, 1);
        continue;
      }
      const pop = 1 - (1 - Math.min(1, t * 2.4)) ** 3;
      const scale = spark.scale * (0.6 + 0.95 * pop);
      spark.group.scale.setScalar(scale);
      spark.group.rotation.z = spark.spin + t * 0.9;
      const fade = (1 - t) * (1 - t);
      for (const mat of spark.mats) mat.opacity = (mat.userData.base as number) * fade;
      for (const shard of spark.shards) {
        shard.vy -= 3.2 * dt;
        shard.mesh.position.x += shard.vx * dt;
        shard.mesh.position.y += shard.vy * dt;
        shard.mesh.rotation.z += shard.spin * dt;
        shard.mesh.scale.setScalar(1 - t * 0.6);
      }
    }
  }

  function updateSlashes(dt: number): void {
    for (let i = slashes.length - 1; i >= 0; i--) {
      const slash = slashes[i]!;
      slash.age += dt;
      const t = Math.min(1, slash.age / slash.life);
      if (t >= 1) {
        slashGroup.remove(slash.mesh);
        slash.mat.dispose();
        slashes.splice(i, 1);
        continue;
      }
      const grow = 1 - (1 - t) ** 2;
      const scale = slash.scale * (0.62 + 0.55 * grow);
      slash.mesh.position.set(slash.x + slash.facing * 0.12 * t, slash.y, 0.46);
      slash.mesh.scale.set(slash.facing * scale, scale, 1);
      slash.mesh.rotation.z = slash.baseRot + slash.spin * t;
      slash.mat.opacity = (1 - t) * 0.95;
    }
  }

  function updateMotes(dt: number, camCenterX: number): void {
    motes.position.x = camCenterX;
    for (let i = 0; i < moteCount; i++) {
      const ix = i * 3;
      let x = motePositions[ix]! + moteDrift[ix]! * dt;
      let y = motePositions[ix + 1]! + moteDrift[ix + 1]! * dt;
      const z = motePositions[ix + 2]! + moteDrift[ix + 2]! * dt;
      if (y > 3.9) {
        y = 0.1;
        x = (Math.random() - 0.5) * 15;
      }
      if (x > 7.5) x -= 15;
      else if (x < -7.5) x += 15;
      motePositions[ix] = x;
      motePositions[ix + 1] = y;
      motePositions[ix + 2] = z;
    }
    (moteGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  function syncEnemies(state: GameState, dt: number): void {
    const alive = new Set<number>();
    for (const enemy of state.enemies) {
      alive.add(enemy.id);
      let actor = enemies.get(enemy.id);
      if (!actor) {
        actor = createEnemyActor(enemy);
        enemies.set(enemy.id, actor);
      }
      updateEnemy(actor, enemy, dt);
    }
    for (const [id, actor] of enemies) {
      if (!alive.has(id)) {
        removeEnemyActor(actor);
        enemies.delete(id);
      }
    }
  }

  function update(state: GameState, dt: number, events: GameEvent[]): void {
    viewTime += dt;

    for (const event of events) {
      if (event.type === 'player-hit') {
        spawnSpark(event.x, event.heavy ? 1.35 : 1.1, event.killed ? 'kill' : event.heavy ? 'heavy' : 'player');
        camKick = Math.max(camKick, event.killed ? 0.2 : event.heavy ? 0.15 : 0.06);
        triggerFlash(event.killed ? 'kill' : event.heavy ? 'heavy' : 'light');
        registerHit(event.killed);
      } else if (event.type === 'enemy-hit') {
        spawnSpark(event.x, 1.15, 'enemy');
        camKick = Math.max(camKick, 0.16);
        triggerFlash('enemy');
        comboTimer = 0;
        comboCount = 0;
      }
    }
    comboTimer = Math.max(0, comboTimer - dt);
    if (comboTimer <= 0) comboCount = 0;
    flashLevel = Math.max(0, flashLevel - dt * 3.4);
    flashEl.style.opacity = flashLevel.toFixed(3);
    camKick *= Math.exp(-dt * 9);

    // Camera follow (exponential smoothing, snapped on reset / first frame).
    const target = desiredCamX(state);
    camX += (target - camX) * (1 - Math.exp(-dt * 5.5));
    applyCamera(state.shake, camKick);

    spawnSlash(state);
    updatePlayer(state, dt);
    syncEnemies(state, dt);
    updateSparks(dt);
    updateSlashes(dt);
    updateMotes(dt, camX);
  }

  function render(): void {
    renderer.render(scene, camera);
  }

  function reset(): void {
    for (const actor of enemies.values()) removeEnemyActor(actor);
    enemies.clear();
    for (const spark of sparks) disposeSpark(spark);
    sparks.length = 0;
    for (const slash of slashes) {
      slashGroup.remove(slash.mesh);
      slash.mat.dispose();
    }
    slashes.length = 0;
    player.key = '';
    player.time = 0;
    camX = STAGE.cameraMinX;
    camKick = 0;
    flashLevel = 0;
    comboCount = 0;
    comboTimer = 0;
    lastSlashSerial = -1;
    flashEl.style.opacity = '0';
    comboEl.classList.remove('is-show', 'is-kill', 'is-big');
    applyCamera(0);
  }

  function dispose(): void {
    window.removeEventListener('resize', resize);
    reset();
    flashEl.remove();
    comboEl.remove();
    starGeometry.dispose();
    ringGeometry.dispose();
    shockRingGeometry.dispose();
    coreGeometry.dispose();
    shardGeometry.dispose();
    slashGeometry.dispose();
    moteGeo.dispose();
    moteTex.dispose();
    moteMat.dispose();
    renderer.setAnimationLoop(null);
    renderer.dispose();
  }

  reset();
  return {
    setPlayerModel(model): void {
      if (playerModel) playerModel.group.removeFromParent();
      playerModel = model;
      scene.add(playerModel.group);
    },
    start(onFrame: () => void): void {
      renderer.setAnimationLoop(onFrame);
    },
    update,
    render,
    reset,
    resize,
    dispose,
  };
}
