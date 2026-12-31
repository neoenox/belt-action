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
import { ENEMIES, SPECIAL_GAUGE_MAX, STAGE, findHoldDef, type AttackId, type EnemyKind } from './rules';
import { shouldCommitMotionKey } from './motionPolicy';
import type { EnemyState, GameEvent, GameState } from './sim';
import { createGameStage, type GameStage } from './stage';

/** The VRM player model driven from the invisible pose rig. */
export interface PlayerModel {
  group: THREE.Group;
  retarget(rig: Rig, pose: Pose, dt: number, fistAmount?: number, expressions?: Record<string, number>): void;
  /** Normalized bone nodes (VRM bone name -> node), when the model exposes them. */
  bones?: Map<string, THREE.Object3D>;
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
  /** Live effect/pool counts for performance checks and debug hooks. */
  stats(): {
    active: { sparks: number; slashes: number; trails: number; rings: number; pillars: number; bolts: number };
    pooled: { bolts: number; ringMaterials: number; pillarMaterials: number };
    gpu: { geometries: number; textures: number };
  };
  /** World-space joint positions for debug/tuning (dev hook). */
  probe(): {
    player: Record<string, [number, number, number]>;
    enemies: Record<number, Record<string, [number, number, number]>>;
  };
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
  emissiveMode: 'none' | 'hit';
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

interface TrailPoint {
  x: number;
  y: number;
  t: number;
}

interface AttackTrail {
  serial: number;
  color: THREE.Color;
  width: number;
  points: TrailPoint[];
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
  positions: Float32Array;
  colors: Float32Array;
  active: boolean;
}

interface ShockRingFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  scale: number;
}

interface PillarFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
}

interface HitLightFx {
  light: THREE.PointLight;
  age: number;
  life: number;
  peak: number;
}

interface BoltFx {
  line: THREE.LineSegments;
  geo: THREE.BufferGeometry;
  mat: THREE.LineBasicMaterial;
  age: number;
  life: number;
}

/** Trailing-ribbon style per attack: which limb joint to trace and its glow. */
const TRAIL_STYLES: Record<AttackId, { color: number; width: number; joint: string }> = {
  punch: { color: 0xffe9a8, width: 0.085, joint: 'handR' },
  kick: { color: 0xffd27a, width: 0.105, joint: 'footR' },
  high: { color: 0xffc24a, width: 0.13, joint: 'footR' },
  low: { color: 0x7fe8ff, width: 0.105, joint: 'footR' },
  upper: { color: 0xff9ad5, width: 0.095, joint: 'handR' },
  rush: { color: 0x9fd4ff, width: 0.115, joint: 'handR' },
  elbow: { color: 0xffb070, width: 0.08, joint: 'forearmR' },
  knee: { color: 0xffd07a, width: 0.105, joint: 'shinR' },
  axe: { color: 0xa8c8ff, width: 0.135, joint: 'footR' },
  special: { color: 0xfff0a0, width: 0.19, joint: 'footR' },
};
const TRAIL_MAX = 48;
const TRAIL_AGE = 0.17;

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
  special: { color: 0xffe27a, y: 1.25, offset: 0.34, scale: 1.25, start: 0.85, spin: -1.2, life: 0.32 },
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
  // Smoothed presentation position: eases grab yanks / slam knockback in the
  // viewer while normal walking snaps exactly to the simulated x/z.
  let smoothedPlayerX: number = STAGE.startX;
  let smoothedPlayerZ: number = PLAYER_Z;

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

  // Attack ribbons (world-space XY, additive vertex colours).
  const trailGroup = new THREE.Group();
  scene.add(trailGroup);
  const trails: AttackTrail[] = [];
  let currentTrail: AttackTrail | null = null;
  const trailJointPos = new THREE.Vector3();

  // Shockwave rings (billboard + flat ground ring) and kill light pillars.
  const waveRingGeometry = new THREE.RingGeometry(0.52, 0.585, 40);
  const shockRings: ShockRingFx[] = [];
  const shockRingGroup = new THREE.Group();
  scene.add(shockRingGroup);
  const pillars: PillarFx[] = [];
  const pillarGroup = new THREE.Group();
  scene.add(pillarGroup);
  const pillarGeometry = new THREE.PlaneGeometry(0.42, 4.6);
  const pillarCanvas = document.createElement('canvas');
  pillarCanvas.width = 64;
  pillarCanvas.height = 128;
  const pillarCtx = pillarCanvas.getContext('2d');
  if (pillarCtx) {
    const vGrad = pillarCtx.createLinearGradient(0, 0, 0, 128);
    vGrad.addColorStop(0, 'rgba(255,255,255,0)');
    vGrad.addColorStop(0.22, 'rgba(255,255,255,0.85)');
    vGrad.addColorStop(0.45, 'rgba(255,255,255,1)');
    vGrad.addColorStop(0.75, 'rgba(255,255,255,0.55)');
    vGrad.addColorStop(1, 'rgba(255,255,255,0)');
    pillarCtx.fillStyle = vGrad;
    pillarCtx.fillRect(0, 0, 64, 128);
    pillarCtx.globalCompositeOperation = 'destination-in';
    const hGrad = pillarCtx.createLinearGradient(0, 0, 64, 0);
    hGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(0.5, 'rgba(0,0,0,1)');
    hGrad.addColorStop(1, 'rgba(0,0,0,0)');
    pillarCtx.fillStyle = hGrad;
    pillarCtx.fillRect(0, 0, 64, 128);
  }
  const pillarTexture = new THREE.CanvasTexture(pillarCanvas);

  // Dynamic impact lights (real scene illumination on hit).
  const hitLights: HitLightFx[] = [0, 1, 2].map(() => {
    const light = new THREE.PointLight(0xffd9a0, 0, 7, 2);
    light.position.set(0, 1.3, 1.5);
    scene.add(light);
    return { light, age: 1, life: 1, peak: 0 };
  });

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

  // Sun halo + horizontal lens streak in the sunset sky.
  const streakCanvas = document.createElement('canvas');
  streakCanvas.width = 256;
  streakCanvas.height = 32;
  const streakCtx = streakCanvas.getContext('2d');
  if (streakCtx) {
    const g = streakCtx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    streakCtx.fillStyle = g;
    streakCtx.fillRect(0, 0, 256, 32);
    streakCtx.globalCompositeOperation = 'destination-in';
    const vg = streakCtx.createLinearGradient(0, 0, 0, 32);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.5, 'rgba(0,0,0,1)');
    vg.addColorStop(1, 'rgba(0,0,0,0)');
    streakCtx.fillStyle = vg;
    streakCtx.fillRect(0, 0, 256, 32);
  }
  const sunStreakTex = new THREE.CanvasTexture(streakCanvas);
  const sunHaloMat = new THREE.SpriteMaterial({
    map: moteTex,
    color: 0xffe4ac,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sunHalo = new THREE.Sprite(sunHaloMat);
  sunHalo.scale.set(9, 9, 1);
  sunHalo.position.set(7.2, 3.2, -27.1);
  scene.add(sunHalo);
  const sunStreakMat = new THREE.SpriteMaterial({
    map: sunStreakTex,
    color: 0xffd9a0,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sunStreak = new THREE.Sprite(sunStreakMat);
  sunStreak.scale.set(11, 1.3, 1);
  sunStreak.position.set(7.2, 3.2, -27.0);
  scene.add(sunStreak);

  // Glowing head for the active attack ribbon + combo aura sprite/light.
  const trailGlowMat = new THREE.SpriteMaterial({
    map: moteTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const trailGlow = new THREE.Sprite(trailGlowMat);
  trailGlow.renderOrder = 24;
  trailGlow.scale.setScalar(0.4);
  scene.add(trailGlow);
  const comboGlowMat = new THREE.SpriteMaterial({
    map: moteTex,
    color: 0xffd27a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const comboGlow = new THREE.Sprite(comboGlowMat);
  comboGlow.position.set(0, 1.15, 0.85);
  comboGlow.renderOrder = 15;
  scene.add(comboGlow);
  const comboAura = new THREE.PointLight(0xffd27a, 0, 6.5, 2);
  scene.add(comboAura);
  // Whole-scene light pulse tied to screen flashes (finisher / special white-outs).
  const flashLight = new THREE.DirectionalLight(0xfff0d8, 0);
  flashLight.position.set(-2.5, 3.8, 6);
  scene.add(flashLight);

  // Electric crackle bolts.
  const bolts: BoltFx[] = [];
  const boltGroup = new THREE.Group();
  // Reuse the short-lived GPU objects instead of allocating/disposing them on
  // every hit: heavy combos and finishers spawn dozens per second.
  const boltPool: Array<{ geo: THREE.BufferGeometry; mat: THREE.LineBasicMaterial }> = [];
  const ringMatPool: THREE.MeshBasicMaterial[] = [];
  const pillarMatPool: THREE.MeshBasicMaterial[] = [];

  function acquireBolt(color: number): { geo: THREE.BufferGeometry; mat: THREE.LineBasicMaterial } {
    const pooled = boltPool.pop();
    if (pooled) {
      pooled.mat.color.setHex(color);
      pooled.mat.opacity = 0.95;
      return pooled;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    return { geo, mat };
  }

  function fillBolt(bolt: { geo: THREE.BufferGeometry }, pts: number[]): void {
    const attr = bolt.geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pts.length / 3; i++) attr.setXYZ(i, pts[i * 3]!, pts[i * 3 + 1]!, pts[i * 3 + 2]!);
    attr.needsUpdate = true;
    bolt.geo.setDrawRange(0, pts.length / 3);
  }

  function releaseBolt(bolt: BoltFx): void {
    boltGroup.remove(bolt.line);
    if (boltPool.length < 24) boltPool.push({ geo: bolt.geo, mat: bolt.mat });
    else {
      bolt.geo.dispose();
      bolt.mat.dispose();
    }
  }
  scene.add(boltGroup);
  const COMBO_HOLD_TIME = 1.6;
  const COMBO_COLORS = [0xfff2c8, 0xffd27a, 0xff9f4a, 0xff6fb0, 0xc08bff, 0x7fe8ff, 0xfff07a, 0xff6a5a];
  function comboColor(count: number): number {
    return COMBO_COLORS[Math.min(count, COMBO_COLORS.length - 1)] ?? COMBO_COLORS[COMBO_COLORS.length - 1]!;
  }

  // Screen-space impact feedback (flash overlay + combo meter).
  const parentEl = canvas.parentElement;
  const flashEl = document.createElement('div');
  flashEl.className = 'hit-flash';
  flashEl.setAttribute('aria-hidden', 'true');
  parentEl?.appendChild(flashEl);
  const comboWrap = document.createElement('div');
  comboWrap.className = 'combo-meter';
  comboWrap.setAttribute('aria-hidden', 'true');
  comboWrap.dataset.tier = '1';
  const comboNumEl = document.createElement('span');
  comboNumEl.className = 'combo-meter__num';
  comboNumEl.textContent = '1';
  const comboBody = document.createElement('span');
  comboBody.className = 'combo-meter__body';
  const comboHitEl = document.createElement('span');
  comboHitEl.className = 'combo-meter__hit';
  comboHitEl.textContent = 'HIT';
  const comboRankEl = document.createElement('span');
  comboRankEl.className = 'combo-meter__rank';
  const comboDmgEl = document.createElement('span');
  comboDmgEl.className = 'combo-meter__dmg';
  const comboBar = document.createElement('span');
  comboBar.className = 'combo-meter__bar';
  const comboBarFill = document.createElement('span');
  comboBarFill.className = 'combo-meter__barfill';
  comboBar.append(comboBarFill);
  comboBody.append(comboHitEl, comboRankEl, comboDmgEl);
  comboWrap.append(comboNumEl, comboBody, comboBar);
  parentEl?.appendChild(comboWrap);
  const gaugeEl = document.createElement('div');
  gaugeEl.className = 'special-gauge';
  gaugeEl.setAttribute('aria-hidden', 'true');
  const gaugeName = document.createElement('span');
  gaugeName.className = 'special-gauge__name';
  gaugeName.textContent = '必殺・昇龍脚';
  const gaugeKey = document.createElement('kbd');
  gaugeKey.className = 'special-gauge__key';
  gaugeKey.textContent = 'O';
  const gaugeBar = document.createElement('span');
  gaugeBar.className = 'special-gauge__bar';
  const gaugeFill = document.createElement('span');
  gaugeFill.className = 'special-gauge__fill';
  gaugeBar.append(gaugeFill);
  gaugeEl.append(gaugeName, gaugeKey, gaugeBar);
  parentEl?.appendChild(gaugeEl);
  // Hold escape gauge: shown while pinned, fills as the player mashes attack.
  const escapeEl = document.createElement('div');
  escapeEl.className = 'escape-gauge';
  escapeEl.setAttribute('aria-hidden', 'true');
  const escapeLabel = document.createElement('span');
  escapeLabel.className = 'escape-gauge__label';
  escapeLabel.textContent = '拘束を振りほどけ！';
  const escapeKey = document.createElement('kbd');
  escapeKey.className = 'escape-gauge__key';
  escapeKey.textContent = 'J';
  const escapeBar = document.createElement('span');
  escapeBar.className = 'escape-gauge__bar';
  const escapeFill = document.createElement('span');
  escapeFill.className = 'escape-gauge__fill';
  escapeBar.append(escapeFill);
  escapeEl.append(escapeLabel, escapeKey, escapeBar);
  parentEl?.appendChild(escapeEl);
  let escapeShown = false;
  const specialBanner = document.createElement('div');
  specialBanner.className = 'special-banner';
  specialBanner.setAttribute('aria-hidden', 'true');
  const specialMain = document.createElement('span');
  specialMain.className = 'special-banner__main';
  specialMain.textContent = '必殺・昇龍脚';
  const specialSub = document.createElement('span');
  specialSub.className = 'special-banner__sub';
  specialSub.textContent = 'SPECIAL ART — PHOENIX RISE';
  specialBanner.append(specialMain, specialSub);
  parentEl?.appendChild(specialBanner);
  const specialRays = document.createElement('div');
  specialRays.className = 'special-rays';
  specialRays.setAttribute('aria-hidden', 'true');
  parentEl?.appendChild(specialRays);
  const sunBeams = document.createElement('div');
  sunBeams.className = 'sun-beams';
  sunBeams.setAttribute('aria-hidden', 'true');
  parentEl?.appendChild(sunBeams);
  const finishBanner = document.createElement('div');
  finishBanner.className = 'finish-banner';
  finishBanner.setAttribute('aria-hidden', 'true');
  const finishMain = document.createElement('span');
  finishMain.className = 'finish-banner__main';
  finishMain.textContent = 'とどめ!!';
  const finishSub = document.createElement('span');
  finishSub.className = 'finish-banner__sub';
  finishSub.textContent = 'FINISH BLOW';
  finishBanner.append(finishMain, finishSub);
  parentEl?.appendChild(finishBanner);
  const finishSlash = document.createElement('div');
  finishSlash.className = 'finish-slash';
  finishSlash.setAttribute('aria-hidden', 'true');
  parentEl?.appendChild(finishSlash);
  const speedEl = document.createElement('div');
  speedEl.className = 'speed-lines';
  speedEl.setAttribute('aria-hidden', 'true');
  parentEl?.appendChild(speedEl);
  let flashLevel = 0;
  let speedLevel = 0;
  let camKick = 0;
  let comboCount = 0;
  let comboDamage = 0;
  let comboTimer = 0;
  let lastSlashSerial = -1;
  let gaugeReady = false;
  let lastSpecialSerial = -1;
  let sunPulse = 0;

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
      emissiveMode: 'none',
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
      scale: kind === 'kill' ? 0.44 : kind === 'heavy' ? 0.33 : kind === 'enemy' ? 0.24 : 0.26,
    });
  }

  function disposeSpark(spark: Spark): void {
    sparkGroup.remove(spark.group);
    for (const mat of spark.mats) mat.dispose();
  }

  function triggerFlash(kind: 'light' | 'heavy' | 'kill' | 'enemy' | 'special' | 'finish'): void {
    const bg =
      kind === 'finish'
        ? 'radial-gradient(circle at 50% 45%, rgba(255,255,255,1) 0%, rgba(255,246,210,0.96) 26%, rgba(255,176,90,0.7) 48%, rgba(255,70,96,0.42) 68%, rgba(90,30,120,0) 88%)'
        : kind === 'special'
        ? 'radial-gradient(circle at 50% 45%, rgba(255,255,248,1), rgba(255,222,140,0.88) 30%, rgba(255,120,180,0.4) 58%, rgba(120,80,255,0) 84%)'
        : kind === 'enemy'
          ? 'radial-gradient(circle at 50% 50%, rgba(255,80,80,0.55), rgba(160,20,40,0) 72%)'
          : kind === 'kill'
            ? 'radial-gradient(circle at 55% 44%, rgba(255,255,240,1), rgba(255,170,90,0.8) 32%, rgba(255,80,120,0) 78%)'
            : kind === 'heavy'
              ? 'radial-gradient(circle at 55% 45%, rgba(255,248,215,0.95), rgba(255,160,80,0.62) 34%, rgba(255,90,60,0) 76%)'
              : 'radial-gradient(circle at 55% 45%, rgba(255,250,235,0.72), rgba(255,200,120,0) 62%)';
    flashEl.style.background = bg;
    flashLevel = Math.max(
      flashLevel,
      kind === 'finish'
        ? 0.86
        : kind === 'special'
          ? 0.72
          : kind === 'kill'
            ? 0.62
            : kind === 'heavy'
              ? 0.42
              : kind === 'enemy'
                ? 0.3
                : 0.18,
    );
    if (kind === 'finish') speedLevel = Math.max(speedLevel, 1);
    else if (kind === 'special') speedLevel = Math.max(speedLevel, 0.85);
    else if (kind === 'kill' || kind === 'heavy') speedLevel = Math.max(speedLevel, kind === 'kill' ? 0.5 : 0.32);
    flashLight.color.setHex(
      kind === 'finish'
        ? 0xfff2dc
        : kind === 'special'
          ? 0xffe2a0
          : kind === 'enemy'
            ? 0xff8a7a
            : kind === 'heavy'
              ? 0xffd0a0
              : 0xfff2e0,
    );
  }

  function triggerFinish(x: number, y: number, mega: boolean): void {
    triggerFlash('finish');
    camKick = Math.max(camKick, mega ? 0.54 : 0.44);
    sunPulse = Math.max(sunPulse, 1);
    // The finisher card takes over: tuck the special-art banner away if both overlap.
    specialBanner.classList.remove('is-show');
    finishBanner.classList.remove('is-show', 'is-mega');
    finishSlash.classList.remove('is-show');
    void finishBanner.offsetWidth;
    if (mega) finishBanner.classList.add('is-mega');
    finishBanner.classList.add('is-show');
    finishSlash.classList.add('is-show');
    finishSlash.classList.toggle('is-mega', mega);
    spawnShockRing(x, y, 0xfff4c8, 1.75, 0.52);
    spawnShockRing(x, y + 0.06, 0xffc66a, 1.38, 0.46);
    spawnShockRing(x, 0.04, 0xfff0c0, 2.15, 0.58, true);
    spawnShockRing(x, 0.04, 0xff9a5a, 1.6, 0.5, true);
    spawnPillar(x, 0xfff2c0);
    spawnPillar(x + 0.16, 0xff9a6a);
    spawnBolt(x, 1.4, 0xfff6d8, mega ? 10 : 7);
    const skyBolts = mega ? 4 : 2;
    for (let k = 0; k < skyBolts; k++) {
      spawnSkyBolt(x + (k - (skyBolts - 1) / 2) * 0.4, 0xfff0d0);
    }
    spawnSpark(x, 1.3, 'kill');
    if (mega) spawnSpark(x, 1.05, 'kill');
    spawnHitLight(x, 1.35, 0xfff2d0, 48, 0.55);
  }

  function spawnSkyBolt(x: number, color: number): void {
    const pts: number[] = [];
    let cx = x + (Math.random() - 0.5) * 0.5;
    let cy = 4.4;
    const endY = 0.95 + Math.random() * 0.5;
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const t = (i + 1) / steps;
      const nx = x + (Math.random() - 0.5) * 0.34 * (1 - t * 0.5);
      const ny = 4.4 - (4.4 - endY) * t;
      pts.push(cx, cy, 0.56, nx, ny, 0.56);
      cx = nx;
      cy = ny;
    }
    const { geo, mat } = acquireBolt(color);
    fillBolt({ geo }, pts);
    const line = new THREE.LineSegments(geo, mat);
    line.frustumCulled = false;
    line.renderOrder = 24;
    boltGroup.add(line);
    bolts.push({ line, geo, mat, age: 0, life: 0.24 + Math.random() * 0.1 });
  }

  function triggerSpecialBanner(): void {
    specialBanner.classList.remove('is-show');
    specialRays.classList.remove('is-show');
    void specialBanner.offsetWidth;
    specialBanner.classList.add('is-show');
    specialRays.classList.add('is-show');
  }

  function updateSpecial(state: GameState): void {
    const p = state.player;
    if (p.action === 'attack' && p.attack?.id === 'special' && p.attackSerial !== lastSpecialSerial) {
      lastSpecialSerial = p.attackSerial;
      camKick = Math.max(camKick, 0.32);
      flashLevel = Math.max(flashLevel, 0.4);
      speedLevel = Math.max(speedLevel, 0.8);
      triggerSpecialBanner();
      spawnPillar(p.x, 0xffd27a);
      spawnShockRing(p.x, 0.04, 0xffe08a, 1.5, 0.5, true);
      spawnBolt(p.x, 1.2, 0xffe9a8, 4);
      spawnHitLight(p.x, 1.35, 0xffe0a0, 26, 0.45);
    }
  }

  function spawnHitLight(x: number, y: number, color: number, peak: number, life = 0.3): void {
    let slot = hitLights[0]!;
    for (const candidate of hitLights) {
      if (candidate.age / candidate.life > slot.age / slot.life) slot = candidate;
    }
    slot.light.color.setHex(color);
    slot.light.position.set(x, y, 1.5);
    slot.light.intensity = peak;
    slot.age = 0;
    slot.life = life;
    slot.peak = peak;
  }

  function spawnShockRing(x: number, y: number, color: number, scale: number, life = 0.34, flat = false): void {
    const mat = ringMatPool.pop() ?? new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    mat.color.setHex(color);
    mat.opacity = 0.62;
    const mesh = new THREE.Mesh(waveRingGeometry, mat);
    mesh.position.set(x, flat ? 0.04 : y, flat ? 0.1 : 0.42);
    if (flat) mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(0.35 * scale);
    mesh.renderOrder = 18;
    shockRingGroup.add(mesh);
    shockRings.push({ mesh, mat, age: 0, life, scale });
  }

  function spawnBolt(x: number, y: number, color: number, branches = 2): void {
    for (let b = 0; b < branches; b++) {
      const pts: number[] = [];
      let cx = x + (Math.random() - 0.5) * 0.2;
      let cy = y + (Math.random() - 0.5) * 0.2;
      const angle = Math.random() * Math.PI * 2;
      const len = 0.45 + Math.random() * 0.45;
      const segs = 5;
      for (let i = 0; i < segs; i++) {
        const t = (i + 1) / segs;
        let nx = x + Math.cos(angle) * len * t + (Math.random() - 0.5) * 0.16;
        let ny = y + Math.sin(angle) * len * t + (Math.random() - 0.5) * 0.16;
        if (i === segs - 1) {
          nx = x + Math.cos(angle) * len;
          ny = y + Math.sin(angle) * len;
        }
        pts.push(cx, cy, 0.54, nx, ny, 0.54);
        cx = nx;
        cy = ny;
      }
      const { geo, mat } = acquireBolt(color);
      fillBolt({ geo }, pts);
      const line = new THREE.LineSegments(geo, mat);
      line.frustumCulled = false;
      line.renderOrder = 24;
      boltGroup.add(line);
      bolts.push({ line, geo, mat, age: 0, life: 0.18 + Math.random() * 0.08 });
    }
  }

  function updateBolts(dt: number): void {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const bolt = bolts[i]!;
      bolt.age += dt;
      const t = Math.min(1, bolt.age / bolt.life);
      if (t >= 1) {
        releaseBolt(bolt);
        bolts.splice(i, 1);
        continue;
      }
      bolt.mat.opacity = (1 - t) ** 1.3 * 0.95;
    }
  }

  function spawnPillar(x: number, color: number): void {
    const mat = pillarMatPool.pop() ?? new THREE.MeshBasicMaterial({
      color,
      map: pillarTexture,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    mat.color.setHex(color);
    mat.opacity = 0.5;
    const mesh = new THREE.Mesh(pillarGeometry, mat);
    mesh.position.set(x, 2.2, 0.32);
    mesh.renderOrder = 16;
    pillarGroup.add(mesh);
    pillars.push({ mesh, mat, age: 0, life: 0.5 });
  }

  function createTrail(serial: number, style: { color: number; width: number }): AttackTrail {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(TRAIL_MAX * 2 * 3);
    const colors = new Float32Array(TRAIL_MAX * 2 * 3);
    const index: number[] = [];
    for (let i = 0; i < TRAIL_MAX - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(index);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 17;
    trailGroup.add(mesh);
    const trail: AttackTrail = {
      serial,
      color: new THREE.Color(style.color),
      width: style.width,
      points: [],
      mesh,
      geo,
      mat,
      positions,
      colors,
      active: true,
    };
    trails.push(trail);
    return trail;
  }

  function updateTrailGeometry(trail: AttackTrail, now: number): void {
    while (trail.points.length > 0 && now - trail.points[0]!.t > TRAIL_AGE) trail.points.shift();
    const n = trail.points.length;
    if (n < 2) {
      trail.geo.setDrawRange(0, 0);
      return;
    }
    const color = trail.color;
    for (let i = 0; i < n; i++) {
      const p = trail.points[i]!;
      const prev = trail.points[Math.max(0, i - 1)]!;
      const next = trail.points[Math.min(n - 1, i + 1)]!;
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      const nx = -ty;
      const ny = tx;
      const u = i / (n - 1);
      const age = Math.min(1, (now - p.t) / TRAIL_AGE);
      const fade = Math.max(0, 1 - age) ** 0.7;
      const w = trail.width * (0.22 + 0.78 * u) * (0.55 + 0.45 * fade);
      const o = i * 6;
      trail.positions[o] = p.x + nx * w;
      trail.positions[o + 1] = p.y + ny * w;
      trail.positions[o + 2] = 0.5;
      trail.positions[o + 3] = p.x - nx * w;
      trail.positions[o + 4] = p.y - ny * w;
      trail.positions[o + 5] = 0.5;
      const bright = (0.14 + 1.05 * u * u) * fade;
      trail.colors[o] = color.r * bright;
      trail.colors[o + 1] = color.g * bright;
      trail.colors[o + 2] = color.b * bright;
      trail.colors[o + 3] = color.r * bright * 0.4;
      trail.colors[o + 4] = color.g * bright * 0.4;
      trail.colors[o + 5] = color.b * bright * 0.4;
    }
    (trail.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (trail.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    trail.geo.setDrawRange(0, (n - 1) * 6);
  }

  function updatePlayerTrail(state: GameState, now: number): void {
    const p = state.player;
    const attack = p.action === 'attack' ? p.attack : null;
    const inEmit =
      attack !== null && p.actionTime >= attack.activeStart - 0.025 && p.actionTime <= attack.activeEnd + 0.045;
    if (inEmit && attack) {
      if (!currentTrail || currentTrail.serial !== p.attackSerial) {
        if (currentTrail) currentTrail.active = false;
        currentTrail = createTrail(p.attackSerial, TRAIL_STYLES[attack.id]);
      }
      const style = TRAIL_STYLES[attack.id];
      const joint = (playerRig.joints as Record<string, THREE.Object3D>)[style.joint];
      if (joint) {
        joint.getWorldPosition(trailJointPos);
        const pts = currentTrail.points;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(trailJointPos.x - last.x, trailJointPos.y - last.y) > 0.012) {
          pts.push({ x: trailJointPos.x, y: trailJointPos.y, t: now });
          if (pts.length > TRAIL_MAX) pts.shift();
        }
      }
    } else if (currentTrail) {
      currentTrail.active = false;
    }
    if (inEmit && attack && currentTrail && currentTrail.points.length > 0) {
      const tip = currentTrail.points[currentTrail.points.length - 1]!;
      const style = TRAIL_STYLES[attack.id];
      trailGlow.position.set(tip.x, tip.y, 0.54);
      trailGlowMat.color.setHex(style.color);
      trailGlowMat.opacity = 0.85;
      trailGlow.scale.setScalar(0.3 + 0.1 * Math.sin(now * 42));
    } else {
      trailGlowMat.opacity = Math.max(0, trailGlowMat.opacity - 0.12);
    }
    for (let i = trails.length - 1; i >= 0; i--) {
      const trail = trails[i]!;
      if (!trail.active) {
        while (trail.points.length > 0 && now - trail.points[0]!.t > TRAIL_AGE) trail.points.shift();
        if (trail.points.length < 2) {
          trailGroup.remove(trail.mesh);
          trail.geo.dispose();
          trail.mat.dispose();
          trails.splice(i, 1);
          if (currentTrail === trail) currentTrail = null;
          continue;
        }
      }
      updateTrailGeometry(trail, now);
    }
  }

  function updateShockRings(dt: number): void {
    for (let i = shockRings.length - 1; i >= 0; i--) {
      const ring = shockRings[i]!;
      ring.age += dt;
      const t = Math.min(1, ring.age / ring.life);
      if (t >= 1) {
        shockRingGroup.remove(ring.mesh);
        if (ringMatPool.length < 24) ringMatPool.push(ring.mat);
        else ring.mat.dispose();
        shockRings.splice(i, 1);
        continue;
      }
      const grow = 1 - (1 - t) ** 2.4;
      ring.mesh.scale.setScalar(ring.scale * (0.35 + 1.45 * grow));
      ring.mat.opacity = (1 - t) ** 1.4 * 0.62;
    }
  }

  function updatePillars(dt: number): void {
    for (let i = pillars.length - 1; i >= 0; i--) {
      const pillar = pillars[i]!;
      pillar.age += dt;
      const t = Math.min(1, pillar.age / pillar.life);
      if (t >= 1) {
        pillarGroup.remove(pillar.mesh);
        if (pillarMatPool.length < 24) pillarMatPool.push(pillar.mat);
        else pillar.mat.dispose();
        pillars.splice(i, 1);
        continue;
      }
      const grow = 1 - (1 - t) ** 2;
      pillar.mesh.scale.set(1.25 - 0.85 * grow, 0.55 + 0.7 * grow, 1);
      pillar.mat.opacity = (1 - t) ** 1.4 * 0.5;
    }
  }

  function updateHitLights(dt: number): void {
    for (const slot of hitLights) {
      if (slot.age < slot.life) {
        slot.age += dt;
        const k = Math.max(0, 1 - slot.age / slot.life);
        slot.light.intensity = slot.peak * k * k;
      } else if (slot.light.intensity !== 0) {
        slot.light.intensity = 0;
      }
    }
  }

  function registerHit(killed: boolean, damage: number, hitX: number, playerX: number): void {
    if (comboTimer <= 0) {
      comboCount = 0;
      comboDamage = 0;
    }
    comboCount += 1;
    comboDamage += damage;
    comboTimer = killed ? COMBO_HOLD_TIME + 0.4 : COMBO_HOLD_TIME;
    const count = comboCount;
    const tier = Math.min(6, count);
    comboWrap.dataset.tier = String(tier);
    comboNumEl.textContent = String(count);
    comboHitEl.textContent = killed ? 'K.O.!!' : 'HIT';
    comboDmgEl.textContent = `${comboDamage} DMG`;
    comboRankEl.textContent = killed
      ? 'FINISH'
      : count >= 5
        ? 'UNSTOPPABLE!'
        : count >= 4
          ? 'BRUTAL!'
          : count >= 3
            ? 'GREAT!'
            : count >= 2
              ? 'NICE!'
              : '';
    comboGlowMat.color.setHex(comboColor(count));
    comboWrap.classList.toggle('is-ko', killed);
    comboWrap.classList.remove('is-pulse');
    void comboWrap.offsetWidth; // restart the CSS pulse animation
    comboWrap.classList.add('is-on', 'is-pulse');

    // Milestone burst: rings, extra light, crackling bolts and speed lines.
    const color = comboColor(count);
    if (count >= 2) {
      spawnShockRing(playerX, 1.05, color, 0.55 + count * 0.07, 0.3);
      spawnHitLight(playerX, 1.25, color, 9 + Math.min(count, 8) * 4, 0.24);
      if (count >= 3) {
        spawnBolt(hitX, 1.25, color, count >= 4 ? 3 : 2);
        speedLevel = Math.max(speedLevel, Math.min(0.55, 0.24 + count * 0.045));
        camKick = Math.max(camKick, 0.05 + Math.min(count, 6) * 0.012);
      }
      if (count >= 4) {
        spawnShockRing(playerX, 0.04, color, 0.8 + count * 0.06, 0.4, true);
        flashLevel = Math.max(flashLevel, 0.16 + Math.min(count, 6) * 0.035);
      }
    }
  }

  function spawnSlash(state: GameState): void {
    const p = state.player;
    const attack = p.attack;
    if (p.action !== 'attack' || !attack) return;
    if (p.attackSerial === lastSlashSerial) return;
    if (p.actionTime + 1e-9 < attack.activeStart) return;
    lastSlashSerial = p.attackSerial;
    const style = SLASH_STYLES[attack.id];
    spawnHitLight(p.x + p.facing * style.offset, style.y, style.color, attack.heavy ? 9 : 5, 0.2);
    if (attack.advance > 0.2) speedLevel = Math.max(speedLevel, 0.26);
    const copies = attack.heavy ? 2 : 1;
    for (let k = 0; k < copies; k++) {
      const mat = new THREE.MeshBasicMaterial({
        color: style.color,
        transparent: true,
        opacity: 0.8,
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
  // While the player is held, the camera pushes in on the struggle so the
  // facial expression reads clearly, then eases back out after release.
  let heldZoom = 0;
  let heldFocus: { x: number; lookY: number } | null = null;

  function desiredCamX(state?: GameState): number {
    if (!state) return STAGE.cameraMinX;
    return Math.min(Math.max(state.player.x + LOOK_AHEAD, STAGE.cameraMinX), STAGE.cameraMaxX);
  }

  function applyCamera(shake: number, kick = 0): void {
    const zoom = heldZoom;
    const baseX = heldFocus ? camX + (heldFocus.x - camX) * zoom : camX;
    const camY = CAMERA_Y + (1.42 - CAMERA_Y) * zoom;
    // Very close push-in: the face fills ~20% of the frame during a hold.
    const camZ = CAMERA_Z + (1.95 - CAMERA_Z) * zoom;
    const lookY = heldFocus ? LOOK_Y + (heldFocus.lookY - LOOK_Y) * zoom : LOOK_Y;
    const shakeScale = 1 - zoom * 0.35;
    const sx = shake > 0 ? Math.sin(viewTime * 115) * shake * 0.16 * shakeScale : 0;
    const sy = shake > 0 ? Math.cos(viewTime * 97) * shake * 0.12 * shakeScale : 0;
    camera.position.set(baseX + sx, camY + sy, camZ - kick * 1.2 * (1 - zoom * 0.55));
    // Keep look-at shift and roll subtle so hits feel punchy without obscuring the screen.
    camera.lookAt(baseX + sx * 0.25, lookY - sy * 0.25, 0);
    if (shake > 0) camera.rotateZ(Math.sin(viewTime * 150) * shake * 0.035);
    key.position.set(camX - 3.2, 5.2, 5.2);
    key.target.position.set(camX, 0.9, 0);
    rim.position.set(camX + 2.6, 3.4, -5.5);
    fill.position.set(camX + 3.6, 1.6, 4.2);
    stage.followCamera(baseX, aspect);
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
  const warnedMotions = new Set<string>();
  function warnMissingMotion(who: 'player' | 'enemy', id: string): void {
    const key = `${who}:${id}`;
    if (warnedMotions.has(key)) return;
    warnedMotions.add(key);
    console.warn(`[belt-action] unregistered ${who} motion: ${id}`);
  }

  function updatePlayer(state: GameState, dt: number): void {
    const p = state.player;
    let id = 'idle';
    let key = 'idle';
    let speed = 1;
    let blend = 0.1;

    if (state.phase === 'gameover' || p.action === 'down') {
      const gut = p.downKind === 'gut' && PLAYER_MOTIONS.has('gut-down');
      id = gut ? 'gut-down' : 'down';
      key = id;
      // Start the gut reaction on its impact pose immediately (no soft blend).
      blend = gut ? 0.02 : 0.04;
    } else if (p.action === 'held') {
      // The arm hold has its own upright pose; the boss headlock keeps `held`.
      const holder = p.heldBy != null ? state.enemies.find((enemy) => enemy.id === p.heldBy) : undefined;
      const holderMove = holder ? ENEMIES[holder.kind].attacks.find((m) => m.id === holder.attackId) : undefined;
      const heldId = holderMove?.hold?.motion === 'enemy-armhold-hold' && PLAYER_MOTIONS.has('arm-held') ? 'arm-held' : 'held';
      id = heldId;
      key = heldId;
      blend = 0.08;
    } else if (p.action === 'gut') {
      // Each knee in the rush restarts the gut recoil via the hit serial.
      id = 'gut-recoil';
      key = `gut-recoil#${p.hitSerial}`;
      blend = 0.02;
    } else if (p.action === 'getup') {
      id = 'getup';
      key = 'getup';
      blend = 0.06;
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
      const registered = PLAYER_MOTIONS.has(id);
      if (registered) player.animator.play(id, { blendDuration: player.key === '' ? 0 : blend, speed });
      else warnMissingMotion('player', id);
      if (shouldCommitMotionKey(registered)) player.key = key;
    }
    player.time += dt;
    const pose = player.animator.update(dt);
    applyPose(player.rig, pose);
    const playerX = p.x;
    const playerY = 0;
    let playerZ = PLAYER_Z;
    // While pinned in a hold, the player sits at the holder's anchor (enemy-local
    // left/forward): z follows the enemy's lane offset, x comes pinned from the sim.
    let holder: EnemyState | null = null;
    if ((p.action === 'held' || p.action === 'gut') && p.heldBy != null) {
      holder = state.enemies.find((enemy) => enemy.id === p.heldBy) ?? null;
      const holderActor = holder ? enemies.get(holder.id) : undefined;
      if (holder && holderActor && holder.holdAnchor) {
        playerZ = holderActor.zOffset - holder.facing * holder.holdAnchor.left;
      }
    }
    // Ease the grab yank / slam knockback instead of teleporting; normal motion snaps exactly.
    const jumpX = Math.abs(playerX - smoothedPlayerX);
    const jumpZ = Math.abs(playerZ - smoothedPlayerZ);
    if (holder || jumpX > 0.12 || jumpZ > 0.25) {
      const k = 1 - Math.exp(-dt * 20);
      smoothedPlayerX += (playerX - smoothedPlayerX) * k;
      smoothedPlayerZ += (playerZ - smoothedPlayerZ) * k;
    } else {
      smoothedPlayerX = playerX;
      smoothedPlayerZ = playerZ;
    }
    player.root.position.set(smoothedPlayerX, playerY, smoothedPlayerZ);
    player.root.rotation.y = p.facing === 1 ? Math.PI / 2 : -Math.PI / 2;
    groundFeet(player.rig, 0, dt);
    if (playerModel) {
      playerModel.group.position.copy(player.root.position);
      playerModel.group.rotation.copy(player.root.rotation);
      const expressions = ((): Record<string, number> => {
        if (p.action === 'down') return { sad: 0.55, blink: 1 };
        if (p.action === 'attack' && p.attack) {
          const inWindow = p.actionTime >= p.attack.activeStart && p.actionTime <= p.attack.activeEnd;
          const angry = p.attack.id === 'special' ? 0.9 : p.attack.id === 'high' || p.attack.id === 'upper' || p.attack.id === 'rush' || p.attack.id === 'axe' || p.attack.id === 'knee' ? 0.7 : p.attack.id === 'kick' || p.attack.id === 'low' || p.attack.id === 'elbow' ? 0.6 : 0.55;
          return { angry, aa: inWindow ? 0.45 : 0.1 };
        }
        if (p.action === 'hurt') return { surprised: 0.5, sad: 0.35, oh: 0.45, blink: 1 };
        if (p.action === 'held') return { surprised: 0.8, sad: 0.55, oh: 0.55, blink: 0.05 };
        if (p.action === 'gut') return { surprised: 0.75, sad: 0.65, oh: 0.75, blink: 0.05 };
        if (p.action === 'getup') return { sad: 0.45, blink: 0.5 };
        if (p.action === 'walk') return { relaxed: 0.25 };
        return { relaxed: 0.4 };
      })();
      // Keep her hands open while caught so the grunt's hand visibly wraps her wrist.
      const heldFist = p.action === 'held' ? 0.25 : p.action === 'gut' ? 0.35 : null;
      playerModel.retarget(
        player.rig,
        pose,
        dt,
        heldFist ?? (p.action === 'hurt' ? 0.75 : p.action === 'down' ? 0.55 : p.action === 'getup' ? 0.8 : p.action === 'walk' ? 0.85 : p.action === 'idle' ? 0.85 : 1),
        expressions,
      );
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
      case 'hold': {
        const def = ENEMIES[enemy.kind];
        const move = def.attacks.find((m) => m.id === enemy.attackId);
        id = move?.hold?.motion ?? 'idle';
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
      const registered = ALL_ENEMY_MOTIONS.has(id);
      if (registered) actor.animator.play(id, { blendDuration: actor.key === '' ? 0 : blend, speed });
      else warnMissingMotion('enemy', id);
      if (shouldCommitMotionKey(registered)) actor.key = key;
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
    const mode: EnemyActor['emissiveMode'] = flashing ? 'hit' : 'none';
    if (mode !== actor.emissiveMode) {
      actor.emissiveMode = mode;
      const color = mode === 'hit' ? 0xfff0c8 : 0x000000;
      const intensity = mode === 'hit' ? 0.9 : 1;
      for (const mat of actor.flashMats) {
        mat.emissive.setHex(color);
        mat.emissiveIntensity = intensity;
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
      slash.mat.opacity = (1 - t) * 0.8;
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

  // ------------------------------------------------------------------ wrist grip lock
  // While the grunt's left hand is wrapped around her wrist, the pose curves
  // alone let the two hands drift apart (her recoil, his hold sway). Each frame
  // CCD-aim his armL -> forearmL -> handL chain at her VRM right wrist so the
  // grip stays coincident through the hold loop and the whole knee rush.
  const gripJointPos = new THREE.Vector3();
  const gripEndPos = new THREE.Vector3();
  const gripDir = new THREE.Vector3();
  const gripToTarget = new THREE.Vector3();
  const gripDelta = new THREE.Quaternion();
  const gripParent = new THREE.Quaternion();
  const gripParentInv = new THREE.Quaternion();
  const gripLocal = new THREE.Quaternion();
  const gripTarget = new THREE.Vector3();

  /** Rotate `joint` (world-space delta) so `end` points at `target`. */
  function aimJointAt(joint: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    joint.getWorldPosition(gripJointPos);
    end.getWorldPosition(gripEndPos);
    gripDir.subVectors(gripEndPos, gripJointPos);
    gripToTarget.subVectors(target, gripJointPos);
    if (gripDir.lengthSq() < 1e-10 || gripToTarget.lengthSq() < 1e-10) return;
    gripDir.normalize();
    gripToTarget.normalize();
    gripDelta.setFromUnitVectors(gripDir, gripToTarget);
    const parent = joint.parent;
    if (!parent) return;
    parent.getWorldQuaternion(gripParent);
    gripParentInv.copy(gripParent).invert();
    gripLocal.copy(gripParentInv).multiply(gripDelta).multiply(gripParent);
    joint.quaternion.premultiply(gripLocal);
  }

  function updateGripLock(state: GameState): void {
    const p = state.player;
    if (p.heldBy == null || (p.action !== 'held' && p.action !== 'gut')) return;
    const enemy = state.enemies.find((e) => e.id === p.heldBy);
    const actor = enemy ? enemies.get(enemy.id) : undefined;
    if (!enemy || !actor || !actor.alive) return;
    // Only the wrist grab (armhold / its knee-rush finish) locks the hands;
    // the boss headlock grips elsewhere and keeps its authored pose.
    if (enemy.attackId !== 'armhold' && enemy.attackId !== 'armhold-finish') return;
    if (enemy.action !== 'hold' && enemy.action !== 'attack') return;

    // Aim at the rendered VRM wrist (matches what the eye sees); fall back to
    // the pose rig's hand joint when no VRM model is attached.
    const wristBone = playerModel?.bones?.get('rightHand');
    if (wristBone) {
      playerModel!.group.updateMatrixWorld(true);
      wristBone.getWorldPosition(gripTarget);
    } else {
      playerRig.root.updateMatrixWorld(true);
      playerRig.joints.handR.getWorldPosition(gripTarget);
    }

    const armL = actor.rig.joints.armL;
    const forearmL = actor.rig.joints.forearmL;
    const handL = actor.rig.joints.handL;
    // Shoulder-then-elbow CCD passes; three is enough for this short chain.
    for (let i = 0; i < 3; i++) {
      aimJointAt(armL, handL, gripTarget, actor.rig.root);
      aimJointAt(forearmL, handL, gripTarget, actor.rig.root);
    }
  }

  function update(state: GameState, dt: number, events: GameEvent[]): void {
    viewTime += dt;

    for (const event of events) {
      if (event.type === 'player-hit') {
        const specialHit = event.attack === 'special';
        const kind = specialHit || event.killed ? 'kill' : event.heavy ? 'heavy' : 'player';
        spawnSpark(event.x, event.heavy ? 1.35 : 1.1, kind);
        camKick = Math.max(camKick, event.killed ? 0.2 : event.heavy ? 0.15 : 0.06);
        triggerFlash(specialHit ? 'special' : event.killed ? 'kill' : event.heavy ? 'heavy' : 'light');
        registerHit(event.killed, event.damage, event.x, state.player.x);
        if (event.heavy || event.killed) {
          spawnBolt(event.x, event.heavy ? 1.35 : 1.15, event.killed ? 0xfff0c8 : 0xffd27a, event.killed ? 3 : 1);
        }
        const lightColor = event.killed ? 0xfff0c0 : event.heavy ? 0xffc070 : 0xfff0d0;
        spawnHitLight(event.x, event.heavy ? 1.4 : 1.15, lightColor, event.killed ? 22 : event.heavy ? 14 : 7, event.killed ? 0.36 : event.heavy ? 0.28 : 0.2);
        spawnShockRing(event.x, event.heavy ? 1.2 : 1.02, event.killed ? 0xffe9b0 : event.heavy ? 0xffb45a : 0xffdf9a, event.killed ? 1.15 : event.heavy ? 0.95 : 0.65, event.heavy ? 0.36 : 0.28);
        if (event.heavy || event.killed) {
          spawnShockRing(event.x, 0.04, 0xffd27a, event.killed ? 1.15 : 0.9, 0.4, true);
        }
        if (specialHit) {
          camKick = Math.max(camKick, 0.38);
          triggerSpecialBanner();
          spawnShockRing(event.x, 1.25, 0xfff0b0, 1.55, 0.46);
          spawnShockRing(event.x, 0.04, 0xffe08a, 1.75, 0.52, true);
          spawnPillar(event.x, 0xfff2c0);
          spawnBolt(event.x, 1.3, 0xfff6d0, 6);
          spawnHitLight(event.x, 1.35, 0xfff0c0, 34, 0.45);
        }
        if (event.killed) triggerFinish(event.x, event.heavy ? 1.35 : 1.2, specialHit);
      } else if (event.type === 'enemy-hit') {
        const gutHit = event.gut === true;
        const launch = event.launch === true;
        const tier = Math.max(1, Math.min(4, Math.round(event.tier ?? (launch ? 4 : 1))));
        const heavyHit = event.damage >= 5 || gutHit;
        // Gut knees land at belly height (below the face) so the close-up
        // camera keeps her expression readable through the impact.
        const sparkY = gutHit ? 0.96 : 1.15;
        spawnSpark(event.x, sparkY, launch || (gutHit && tier >= 3) ? 'kill' : heavyHit ? 'heavy' : 'enemy');
        camKick = Math.max(camKick, launch ? 0.85 : gutHit ? 0.42 + 0.12 * tier : heavyHit ? 0.3 : 0.16);
        if (gutHit) {
          if (launch) triggerFlash('finish');
          else if (tier >= 3) triggerFlash('kill');
          // First two knees keep the screen clear: local light/bolts carry the hit.
        } else {
          triggerFlash(heavyHit ? 'heavy' : 'enemy');
        }
        spawnHitLight(
          event.x,
          gutHit ? 1.0 : 1.2,
          gutHit ? 0xffd27a : heavyHit ? 0xffb45a : 0xff6a5a,
          launch ? 38 : gutHit ? 16 + tier * 6 : heavyHit ? 18 : 10,
          launch ? 0.5 : gutHit ? 0.3 + tier * 0.04 : heavyHit ? 0.34 : 0.26,
        );
        spawnShockRing(
          event.x,
          gutHit ? 0.98 : 1.1,
          gutHit ? 0xffc25e : 0xff6a5a,
          launch ? 1.9 : gutHit ? 1.15 + tier * 0.22 : heavyHit ? 1.05 : 0.7,
          launch ? 0.54 : gutHit ? 0.32 + tier * 0.03 : heavyHit ? 0.34 : 0.28,
        );
        if (gutHit) {
          spawnShockRing(event.x, 0.04, 0xffd27a, launch ? 2.0 : 1.05 + tier * 0.2, launch ? 0.56 : 0.38 + tier * 0.03, true);
          spawnBolt(event.x, 1.2, launch ? 0xfff2c0 : 0xffe08a, launch ? 9 : 3 + tier * 2);
          spawnHitLight(event.x, 1.2, 0xfff0c0, launch ? 48 : 24 + tier * 6, launch ? 0.5 : 0.36);
          speedLevel = Math.max(speedLevel, launch ? 1 : 0.45 + tier * 0.15);
        } else if (heavyHit) {
          spawnShockRing(event.x, 0.04, 0xffd27a, 0.95, 0.36, true);
          spawnBolt(event.x, 1.2, 0xffb45a, 3);
        } else {
          spawnBolt(event.x, 1.2, 0xff6a5a, 1);
        }
        if (launch) {
          spawnPillar(event.x, 0xfff2c0);
          spawnSkyBolt(event.x, 0xfff6d0);
          flashLight.color.setHex(0xfff2dc);
        }
        comboTimer = 0;
        comboCount = 0;
        comboDamage = 0;
        comboWrap.classList.remove('is-on', 'is-pulse', 'is-ko');
      } else if (event.type === 'enemy-grab') {
        // The grab connects: a dull clench flash + heavy ring around the victim.
        spawnSpark(event.x, 1.1, 'enemy');
        spawnHitLight(event.x, 1.15, 0xffcf8a, 12, 0.26);
        spawnShockRing(event.x, 1.05, 0xffcf8a, 0.8, 0.3);
        camKick = Math.max(camKick, 0.2);
        triggerFlash('light');
      } else if (event.type === 'hold-tick') {
        // Squeeze tick: tighter, darker red pulse so it reads as harm to the player.
        spawnSpark(event.x, 1.12, 'enemy');
        spawnHitLight(event.x, 1.15, 0xff8a6a, 9, 0.22);
        spawnShockRing(event.x, 1.05, 0xff8a6a, 0.55, 0.22);
        camKick = Math.max(camKick, 0.12);
        triggerFlash('enemy');
      } else if (event.type === 'hold-escape') {
        // Mashing free: a bright burst throws the holder off.
        spawnSpark(event.x, 1.1, 'player');
        spawnShockRing(event.x, 1.1, 0x9fd4ff, 1.0, 0.34);
        spawnBolt(event.x, 1.2, 0x9fd4ff, 3);
        camKick = Math.max(camKick, 0.22);
        triggerFlash('light');
      }
    }
    comboTimer = Math.max(0, comboTimer - dt);
    if (comboTimer <= 0) {
      comboCount = 0;
      comboDamage = 0;
      comboWrap.classList.remove('is-on', 'is-pulse', 'is-ko');
    }
    comboBarFill.style.transform = `scaleX(${Math.min(1, comboTimer / COMBO_HOLD_TIME).toFixed(3)})`;
    // Special gauge HUD.
    gaugeFill.style.transform = `scaleX(${Math.min(1, state.player.special / SPECIAL_GAUGE_MAX).toFixed(3)})`;
    const ready = state.player.special >= SPECIAL_GAUGE_MAX;
    if (ready !== gaugeReady) {
      gaugeReady = ready;
      gaugeEl.classList.toggle('is-ready', ready);
    }
    // Hold escape gauge: stays on while she is pinned in the hold loop and
    // through the finish follow-up (knee rush / slam wind-up), where mashing
    // can still break her free before the next hit lands.
    const pinnedForEscape =
      (state.player.action === 'held' || state.player.action === 'gut') && state.player.heldBy != null;
    const escapeHolder = pinnedForEscape
      ? state.enemies.find(
          (enemy) =>
            enemy.id === state.player.heldBy &&
            (enemy.action === 'hold' || enemy.action === 'attack') &&
            findHoldDef(enemy.kind, enemy.attackId) != null,
        )
      : undefined;
    const escapeHold = escapeHolder ? findHoldDef(escapeHolder.kind, escapeHolder.attackId) : undefined;
    if (escapeHolder && escapeHold) {
      if (!escapeShown) {
        escapeShown = true;
        escapeEl.classList.add('is-on');
      }
      const escapeText = escapeHolder.attackId === 'armhold-finish' ? '膝蹴りを振りほどけ！' : '拘束を振りほどけ！';
      if (escapeLabel.textContent !== escapeText) escapeLabel.textContent = escapeText;
      escapeFill.style.transform = `scaleX(${Math.min(1, state.player.escape / escapeHold.escapePresses).toFixed(3)})`;
      let urgent = escapeHolder.actionTime > escapeHold.duration - 0.45;
      if (escapeHolder.action === 'attack') {
        const finishMove = ENEMIES[escapeHolder.kind].attacks.find((m) => m.id === escapeHolder.attackId);
        const nextHitAt = finishMove?.hits?.[escapeHolder.hitIndex]?.active ?? finishMove?.active;
        urgent = nextHitAt != null && nextHitAt - escapeHolder.actionTime <= 0.3;
      }
      escapeEl.classList.toggle('is-urgent', urgent);
    } else if (escapeShown) {
      escapeShown = false;
      escapeEl.classList.remove('is-on', 'is-urgent');
      escapeFill.style.transform = 'scaleX(0)';
    }
    // Combo / special aura (world light + soft glow sprite on the player).
    const specialing = state.player.action === 'attack' && state.player.attack?.id === 'special';
    const auraOn = (comboCount >= 2 && comboTimer > 0) || specialing;
    const auraPulse = 0.72 + 0.28 * Math.sin(viewTime * 17);
    const auraColor = specialing ? 0xffe6a0 : comboColor(comboCount);
    const auraTarget = specialing ? 18 * auraPulse : auraOn ? (9 + Math.min(comboCount, 8) * 5.5) * auraPulse : 0;
    comboAura.intensity += (auraTarget - comboAura.intensity) * Math.min(1, dt * 14);
    comboAura.color.setHex(auraColor);
    comboAura.position.set(state.player.x + 0.12, 1.05, 1.6);
    const glowTarget = specialing ? 0.5 * auraPulse : auraOn ? Math.min(0.6, 0.28 + comboCount * 0.045) * auraPulse : 0;
    comboGlowMat.opacity += (glowTarget - comboGlowMat.opacity) * Math.min(1, dt * 14);
    comboGlowMat.color.setHex(auraColor);
    comboGlow.position.set(state.player.x, 1.12, 0.8);
    const glowScale = 1.35 + Math.min(comboCount, 8) * 0.12 + (specialing ? 0.35 : 0) + 0.1 * Math.sin(viewTime * 13);
    comboGlow.scale.set(glowScale, glowScale, 1);

    flashLevel = Math.max(0, flashLevel - dt * 3.4);
    flashEl.style.opacity = flashLevel.toFixed(3);
    speedLevel = Math.max(0, speedLevel - dt * 3.8);
    speedEl.style.opacity = speedLevel.toFixed(3);
    camKick *= Math.exp(-dt * 9);
    sunPulse = Math.max(0, sunPulse - dt * 1.5);
    flashLight.intensity = flashLevel * 5 + speedLevel * 1.3;

    // Camera follow (exponential smoothing, snapped on reset / first frame).
    const target = desiredCamX(state);
    camX += (target - camX) * (1 - Math.exp(-dt * 5.5));
    // Push in close while she is pinned in a hold / gut knee rush so the face
    // is readable; ease back out once the grip breaks or she is launched free.
    const playerState = state.player;
    const heldNow = (playerState.action === 'held' || playerState.action === 'gut') && playerState.heldBy != null;
    if (heldNow) {
      const focusX = playerState.x + playerState.facing * 0.2;
      heldFocus = { x: focusX, lookY: playerState.action === 'held' ? 1.4 : 1.12 };
    }
    heldZoom += ((heldNow ? 1 : 0) - heldZoom) * (1 - Math.exp(-dt * 7));
    if (!heldNow && heldZoom < 0.01) heldFocus = null;
    applyCamera(state.shake, camKick);

    // Keep the sun halo / lens streak glued to the backdrop sun.
    const flareScale = Math.min(1, Math.max(0.45, aspect / 1.6));
    sunHalo.position.set(camX + 7.2 * flareScale, 3.2, -27.1);
    sunStreak.position.set(camX + 7.2 * flareScale, 3.2, -27.0);
    const flareBoost = 1 + sunPulse * 0.85;
    sunHaloMat.opacity = Math.min(1, 0.42 + 0.08 * Math.sin(viewTime * 1.3) + sunPulse * 0.45);
    sunStreakMat.opacity = Math.min(1, 0.24 + 0.06 * Math.sin(viewTime * 1.7 + 1.0) + sunPulse * 0.55);
    sunHalo.scale.set(9 * flareBoost, 9 * flareBoost, 1);
    sunStreak.scale.set(11 * (1 + sunPulse * 0.7), 1.3 * (1 + sunPulse * 0.9), 1);

    spawnSlash(state);
    updateSpecial(state);
    updatePlayer(state, dt);
    updatePlayerTrail(state, viewTime);
    syncEnemies(state, dt);
    updateGripLock(state);
    updateSparks(dt);
    updateSlashes(dt);
    updateShockRings(dt);
    updatePillars(dt);
    updateHitLights(dt);
    updateBolts(dt);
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
    for (const trail of trails) {
      trailGroup.remove(trail.mesh);
      trail.geo.dispose();
      trail.mat.dispose();
    }
    trails.length = 0;
    currentTrail = null;
    for (const ring of shockRings) {
      shockRingGroup.remove(ring.mesh);
      if (ringMatPool.length < 24) ringMatPool.push(ring.mat);
      else ring.mat.dispose();
    }
    shockRings.length = 0;
    for (const pillar of pillars) {
      pillarGroup.remove(pillar.mesh);
      if (pillarMatPool.length < 24) pillarMatPool.push(pillar.mat);
      else pillar.mat.dispose();
    }
    pillars.length = 0;
    for (const slot of hitLights) {
      slot.light.intensity = 0;
      slot.age = 1;
      slot.life = 1;
      slot.peak = 0;
    }
    for (const bolt of bolts) releaseBolt(bolt);
    bolts.length = 0;
    comboAura.intensity = 0;
    comboGlowMat.opacity = 0;
    trailGlowMat.opacity = 0;
    speedLevel = 0;
    speedEl.style.opacity = '0';
    gaugeFill.style.transform = 'scaleX(0)';
    gaugeReady = false;
    gaugeEl.classList.remove('is-ready');
    escapeShown = false;
    escapeEl.classList.remove('is-on', 'is-urgent');
    escapeFill.style.transform = 'scaleX(0)';
    smoothedPlayerX = STAGE.startX;
    smoothedPlayerZ = PLAYER_Z;
    specialBanner.classList.remove('is-show');
    specialRays.classList.remove('is-show');
    finishBanner.classList.remove('is-show', 'is-mega');
    finishSlash.classList.remove('is-show', 'is-mega');
    lastSpecialSerial = -1;
    sunPulse = 0;
    flashLight.intensity = 0;
    player.key = '';
    player.time = 0;
    camX = STAGE.cameraMinX;
    camKick = 0;
    heldZoom = 0;
    heldFocus = null;
    flashLevel = 0;
    comboCount = 0;
    comboDamage = 0;
    comboTimer = 0;
    lastSlashSerial = -1;
    flashEl.style.opacity = '0';
    comboWrap.classList.remove('is-on', 'is-pulse', 'is-ko');
    applyCamera(0);
  }

  function dispose(): void {
    window.removeEventListener('resize', resize);
    reset();
    flashEl.remove();
    comboWrap.remove();
    gaugeEl.remove();
    escapeEl.remove();
    specialBanner.remove();
    specialRays.remove();
    sunBeams.remove();
    finishBanner.remove();
    finishSlash.remove();
    speedEl.remove();
    starGeometry.dispose();
    ringGeometry.dispose();
    shockRingGeometry.dispose();
    coreGeometry.dispose();
    shardGeometry.dispose();
    slashGeometry.dispose();
    waveRingGeometry.dispose();
    pillarGeometry.dispose();
    pillarTexture.dispose();
    moteGeo.dispose();
    moteTex.dispose();
    moteMat.dispose();
    sunStreakTex.dispose();
    sunHaloMat.dispose();
    sunStreakMat.dispose();
    trailGlowMat.dispose();
    comboGlowMat.dispose();
    for (const bolt of boltPool) {
      bolt.geo.dispose();
      bolt.mat.dispose();
    }
    boltPool.length = 0;
    for (const mat of ringMatPool) mat.dispose();
    ringMatPool.length = 0;
    for (const mat of pillarMatPool) mat.dispose();
    pillarMatPool.length = 0;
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
    probe() {
      const names = ['chest', 'head', 'armR', 'forearmR', 'handR', 'armL', 'forearmL', 'handL'] as const;
      const read = (rig: Rig): Record<string, [number, number, number]> => {
        rig.root.updateMatrixWorld(true);
        const v = new THREE.Vector3();
        const out: Record<string, [number, number, number]> = {};
        for (const name of names) {
          rig.joints[name].getWorldPosition(v);
          out[name] = [Number(v.x.toFixed(3)), Number(v.y.toFixed(3)), Number(v.z.toFixed(3))];
        }
        return out;
      };
      const enemyOut: Record<number, Record<string, [number, number, number]>> = {};
      for (const [id, actor] of enemies) enemyOut[id] = read(actor.rig);
      return { player: read(playerRig), enemies: enemyOut };
    },
    stats: () => ({
      active: {
        sparks: sparks.length,
        slashes: slashes.length,
        trails: trails.length,
        rings: shockRings.length,
        pillars: pillars.length,
        bolts: bolts.length,
      },
      pooled: {
        bolts: boltPool.length,
        ringMaterials: ringMatPool.length,
        pillarMaterials: pillarMatPool.length,
      },
      gpu: { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures },
    }),
  };
}
