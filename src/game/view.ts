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
import { loadBlenderEnemyAssets, type BlenderEnemy } from '../enemy/blenderEnemy';
import { ENEMY_MOTIONS } from '../enemy/enemyMotions';
import { ENEMIES, STAGE, type EnemyKind } from './rules';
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
  /** Blender sculpt driving this enemy once the GLB is loaded (else null). */
  blender: BlenderEnemy | null;
  alive: boolean;
  opacity: number;
}

interface Spark {
  group: THREE.Group;
  starMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  spin: number;
  scale: number;
}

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
  const enemyAssets = loadBlenderEnemyAssets({
    grunt: '/models/enemy-blender.glb',
    boss: '/models/enemy-blender-boss.glb',
  });
  const sparks: Spark[] = [];
  const sparkGroup = new THREE.Group();
  scene.add(sparkGroup);
  const starGeometry = createStarGeometry(5, 1, 0.4);
  const ringGeometry = new THREE.RingGeometry(0.34, 0.46, 28);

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
      blender: null,
      alive: true,
      opacity: 1,
    };
    // Swap in the Blender sculpt once the GLB is ready; the procedural meshes
    // stay as the fallback and are hidden (the rig keeps animating).
    void enemyAssets.then((assets) => {
      if (!actor.alive) return;
      const model = assets.instantiate(enemy.kind);
      if (!model) return;
      actor.blender = model;
      scene.add(model.root);
      rig.root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) child.visible = false;
      });
      model.sync(rig);
      model.setFlash(actor.flashOn);
      if (actor.opacity < 1) model.setOpacity(actor.opacity);
    });
    return actor;
  }

  function removeEnemyActor(actor: EnemyActor): void {
    actor.alive = false;
    actor.blender?.dispose();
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

  function spawnSpark(x: number, y: number, kind: 'player' | 'heavy' | 'enemy'): void {
    const starMat = new THREE.MeshBasicMaterial({
      color: kind === 'enemy' ? 0xffb3a0 : kind === 'heavy' ? 0xffe08a : 0xfff4cf,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: kind === 'enemy' ? 0xff6060 : kind === 'heavy' ? 0xff8a3d : 0xffb347,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const group = new THREE.Group();
    const star = new THREE.Mesh(starGeometry, starMat);
    const ring = new THREE.Mesh(ringGeometry, ringMat);
    group.add(ring, star);
    group.position.set(x, y, 0.55);
    group.renderOrder = 20;
    star.renderOrder = 21;
    ring.renderOrder = 20;
    sparkGroup.add(group);
    sparks.push({
      group,
      starMat,
      ringMat,
      age: 0,
      life: kind === 'heavy' ? 0.32 : 0.26,
      spin: (Math.random() - 0.5) * 1.6,
      scale: kind === 'heavy' ? 0.29 : kind === 'enemy' ? 0.19 : 0.22,
    });
  }

  // ------------------------------------------------------------------ camera helpers
  let camX = STAGE.cameraMinX;
  let viewTime = 0;
  let aspect = 16 / 9;

  function desiredCamX(state?: GameState): number {
    if (!state) return STAGE.cameraMinX;
    return Math.min(Math.max(state.player.x + LOOK_AHEAD, STAGE.cameraMinX), STAGE.cameraMaxX);
  }

  function applyCamera(shake: number): void {
    const sx = shake > 0 ? Math.sin(viewTime * 115) * shake * 0.55 : 0;
    const sy = shake > 0 ? Math.cos(viewTime * 97) * shake * 0.4 : 0;
    camera.position.set(camX + sx, CAMERA_Y + sy, CAMERA_Z);
    camera.lookAt(camX + sx * 0.25, LOOK_Y - sy * 0.25, 0);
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
          const angry = p.attack.id === 'high' ? 0.7 : p.attack.id === 'kick' ? 0.6 : 0.55;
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
      case 'attack':
        id = 'attack';
        key = `attack#${enemy.attackSerial}`;
        blend = 0.05;
        break;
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
    actor.blender?.sync(actor.rig);

    // Hit flash (white-hot emissive on all toon materials of this enemy).
    const flashing = enemy.flash > 0 && enemy.action !== 'defeated';
    if (flashing !== actor.flashOn) {
      actor.flashOn = flashing;
      for (const mat of actor.flashMats) {
        mat.emissive.setHex(flashing ? 0xffa765 : 0x000000);
        mat.emissiveIntensity = flashing ? 0.45 : 1;
      }
      actor.blender?.setFlash(flashing);
    }

    // HP bar.
    const def = ENEMIES[enemy.kind];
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
        actor.blender?.setOpacity(opacity);
      }
    }
  }

  function updateSparks(dt: number): void {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const spark = sparks[i]!;
      spark.age += dt;
      const t = Math.min(1, spark.age / spark.life);
      if (t >= 1) {
        sparkGroup.remove(spark.group);
        spark.starMat.dispose();
        spark.ringMat.dispose();
        sparks.splice(i, 1);
        continue;
      }
      const pop = 1 - (1 - Math.min(1, t * 2.2)) ** 3;
      const scale = spark.scale * (0.65 + 0.85 * pop);
      spark.group.scale.setScalar(scale);
      spark.group.rotation.z = spark.spin + t * 0.9;
      const opacity = 1 - t * t;
      spark.starMat.opacity = opacity;
      spark.ringMat.opacity = opacity * 0.9;
    }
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
        spawnSpark(event.x, event.heavy ? 1.34 : 1.1, event.heavy ? 'heavy' : 'player');
      } else if (event.type === 'enemy-hit') {
        spawnSpark(event.x, 1.15, 'enemy');
      }
    }

    // Camera follow (exponential smoothing, snapped on reset / first frame).
    const target = desiredCamX(state);
    camX += (target - camX) * (1 - Math.exp(-dt * 5.5));
    applyCamera(state.shake);

    updatePlayer(state, dt);
    syncEnemies(state, dt);
    updateSparks(dt);
  }

  function render(): void {
    renderer.render(scene, camera);
  }

  function reset(): void {
    for (const actor of enemies.values()) removeEnemyActor(actor);
    enemies.clear();
    for (const spark of sparks) {
      sparkGroup.remove(spark.group);
      spark.starMat.dispose();
      spark.ringMat.dispose();
    }
    sparks.length = 0;
    player.key = '';
    player.time = 0;
    camX = STAGE.cameraMinX;
    applyCamera(0);
  }

  function dispose(): void {
    window.removeEventListener('resize', resize);
    reset();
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
