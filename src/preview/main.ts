import './preview.css';
import * as THREE from 'three';
import { Animator, sampleMotion, type Motion } from '../character/animation';
import { applyPose } from '../character/applyPose';
import { groundFeet } from '../character/grounding';
import { createMaterials } from '../character/materials';
import { MOTIONS } from '../character/motions';
import { REACTIONS } from '../character/reactions';
import { createRig } from '../character/rig';
import type { VrmPlayer } from '../character/vrmPlayer';
import { buildEnemy } from '../enemy/buildEnemy';
import { ENEMY_MOTIONS } from '../enemy/enemyMotions';
import { ENEMIES } from '../game/rules';
import { createStage, type Stage } from './scene';
import { createPreviewUI } from './ui';

const canvas = document.querySelector<HTMLCanvasElement>('#stage');
const nav = document.querySelector<HTMLElement>('#motion-nav');
if (!canvas || !nav) throw new Error('Preview markup is missing (#stage / #motion-nav)');

function showFatalError(message: string): void {
  const box = document.createElement('div');
  box.className = 'fatal';
  box.setAttribute('role', 'alert');
  box.textContent = message;
  document.body.append(box);
}

let stage: Stage;
try {
  stage = createStage(canvas, createMaterials());
} catch (error) {
  console.error(error);
  showFatalError('WebGL を初期化できませんでした。ハードウェアアクセラレーションが有効なブラウザで開いてください。');
  throw error;
}

const { scene, camera, renderer, controls, resize, resetCamera } = stage;

// ------------------------------------------------------------------ player
// Invisible pose rig driving the VRM (the only player model; .vrm is gitignored).
const rig = createRig();

let vrmStatus: 'loading' | 'loaded' | 'missing' = 'loading';
let vrmPlayer: VrmPlayer | null = null;
import('../character/vrmPlayer')
  .then((mod) => mod.loadVrmPlayer('/models/aaa.vrm'))
  .then((player) => {
    vrmPlayer = player;
    vrmStatus = 'loaded';
    scene.add(player.group);
  })
  .catch((error) => {
    console.error(error);
    vrmStatus = 'missing';
    showFatalError('VRMモデルの読み込みに失敗しました（public/models/aaa.vrm を確認してください）。');
  });

// ------------------------------------------------------------------ animation playback
// Player actions plus hit reactions (hurt / down) so every authored motion can be previewed.
const ALL_MOTIONS: Motion[] = [...MOTIONS, ...REACTIONS];
const animator = new Animator(ALL_MOTIONS);
const motionById = new Map<string, Motion>(ALL_MOTIONS.map((motion) => [motion.id, motion]));

/** When set, the preview is frozen at a specific moment of a motion (dev debug / stills). */
let frozen: { id: string; time: number } | null = null;

function selectMotion(id: string): void {
  const motion = motionById.get(id);
  if (!motion) return;
  frozen = null;

  // Keep the current loop running when its own button is pressed again.
  const current = animator.currentMotion;
  if (current && current.id === id && motion.loop) {
    ui.setActive(id);
    return;
  }

  const toIdle = (): void => {
    ui.setActive('idle');
    animator.play('idle', { blendDuration: 0.16 });
  };
  // Down and getup share a boundary pose (DOWN_REST), so they chain with no
  // cross-fade: down settles on the floor and getup picks up from there.
  const onComplete = motion.loop
    ? undefined
    : id === 'down'
      ? () => {
          ui.setActive('getup');
          animator.play('getup', { blendDuration: 0, onComplete: toIdle });
        }
      : toIdle;

  animator.play(id, {
    // getup starts lying down; snap straight to it instead of morphing from standing.
    blendDuration: id === 'getup' ? 0 : current ? 0.1 : 0,
    onComplete,
  });
  ui.setActive(id);
}

const ui = createPreviewUI(nav, { motions: ALL_MOTIONS, onSelect: selectMotion });

// Enemy dummy row + scripted combos (viewer.html: #enemy-nav / #combo-nav).
let enemyUi: ReturnType<typeof createPreviewUI> | null = null;
const enemyNav = document.querySelector<HTMLElement>('#enemy-nav');
const comboNav = document.querySelector<HTMLElement>('#combo-nav');
if (enemyNav) {
  enemyUi = createPreviewUI(enemyNav, { motions: ENEMY_MOTIONS, onSelect: (id) => enemyPlay(id), keyboard: false });
}
if (comboNav) {
  const COMBO_LABELS: Record<string, { label: string; sub: string }> = {
    punch: { label: 'パンチ被弾', sub: 'JAB → HURT' },
    kick: { label: '蹴り被弾', sub: 'MAE-GERI → HURT' },
    high: { label: 'ハイキック', sub: 'MAWASHI → DOWN' },
    'enemy-attack': { label: '敵の攻撃', sub: 'ATTACK → HURT' },
  };
  for (const [name, meta] of Object.entries(COMBO_LABELS)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'motion combo';
    const label = document.createElement('span');
    label.className = 'motion__label';
    label.textContent = meta.label;
    const sub = document.createElement('span');
    sub.className = 'motion__sub';
    sub.textContent = meta.sub;
    button.append(label, sub);
    button.addEventListener('click', () => combo(name));
    comboNav.append(button);
  }
}

selectMotion('idle');

// ------------------------------------------------------------------ enemy dummy
// A grunt standing downrange so player attacks and enemy reactions can be
// previewed together (same rig/applyPose/groundFeet pipeline as the game view).
const enemyRig = createRig();
const enemyMats = createMaterials();
buildEnemy(enemyRig, enemyMats, 'grunt');
enemyRig.root.scale.setScalar(ENEMIES.grunt.scale);
enemyRig.root.position.set(0, 0, 1.0);
enemyRig.root.rotation.y = Math.PI; // face the player (-Z)
scene.add(enemyRig.root);

const enemyMotionById = new Map<string, Motion>(ENEMY_MOTIONS.map((m) => [m.id, m]));
const enemyAnimator = new Animator(ENEMY_MOTIONS);
let enemyFrozen: { id: string; time: number } | null = null;

function enemyPlay(id: string, blendDuration = 0.1): void {
  const motion = enemyMotionById.get(id);
  if (!motion) return;
  enemyFrozen = null;
  const toIdle = (): void => {
    enemyAnimator.play('idle', { blendDuration: 0.16 });
    enemyUi?.setActive('idle');
  };
  const onComplete = motion.loop
    ? undefined
    : id === 'down'
      ? () => enemyAnimator.play('getup', { blendDuration: 0, onComplete: toIdle })
      : toIdle;
  enemyAnimator.play(id, { blendDuration, onComplete });
  enemyUi?.setActive(id);
}

// Scheduled one-shot actions for scripting combos (checked each tick).
const scheduled: Array<{ at: number; fn: () => void }> = [];
function schedule(delay: number, fn: () => void): void {
  scheduled.push({ at: elapsed + delay, fn });
}

enemyPlay('idle', 0);

/** Prebuilt fight combos: [player motion, enemy reaction delay, enemy motion]. */
const COMBOS: Record<string, { player: string; enemy: Array<{ at: number; id: string }> }> = {
  punch: { player: 'gyaku-zuki', enemy: [{ at: 0.24, id: 'hurt' }] },
  kick: { player: 'mae-geri', enemy: [{ at: 0.34, id: 'hurt' }] },
  high: { player: 'mawashi-geri', enemy: [{ at: 0.4, id: 'down' }] },
  'enemy-attack': { player: 'idle', enemy: [{ at: 0, id: 'attack' }, { at: 0.62, id: 'hurt' }] },
};
function combo(name: string): void {
  const c = COMBOS[name];
  if (!c) return;
  scheduled.length = 0;
  selectMotion(c.player);
  for (const e of c.enemy) schedule(e.at, () => enemyPlay(e.id, e.id === 'hurt' ? 0.04 : 0.05));
}

// ------------------------------------------------------------------ frame loop
const clock = new THREE.Clock();
let elapsed = 0;

/** Advance the preview by one step: sample pose, apply it, update camera and draw. */
function tick(delta: number): void {
  elapsed += delta;
  for (let i = scheduled.length - 1; i >= 0; i--) {
    if (scheduled[i]!.at <= elapsed) {
      const [event] = scheduled.splice(i, 1);
      event!.fn();
    }
  }

  const pose = frozen
    ? sampleMotion(motionById.get(frozen.id) ?? ALL_MOTIONS[0]!, frozen.time)
    : animator.update(delta);

  applyPose(rig, pose);
  groundFeet(rig, 0, delta);
  const exprId = frozen?.id ?? animator.currentMotion?.id;
  const exprTime = frozen ? frozen.time : animator.currentTime;
  const fistAmount = (() => {
    const id = exprId;
    if (id === 'hurt') return 0.75;
    if (id === 'down') return 0.55;
    if (id === 'walk' || id === 'idle') return 0.85;
    if (id === 'getup') return exprTime < 0.48 ? 0 : 1;
    return 1;
  })();
  const expressions = ((): Record<string, number> => {
    switch (exprId) {
      case 'gyaku-zuki':
        return { angry: exprTime < 0.17 ? 0.3 : exprTime < 0.34 ? 0.7 : 0.45, aa: exprTime >= 0.22 && exprTime <= 0.34 ? 0.45 : 0 };
      case 'mae-geri':
        return { angry: exprTime < 0.2 ? 0.35 : 0.65, aa: exprTime >= 0.26 && exprTime <= 0.36 ? 0.4 : 0 };
      case 'mawashi-geri':
        return { angry: exprTime < 0.24 ? 0.35 : 0.75, aa: exprTime >= 0.34 && exprTime <= 0.48 ? 0.45 : 0 };
      case 'hurt':
        return { surprised: 0.5, sad: 0.35, oh: 0.45, blink: 1 };
      case 'down':
        return { sad: 0.55, blink: Math.min(1, Math.max(0, (exprTime - 0.35) * 4)) };
      case 'getup':
        return { sad: Math.max(0, 0.45 - exprTime * 0.5), relaxed: Math.min(0.35, exprTime * 0.5), blink: exprTime < 0.2 ? 0.5 : 0 };
      case 'walk':
        return { relaxed: 0.25 };
      default:
        return { relaxed: 0.4 };
    }
  })();
  vrmPlayer?.retarget(rig, pose, frozen ? 0 : delta, fistAmount, expressions);

  // Enemy dummy: same sample -> applyPose -> groundFeet pipeline as the game.
  const enemyPose = enemyFrozen
    ? sampleMotion(enemyMotionById.get(enemyFrozen.id) ?? ENEMY_MOTIONS[0]!, enemyFrozen.time)
    : enemyAnimator.update(delta);
  applyPose(enemyRig, enemyPose);
  groundFeet(enemyRig, 0, delta);

  controls.update();
  renderer.render(scene, camera);
}

function frame(): void {
  tick(Math.min(clock.getDelta(), 0.05));
}
renderer.setAnimationLoop(frame);
window.addEventListener('resize', resize);

// ------------------------------------------------------------------ dev-only debug hook
if (import.meta.env.DEV) {
  const debug = {
    rig,
    get vrm() {
      return vrmPlayer;
    },
    /** Freeze the character at `time` seconds of a motion (no blending). */
    freeze(id: string, time: number): void {
      if (!motionById.has(id)) throw new Error(`Unknown motion: ${id}`);
      frozen = { id, time };
      ui.setActive(id);
    },
    /** Resume normal playback from idle. */
    resume(): void {
      frozen = null;
      animator.play('idle', { blendDuration: 0 });
      ui.setActive('idle');
    },
    play(id: string): void {
      selectMotion(id);
    },
    /** Play an enemy motion on the dummy grunt (ids: idle/walk/attack/hurt/down/getup). */
    enemyPlay(id: string): void {
      enemyPlay(id);
    },
    /** Freeze the enemy at `time` seconds of an enemy motion. */
    enemyFreeze(id: string, time: number): void {
      if (!enemyMotionById.has(id)) throw new Error(`Unknown enemy motion: ${id}`);
      enemyFrozen = { id, time };
    },
    enemyResume(): void {
      enemyFrozen = null;
      enemyAnimator.play('idle', { blendDuration: 0 });
    },
    /** Run a scripted fight combo (punch / kick / high / enemy-attack). */
    combo(name: keyof typeof COMBOS): void {
      combo(name);
    },
    /** Advance playback deterministically (seconds), independent of requestAnimationFrame. */
    advance(seconds: number, step = 1 / 60): void {
      const steps = Math.max(1, Math.round(Math.min(seconds, 10) / step));
      for (let i = 0; i < steps; i++) tick(step);
    },
    camera(px: number, py: number, pz: number, tx: number, ty: number, tz: number): void {
      camera.position.set(px, py, pz);
      controls.target.set(tx, ty, tz);
      controls.update();
    },
    resetCamera,
    get state() {
      return {
        current: animator.currentMotion?.id ?? null,
        time: animator.currentTime,
        frozen: frozen ? { ...frozen } : null,
        activeButton: nav.querySelector('.motion[aria-pressed="true"]')?.getAttribute('data-motion') ?? null,
        enemy: enemyAnimator.currentMotion?.id ?? null,
        vrm: vrmStatus,
        cameraPos: camera.position.toArray().map((n) => Number(n.toFixed(3))),
        cameraTarget: controls.target.toArray().map((n) => Number(n.toFixed(3))),
      };
    },
  };
  (window as unknown as { __playerPreview: typeof debug }).__playerPreview = debug;
}
