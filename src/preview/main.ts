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
import { assetUrl } from '../assetUrl';
import { ATTACKS, ENEMIES, STAGE, type AttackId } from '../game/rules';
import { createHitFx, type HitKind } from './hitFx';
import { shouldDisposeOnPageHide } from './lifecycle';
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
  .then((mod) => mod.loadVrmPlayer(assetUrl(import.meta.env.BASE_URL, 'models/aaa.vrm')))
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

import type { ReactionId } from '../character/reactions';
import type { EnemyMotionId } from '../enemy/enemyMotions';
import type { PlayerMotionId } from '../character/motions';

// ------------------------------------------------------------------ animation playback
// Player actions plus hit reactions (hurt / down) so every authored motion can be previewed.
const ALL_MOTIONS: Motion[] = [...MOTIONS, ...REACTIONS];
const animator = new Animator(ALL_MOTIONS);
const motionById = new Map<string, Motion>(ALL_MOTIONS.map((motion) => [motion.id, motion]));

/** When set, the preview is frozen at a specific moment of a motion (dev debug / stills). */
let frozen: { id: string; time: number } | null = null;

function selectMotion(id: string, speed = 1): void {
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
          // Hold the downed pose for a beat before getting up: the game ends the
          // run on a player knockdown, so this recovery is preview-only.
          schedule(PREVIEW_DOWN_HOLD, () => {
            ui.setActive('getup');
            animator.play('getup', { blendDuration: 0, onComplete: toIdle });
          });
        }
      : toIdle;

  animator.play(id, {
    // getup starts lying down; snap straight to it instead of morphing from standing.
    blendDuration: id === 'getup' ? 0 : current ? 0.1 : 0,
    speed,
    onComplete,
  });
  ui.setActive(id);
}

// ------------------------------------------------------------------ combo timings
// Contact times and playback speeds come from the same rules the game uses,
// so the viewer shows the real active windows instead of hand-tuned delays.
type ComboName = 'punch' | 'kick' | 'high' | 'low' | 'upper' | 'rush' | 'elbow' | 'knee' | 'axe' | 'special' | 'enemy-attack' | 'enemy-kick' | 'enemy-combo' | 'enemy-sweep' | 'enemy-headlock' | 'enemy-headlock-escape';
type HeadlockCombo = 'enemy-headlock' | 'enemy-headlock-escape';
type HitTarget = 'enemy' | 'player';

interface Combo {
  label: string;
  sub: string;
  player: PlayerMotionId | ReactionId;
  playerSpeed: number;
  /** Seconds from combo start to contact (same clock as the game simulation). */
  contact: number;
  target: HitTarget;
  reaction: ReactionId;
  reactionSpeed: number;
  /** Enemy distance in metres at contact. */
  distance: number;
  /** Real active window of the strike, in seconds from combo start. */
  active: { start: number; end: number };
  /** Enemy motion started with the combo (e.g. the grunt's attack), if any. */
  enemyStart?: EnemyMotionId;
  fx: HitKind;
  knockback: number;
  hitstop: number;
}

const HURT_CLIP = REACTIONS.find((m) => m.id === 'hurt')?.duration ?? 0.42;
// The dummy is a grunt, so its flinch window comes from ENEMIES.grunt, not the player's.
const PLAYER_HURT_SPEED = HURT_CLIP / STAGE.hurtTime;
const ENEMY_HURT_SPEED = HURT_CLIP / ENEMIES.grunt.hurtTime;
// Down and getup are stretched to the game's configured ground timings instead of
// being chained back to back the moment the clip ends.
const DOWN_CLIP = ENEMY_MOTIONS.find((m) => m.id === 'down')?.duration ?? 1;
const GETUP_CLIP = ENEMY_MOTIONS.find((m) => m.id === 'getup')?.duration ?? 1;
const ENEMY_DOWN_SPEED = DOWN_CLIP / ENEMIES.grunt.downTime;
const ENEMY_GETUP_SPEED = GETUP_CLIP / ENEMIES.grunt.getupTime;
/** The player has no in-game recovery, so the preview holds the down pose this long. */
const PREVIEW_DOWN_HOLD = 0.6;

// Boss headlock: grab active connects -> hold loop (mash to escape) -> slam follow-up.
const HEADLOCK_MOVE = ENEMIES.boss.attacks.find((a) => a.id === 'headlock')!;
const HEADLOCK_HOLD = HEADLOCK_MOVE.hold!;
const HEADLOCK_FINISH = ENEMIES.boss.attacks.find((a) => a.id === HEADLOCK_HOLD.finish)!;
/** Viewer-only: time from the grab landing until eight mash presses break free. */
const HEADLOCK_ESCAPE_DELAY = 0.66;

function playerCombo(attackId: AttackId, label: string, sub: string): Combo {
  const a = ATTACKS[attackId];
  return {
    label,
    sub,
    player: a.motion,
    playerSpeed: a.speed,
    // ATTACKS timings are already real seconds (clip time / speed) in the game.
    contact: a.activeStart,
    active: { start: a.activeStart, end: a.activeEnd },
    target: 'enemy',
    reaction: a.knockdown ? 'down' : 'hurt',
    reactionSpeed: a.knockdown ? ENEMY_DOWN_SPEED : ENEMY_HURT_SPEED,
    distance: a.reach - 0.07,
    fx: a.heavy ? 'heavy' : 'light',
    knockback: a.knockback,
    hitstop: a.hitstop,
  };
}

const COMBOS: Record<ComboName, Combo> = {
  punch: playerCombo('punch', 'パンチ被弾', 'JAB → HURT'),
  kick: playerCombo('kick', '蹴り被弾', 'MAE-GERI → HURT'),
  high: playerCombo('high', 'ハイキック', 'MAWASHI → DOWN'),
  low: playerCombo('low', '下段蹴り', 'LOW → STAGGER'),
  upper: playerCombo('upper', 'アッパー', 'UPPER → DOWN'),
  rush: playerCombo('rush', '踏み込み正拳', 'DASH → HURT'),
  elbow: playerCombo('elbow', '肘打ち', 'ELBOW → STAGGER'),
  knee: playerCombo('knee', '膝蹴り', 'KNEE → HURT'),
  axe: playerCombo('axe', '踵落とし', 'AXE → DOWN'),
  special: playerCombo('special', '必殺・昇龍脚', 'SPECIAL → DOWN'),
  'enemy-attack': {
    label: '敵の攻撃',
    sub: 'ATTACK → HURT',
    player: 'idle',
    playerSpeed: 1,
    contact: ENEMIES.grunt.attackActive,
    // The game lands the enemy hit on the first frame past attackActive (one-shot
    // check), so the window runs from that moment until the attack ends.
    active: { start: ENEMIES.grunt.attackActive, end: ENEMIES.grunt.attackDuration },
    target: 'player',
    reaction: 'hurt',
    reactionSpeed: PLAYER_HURT_SPEED,
    distance: ENEMIES.grunt.attackReach - 0.08,
    enemyStart: 'attack',
    fx: 'enemy',
    knockback: STAGE.playerKnockback,
    hitstop: 0.06,
  },
  'enemy-kick': (() => {
    const move = ENEMIES.grunt.attacks.find((a) => a.id === 'kick')!;
    return {
      label: '敵の蹴り',
      sub: 'KICK → HURT',
      player: 'idle',
      playerSpeed: 1,
      contact: move.active,
      active: { start: move.active, end: move.duration },
      target: 'player',
      reaction: 'hurt',
      reactionSpeed: PLAYER_HURT_SPEED,
      distance: move.reach - 0.08,
      enemyStart: move.motion,
      fx: 'enemy',
      knockback: move.knockback,
      hitstop: 0.06,
    } satisfies Combo;
  })(),
  'enemy-combo': (() => {
    const move = ENEMIES.boss.attacks.find((a) => a.id === 'combo')!;
    return {
      label: '敵の連撃',
      sub: 'RUSH → HURT',
      player: 'idle',
      playerSpeed: 1,
      contact: move.active,
      active: { start: move.active, end: move.duration },
      target: 'player',
      reaction: 'hurt',
      reactionSpeed: PLAYER_HURT_SPEED,
      distance: move.reach - 0.08,
      enemyStart: move.motion,
      fx: 'enemy',
      knockback: move.knockback,
      hitstop: 0.05,
    } satisfies Combo;
  })(),
  'enemy-sweep': (() => {
    const move = ENEMIES.boss.attacks.find((a) => a.id === 'heavy')!;
    return {
      label: '敵の大振り',
      sub: 'SWEEP → HURT',
      player: 'idle',
      playerSpeed: 1,
      contact: move.active,
      active: { start: move.active, end: move.duration },
      target: 'player',
      reaction: 'hurt',
      reactionSpeed: PLAYER_HURT_SPEED,
      distance: move.reach - 0.08,
      enemyStart: move.motion,
      fx: 'heavy',
      knockback: move.knockback,
      hitstop: 0.09,
    } satisfies Combo;
  })(),
  'enemy-headlock': {
    label: 'ヘッドロック',
    sub: 'GRAB → HOLD → SLAM',
    player: 'idle',
    playerSpeed: 1,
    contact: HEADLOCK_MOVE.active,
    active: { start: HEADLOCK_MOVE.active, end: HEADLOCK_MOVE.active + HEADLOCK_HOLD.duration },
    target: 'player',
    reaction: 'held',
    reactionSpeed: 1,
    distance: 1.0,
    fx: 'enemy',
    knockback: HEADLOCK_FINISH.knockback,
    hitstop: 0.05,
  },
  'enemy-headlock-escape': {
    label: 'ヘッドロック脱出',
    sub: 'GRAB → MASH → ESCAPE',
    player: 'idle',
    playerSpeed: 1,
    // contact is the escape moment; the grab lands HEADLOCK_ESCAPE_DELAY earlier.
    contact: HEADLOCK_MOVE.active + HEADLOCK_ESCAPE_DELAY,
    active: {
      start: HEADLOCK_MOVE.active + HEADLOCK_ESCAPE_DELAY,
      end: HEADLOCK_MOVE.active + HEADLOCK_HOLD.duration - 1e-6,
    },
    target: 'player',
    reaction: 'held',
    reactionSpeed: 1,
    distance: 1.0,
    fx: 'enemy',
    knockback: 0,
    hitstop: 0.04,
  },
};

const ui = createPreviewUI(nav, { motions: ALL_MOTIONS, onSelect: selectMotion });

// Enemy dummy row + scripted combos (viewer.html: #enemy-nav / #combo-nav).
let enemyUi: ReturnType<typeof createPreviewUI> | null = null;
const enemyNav = document.querySelector<HTMLElement>('#enemy-nav');
const comboNav = document.querySelector<HTMLElement>('#combo-nav');
if (enemyNav) {
  enemyUi = createPreviewUI(enemyNav, { motions: ENEMY_MOTIONS, onSelect: (id) => enemyPlay(id), keyboard: false });
}
if (comboNav) {
  for (const [name, c] of Object.entries(COMBOS) as Array<[ComboName, Combo]>) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'motion combo';
    const label = document.createElement('span');
    label.className = 'motion__label';
    label.textContent = c.label;
    const sub = document.createElement('span');
    sub.className = 'motion__sub';
    sub.textContent = `${c.sub} · ${c.contact.toFixed(2)}s`;
    button.title = `${c.label} — ${c.sub} · ${c.contact.toFixed(2)}s`;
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
enemyRig.root.rotation.y = Math.PI; // face the player (-Z), as in the game
scene.add(enemyRig.root);

const enemyMotionById = new Map<string, Motion>(ENEMY_MOTIONS.map((m) => [m.id, m]));
const enemyAnimator = new Animator(ENEMY_MOTIONS);
let enemyFrozen: { id: string; time: number } | null = null;

function enemyPlay(id: string, blendDuration = 0.1, speed = 1): void {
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
      ? () => enemyAnimator.play('getup', { blendDuration: 0, speed: ENEMY_GETUP_SPEED, onComplete: toIdle })
      : toIdle;
  enemyAnimator.play(id, { blendDuration, speed: id === 'down' ? ENEMY_DOWN_SPEED : speed, onComplete });
  enemyUi?.setActive(id);
}

// Scheduled one-shot actions for scripting combos (checked each tick).
const scheduled: Array<{ at: number; fn: () => void }> = [];
function schedule(delay: number, fn: () => void): void {
  scheduled.push({ at: elapsed + delay, fn });
}

// Hit feedback mirroring the game: spark, contact freeze and knockback.
const hitFx = createHitFx(scene, camera);
// Free the spark geometries when the page goes away.
window.addEventListener('pagehide', (event) => {
  // A back/forward-cache restore keeps this JS heap: disposing shared geometry
  // on a cached page would leave the viewer with a dead effect group.
  if (shouldDisposeOnPageHide(event.persisted)) {
    hitFx.dispose();
    stage.dispose();
  }
});
let hitstop = 0;
let enemyBaseZ = 1.0;
/** User override for the enemy spacing; survives combo restarts until cleared. */
let distanceOverride: number | null = null;
let enemyKnock = 0;
let playerKnock = 0;
/** When set, the player rig is pinned to the enemy's hold anchor (enemy-local left/forward, viewer metres). */
let heldAt: { left: number; forward: number } | null = null;
/** Player anchor used once released from a hold (viewer x/z), before knockback is applied. */
const playerRest = { x: 0, z: 0 };
/** Visual override for the enemy dummy scale (boss movesets use ENEMIES.boss.scale). */
let enemyScaleOverride: number | null = null;

let lastHit: { combo: ComboName; contact: number; landed: boolean } | null = null;

// Cinematic overlays (special art / finisher / screen flash) so the viewer shows
// the same flavour as the game stage.
const appRoot = document.getElementById('app') ?? document.body;
function makeOverlay(className: string): HTMLDivElement {
  const node = document.createElement('div');
  node.className = className;
  node.setAttribute('aria-hidden', 'true');
  appRoot.append(node);
  return node;
}
const cineFlash = makeOverlay('cine-flash');
const cineRays = makeOverlay('cine-rays');
const cineBanner = makeOverlay('cine-banner');
const cineBannerMain = document.createElement('span');
cineBannerMain.className = 'cine-banner__main';
cineBannerMain.textContent = '必殺・昇龍脚';
const cineBannerSub = document.createElement('span');
cineBannerSub.className = 'cine-banner__sub';
cineBannerSub.textContent = 'SPECIAL ART — PHOENIX RISE';
cineBanner.append(cineBannerMain, cineBannerSub);
const cineFinish = makeOverlay('cine-finish');
const cineFinishMain = document.createElement('span');
cineFinishMain.className = 'cine-finish__main';
cineFinishMain.textContent = 'とどめ!!';
const cineFinishSub = document.createElement('span');
cineFinishSub.className = 'cine-finish__sub';
cineFinishSub.textContent = 'FINISH BLOW';
cineFinish.append(cineFinishMain, cineFinishSub);
const cineSlash = makeOverlay('cine-slash');
let flashLevel = 0;

const FLASH_BG = {
  light: 'radial-gradient(circle at 55% 45%, rgba(255,252,240,0.9), rgba(255,214,150,0.45) 32%, rgba(255,150,110,0) 70%)',
  heavy: 'radial-gradient(circle at 55% 45%, rgba(255,250,220,0.96), rgba(255,178,96,0.62) 34%, rgba(255,100,110,0) 78%)',
  enemy: 'radial-gradient(circle at 50% 50%, rgba(255,90,100,0.55), rgba(180,40,70,0) 72%)',
  special:
    'radial-gradient(circle at 50% 45%, rgba(255,255,248,1), rgba(255,222,140,0.85) 30%, rgba(255,120,180,0.5) 58%, rgba(120,80,255,0) 86%)',
  finish:
    'radial-gradient(circle at 50% 45%, rgba(255,255,255,1) 0%, rgba(255,246,210,0.94) 26%, rgba(255,170,90,0.7) 48%, rgba(255,70,96,0.45) 68%, rgba(90,30,120,0) 88%)',
} as const;

function flashFor(kind: keyof typeof FLASH_BG, level: number): void {
  cineFlash.style.background = FLASH_BG[kind];
  flashLevel = Math.max(flashLevel, level);
  // Apply immediately so the flash is visible even while hitstop freezes ticks.
  cineFlash.style.opacity = flashLevel.toFixed(3);
}
function replayOverlay(el: HTMLElement, extraClass?: string): void {
  el.classList.remove('is-show', 'is-mega');
  void el.offsetWidth;
  if (extraClass) el.classList.add(extraClass);
  el.classList.add('is-show');
}
function showSpecialCard(): void {
  flashFor('special', 0.78);
  replayOverlay(cineBanner);
  replayOverlay(cineRays);
}
function showFinishCard(mega: boolean): void {
  flashFor('finish', 0.88);
  cineBanner.classList.remove('is-show');
  replayOverlay(cineFinish, mega ? 'is-mega' : undefined);
  replayOverlay(cineSlash, mega ? 'is-mega' : undefined);
  replayOverlay(cineRays);
}

enemyPlay('idle', 0);

/** Play a scripted exchange: an attack followed by the target's reaction at contact.
 * `contactOffset` shifts the hit moment for side-by-side tuning (seconds). */
function combo(name: ComboName, contactOffset = 0): void {
  const c = COMBOS[name];
  if (!c) return;
  if (!Number.isFinite(contactOffset)) throw new Error(`Invalid contact offset: ${contactOffset}`);
  const contact = c.contact + contactOffset;
  // The offset exists to tune within the real active window, not to fake hits
  // outside it: a hit that could not have landed in the game must not show here.
  if (contact < c.active.start - 1e-6 || contact > c.active.end + 1e-6) {
    throw new Error(
      `Contact ${contact.toFixed(3)}s is outside the active window ${c.active.start.toFixed(3)}-${c.active.end.toFixed(3)}s for ${name}`,
    );
  }
  if (name === 'enemy-headlock' || name === 'enemy-headlock-escape') {
    headlockCombo(name, contact);
    return;
  }
  scheduled.length = 0;
  hitstop = 0;
  hitFx.reset();
  enemyKnock = 0;
  playerKnock = 0;
  heldAt = null;
  playerRest.x = 0;
  playerRest.z = 0;
  enemyScaleOverride = null;
  enemyRig.root.scale.setScalar(ENEMIES.grunt.scale);
  enemyBaseZ = distanceOverride ?? c.distance;
  enemyRig.root.position.z = enemyBaseZ;
  lastHit = null;
  // Reset cinematic overlays for the new exchange.
  flashLevel = 0;
  cineFlash.style.opacity = '0';
  cineBanner.classList.remove('is-show');
  cineFinish.classList.remove('is-show', 'is-mega');
  cineSlash.classList.remove('is-show', 'is-mega');
  cineRays.classList.remove('is-show');
  const isSpecial = c.player === 'special-kick';
  const isFinisher = c.target === 'enemy' && c.reaction === 'down';
  if (isSpecial) showSpecialCard();
  if (c.enemyStart) enemyPlay(c.enemyStart, 0.05, 1);
  else enemyPlay('idle', 0);
  selectMotion(c.player, c.playerSpeed);
  const startTime = elapsed;
  schedule(contact, () => {
    const actual = elapsed - startTime;
    // The tick that crosses the contact can land past the active window even
    // when the nominal contact is inside it: report a miss, never a fake hit.
    if (actual > c.active.end + 1e-6) {
      lastHit = { combo: name, contact: actual, landed: false };
      return;
    }
    lastHit = { combo: name, contact: actual, landed: true };
    hitFx.spawn(
      c.target === 'enemy' ? 0.06 : -0.06,
      c.fx === 'heavy' ? 1.34 : 1.1,
      c.target === 'enemy' ? enemyBaseZ * 0.55 : 0.12,
      c.fx,
    );
    hitFx.slash(
      c.target === 'enemy' ? 0.03 : -0.03,
      c.fx === 'heavy' ? 1.28 : 1.08,
      c.target === 'enemy' ? enemyBaseZ * 0.3 : 0.2,
      c.fx,
    );
    if (isSpecial) {
      hitFx.spawn(0.06, 1.22, enemyBaseZ * 0.45, 'heavy');
      hitFx.slash(0.03, 1.18, enemyBaseZ * 0.36, 'heavy');
    }
    if (isFinisher) showFinishCard(isSpecial);
    else if (c.fx === 'enemy') flashFor('enemy', 0.42);
    else if (c.fx === 'heavy') flashFor('heavy', 0.55);
    else flashFor('light', 0.28);
    hitstop = c.hitstop;
    if (c.target === 'enemy') {
      enemyKnock = c.knockback;
      enemyPlay(c.reaction, c.reaction === 'hurt' ? 0.04 : 0.05, c.reactionSpeed);
    } else {
      playerKnock = c.knockback;
      selectMotion(c.reaction, c.reactionSpeed);
    }
  });
}

function headlockCombo(name: HeadlockCombo, contact: number): void {
  const c = COMBOS[name];
  const hold = HEADLOCK_HOLD;
  const anchor = hold.anchor;
  const finish = HEADLOCK_FINISH;
  scheduled.length = 0;
  hitstop = 0;
  hitFx.reset();
  enemyKnock = 0;
  playerKnock = 0;
  heldAt = null;
  playerRest.x = 0;
  playerRest.z = 0;
  enemyScaleOverride = ENEMIES.boss.scale;
  enemyBaseZ = distanceOverride ?? c.distance;
  enemyRig.root.position.z = enemyBaseZ;
  enemyRig.root.scale.setScalar(ENEMIES.boss.scale);
  lastHit = null;
  flashLevel = 0;
  cineFlash.style.opacity = '0';
  cineBanner.classList.remove('is-show');
  cineFinish.classList.remove('is-show', 'is-mega');
  cineSlash.classList.remove('is-show', 'is-mega');
  cineRays.classList.remove('is-show');
  selectMotion(c.player, 1);
  enemyPlay(HEADLOCK_MOVE.motion, 0.04, 1);
  const startTime = elapsed;
  let released = false;

  const releaseToRest = (): void => {
    released = true;
    heldAt = null;
    playerRest.x = -anchor.left;
    playerRest.z = enemyBaseZ - anchor.forward;
  };

  // Active frame of the grab: pin the player to the enemy-local anchor and start the hold.
  // For the escape combo `contact` is the breakout moment, so the grab lands earlier.
  const grabAt = name === 'enemy-headlock-escape' ? contact - HEADLOCK_ESCAPE_DELAY : contact;
  schedule(grabAt, () => {
    const actual = elapsed - startTime;
    // Like the base combos: a contact that crosses past the window reports a miss, never a fake hit.
    if (actual > c.active.end + 1e-6) {
      lastHit = { combo: name, contact: actual, landed: false };
      return;
    }
    lastHit = { combo: name, contact: actual, landed: true };
    heldAt = { left: anchor.left, forward: anchor.forward };
    selectMotion('held');
    enemyPlay(hold.motion, 0.05, 1);
    hitstop = 0.05;
    flashFor('light', 0.28);
    hitFx.spawn(-0.04, 1.12, enemyBaseZ * 0.55, 'light');
  });

  // Squeeze ticks during the hold (same cadence as the simulation).
  for (let t = hold.tickInterval; t < hold.duration - 1e-9; t += hold.tickInterval) {
    schedule(grabAt + t, () => {
      if (!heldAt) return;
      // A small, short pulse at the gripping forearm: the full-size hit spark would
      // white out the hold pose at every squeeze tick.
      hitFx.spawn(-0.05, 1.08, enemyBaseZ * 0.55, 'light', 0.42);
      flashFor('enemy', 0.3);
      hitstop = Math.max(hitstop, 0.03);
    });
  }

  if (name === 'enemy-headlock-escape') {
    // Mashing breaks the hold: the player pops free and the boss staggers.
    schedule(contact, () => {
      releaseToRest();
      selectMotion('idle', 1);
      enemyPlay('hurt', 0.04, 1);
      flashFor('heavy', 0.42);
      // A tighter burst than a full heavy hit: the player popping free must stay visible.
      hitFx.spawn(0.0, 1.16, enemyBaseZ * 0.5, 'heavy', 0.62);
      hitstop = Math.max(hitstop, 0.04);
    });
    return;
  }

  // Hold timer runs out: the boss swings into the slam follow-up.
  const slamAt = contact + hold.duration + finish.active;
  schedule(contact + hold.duration, () => {
    if (released) return;
    enemyPlay(finish.motion, 0.05, 1);
  });
  // Slam impact: the player is thrown clear and knocked down, then gets up.
  schedule(slamAt, () => {
    releaseToRest();
    playerKnock = finish.knockback;
    selectMotion('down', 1);
    flashFor('heavy', 0.55);
    hitFx.spawn(-0.05, 1.1, enemyBaseZ * 0.55, 'heavy');
    hitFx.slash(-0.03, 1.05, enemyBaseZ * 0.3, 'heavy');
    hitstop = Math.max(hitstop, 0.09);
  });
}

// ------------------------------------------------------------------ frame loop
const clock = new THREE.Clock();
let elapsed = 0;

/** Advance the preview by one step: sample pose, apply it, update camera and draw. */
function tick(delta: number): void {
  // Contact freeze: hold poses, root motion, sparks and the combat clock. A tick
  // that crosses the end of the freeze runs the remainder instead of dropping it.
  if (hitstop > 0) {
    const frozenTime = Math.min(hitstop, delta);
    hitstop -= frozenTime;
    delta -= frozenTime;
  }
  if (delta > 1e-9) {
    if (flashLevel > 0) {
      flashLevel = Math.max(0, flashLevel - delta * 3.1);
      cineFlash.style.opacity = flashLevel.toFixed(3);
    }
    hitFx.update(delta);
    elapsed += delta;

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
        case 'low-kick':
          return { angry: exprTime < 0.16 ? 0.35 : 0.6, aa: exprTime >= 0.2 && exprTime <= 0.32 ? 0.4 : 0 };
        case 'upper-cut':
          return { angry: exprTime < 0.17 ? 0.4 : 0.75, aa: exprTime >= 0.17 && exprTime <= 0.28 ? 0.45 : 0 };
        case 'rush-punch':
          return { angry: exprTime < 0.19 ? 0.45 : 0.75, aa: exprTime >= 0.22 && exprTime <= 0.34 ? 0.45 : 0 };
        case 'elbow-strike':
          return { angry: exprTime < 0.12 ? 0.4 : 0.7, aa: exprTime >= 0.14 && exprTime <= 0.24 ? 0.4 : 0 };
        case 'knee-strike':
          return { angry: exprTime < 0.15 ? 0.4 : 0.7, aa: exprTime >= 0.15 && exprTime <= 0.25 ? 0.4 : 0 };
        case 'axe-kick':
          return { angry: exprTime < 0.27 ? 0.45 : 0.75, aa: exprTime >= 0.30 && exprTime <= 0.40 ? 0.45 : 0 };
        case 'special-kick':
          return { angry: exprTime < 0.32 ? 0.45 : 0.9, aa: exprTime >= 0.4 && exprTime <= 0.52 ? 0.55 : 0.1 };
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

    // Scheduled events share the animation clock and are checked after this
    // frame's animation update, so the pose is at (or just past) contact.
    for (let i = scheduled.length - 1; i >= 0; i--) {
      if (scheduled[i]!.at <= elapsed) {
        const [event] = scheduled.splice(i, 1);
        event!.fn();
      }
    }

    // Knockback decays with the animation clock; a contact that starts hitstop
    // this frame does not move the target.
    if (hitstop <= 0) {
      const decay = Math.exp(-delta * 9);
      enemyKnock *= decay;
      playerKnock *= decay;
    }
  }

  enemyRig.root.position.z = enemyBaseZ + enemyKnock;
  enemyRig.root.scale.setScalar(enemyScaleOverride ?? ENEMIES.grunt.scale);
  if (heldAt) {
    rig.root.position.set(-heldAt.left, 0, enemyBaseZ - heldAt.forward);
  } else {
    // Knockback pushes the player away from the enemy (toward the camera / -Z).
    rig.root.position.set(playerRest.x, 0, playerRest.z - playerKnock);
  }
  rig.root.rotation.y = 0;
  vrmPlayer?.group.position.copy(rig.root.position);
  vrmPlayer?.group.rotation.copy(rig.root.rotation);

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
    enemyRig,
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
    /** Pin the player to the enemy's hold anchor (enemy-local left/forward, viewer metres); null releases. */
    held(left: number | null, forward = 0): void {
      if (left !== null && (!Number.isFinite(left) || !Number.isFinite(forward))) throw new Error('Invalid hold anchor');
      heldAt = left === null ? null : { left, forward };
    },
    /** Override the enemy dummy's visual scale (e.g. ENEMIES.boss.scale); null restores grunt scale. */
    enemyScale(scale: number | null): void {
      if (scale !== null && (!Number.isFinite(scale) || scale <= 0)) throw new Error(`Invalid enemy scale: ${scale}`);
      enemyScaleOverride = scale;
      enemyRig.root.scale.setScalar(scale ?? ENEMIES.grunt.scale);
    },
    /** Run a scripted fight combo (punch / kick / high / low / upper / rush / elbow / knee / axe / special / enemy-attack / enemy-kick / enemy-combo / enemy-sweep / enemy-headlock / enemy-headlock-escape).
     * Optional second argument shifts the contact by that many seconds. */
    combo(name: ComboName, contactOffset = 0): void {
      combo(name, contactOffset);
    },
    /** Stop the live frame loop so the next advance()/freeze() frame stays on screen for a capture. */
    pause(): void {
      renderer.setAnimationLoop(null);
    },
    /** Restart the live frame loop after pause() without a time jump. */
    unpause(): void {
      clock.getDelta();
      renderer.setAnimationLoop(frame);
    },
    /** Contact timings and distances derived from the game rules. */
    get timings(): Record<ComboName, Combo> {
      return COMBOS;
    },
    /** Override the enemy's resting distance in metres (also the spark position).
     * Persists across combo restarts; pass null to clear. */
    distance(z: number | null): void {
      if (z !== null && !Number.isFinite(z)) throw new Error(`Invalid distance: ${z}`);
      distanceOverride = z;
      if (z !== null) enemyBaseZ = z;
      enemyRig.root.position.z = enemyBaseZ + enemyKnock;
    },
    /** Advance playback deterministically by exactly min(seconds, 10) seconds.
     *  Throws on a negative/non-finite duration or a non-positive step; returns the
     *  advanced duration. The remainder of a partial step is simulated as one last,
     *  shorter tick so the requested duration is honoured exactly. */
    advance(seconds: number, step = 1 / 60): number {
      if (!Number.isFinite(seconds) || seconds < 0) throw new Error(`Invalid duration: ${seconds}`);
      if (seconds > 10) throw new Error(`Duration too long for a deterministic advance: ${seconds}s (max 10s)`);
      if (!Number.isFinite(step) || step <= 0) throw new Error(`Invalid step: ${step}`);
      const total = seconds;
      const steps = Math.floor(total / step);
      for (let i = 0; i < steps; i++) tick(step);
      const rest = total - steps * step;
      if (rest > 0) tick(rest);
      return total;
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
        hitstop: Number(hitstop.toFixed(3)),
        distance: Number(enemyBaseZ.toFixed(3)),
        lastHit: lastHit ? { ...lastHit } : null,
        vrm: vrmStatus,
        cameraPos: camera.position.toArray().map((n) => Number(n.toFixed(3))),
        cameraTarget: controls.target.toArray().map((n) => Number(n.toFixed(3))),
      };
    },
  };
  (window as unknown as { __playerPreview: typeof debug }).__playerPreview = debug;
}
