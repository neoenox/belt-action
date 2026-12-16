import './preview.css';
import * as THREE from 'three';
import { Animator, sampleMotion, type Motion } from '../character/animation';
import { applyPose } from '../character/applyPose';
import { buildPlayer } from '../character/buildPlayer';
import { createMaterials } from '../character/materials';
import { requestModel } from '../character/modelSource';
import { MOTIONS } from '../character/motions';
import { REACTIONS } from '../character/reactions';
import { createRig } from '../character/rig';
import type { VrmPlayer } from '../character/vrmPlayer';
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
const rig = createRig();
buildPlayer(rig, createMaterials());
scene.add(rig.root);

// Local VRM model (author-owned, personal use) driven from the same poses. Used automatically
// when public/models/aaa.vrm exists; ?model=builtin forces the procedural character.
// The .vrm file is gitignored and never distributed.
const modelRequest = requestModel();
const useVrm = modelRequest !== 'builtin';
let vrmStatus: 'off' | 'loading' | 'loaded' | 'missing' = useVrm ? 'loading' : 'off';
let vrmPlayer: VrmPlayer | null = null;
if (useVrm) {
  // Hide the built-in character while the VRM loads so it never flashes first.
  rig.root.visible = false;
  import('../character/vrmPlayer')
    .then((mod) => mod.loadVrmPlayer('/models/aaa.vrm'))
    .then((player) => {
      vrmPlayer = player;
      vrmStatus = 'loaded';
      scene.add(player.group);
    })
    .catch((error) => {
      if (modelRequest === 'vrm') {
        console.error(error);
        showFatalError('VRMモデルの読み込みに失敗しました（public/models/aaa.vrm を確認してください）。');
      } else {
        vrmStatus = 'missing';
        rig.root.visible = true;
        console.info('VRM model not found; using the built-in character.', error);
      }
    });
}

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

  animator.play(id, {
    blendDuration: current ? 0.1 : 0,
    onComplete: motion.loop
      ? undefined
      : () => {
          ui.setActive('idle');
          animator.play('idle', { blendDuration: 0.16 });
        },
  });
  ui.setActive(id);
}

const ui = createPreviewUI(nav, { motions: ALL_MOTIONS, onSelect: selectMotion });

selectMotion('idle');

// ------------------------------------------------------------------ frame loop
const clock = new THREE.Clock();
let elapsed = 0;

/** Advance the preview by one step: sample pose, apply it, update camera and draw. */
function tick(delta: number): void {
  elapsed += delta;

  const pose = frozen
    ? sampleMotion(motionById.get(frozen.id) ?? ALL_MOTIONS[0]!, frozen.time)
    : animator.update(delta);

  applyPose(rig, pose, { time: frozen ? 0 : elapsed });
  const fistAmount = (() => {
    const id = frozen?.id ?? animator.currentMotion?.id;
    return id === 'hurt' ? 0.35 : id === 'down' ? 0.25 : 1;
  })();
  vrmPlayer?.retarget(rig, pose, frozen ? 0 : delta, fistAmount);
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
        vrm: vrmStatus,
        cameraPos: camera.position.toArray().map((n) => Number(n.toFixed(3))),
        cameraTarget: controls.target.toArray().map((n) => Number(n.toFixed(3))),
      };
    },
  };
  (window as unknown as { __playerPreview: typeof debug }).__playerPreview = debug;
}
