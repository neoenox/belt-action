import './game/game.css';
import * as THREE from 'three';
import { createHud } from './game/hud';
import { createInput } from './game/input';
import { createGame, drainEvents, startGame, stepGame, type InputState } from './game/sim';
import { canStartRun } from './game/startPolicy';
import { assetUrl } from './assetUrl';
import { shouldDisposeOnPageHide } from './preview/lifecycle';
import { createGameView, type GameView } from './game/view';

const canvas = document.querySelector<HTMLCanvasElement>('#stage');
if (!canvas) throw new Error('Game canvas (#stage) was not found');

function showFatalError(message: string): void {
  const box = document.createElement('div');
  box.className = 'fatal';
  box.setAttribute('role', 'alert');
  box.textContent = message;
  document.body.append(box);
}

let view: GameView;
try {
  view = createGameView(canvas);
} catch (error) {
  console.error(error);
  showFatalError('WebGL を初期化できませんでした。ハードウェアアクセラレーションが有効なブラウザで開いてください。');
  throw error;
}

// Local VRM model (author-owned, personal use, gitignored) is the only player model.
// The built-in procedural character was removed; a missing VRM is a fatal error.
let playerReady = false;
import('./character/vrmPlayer')
  .then((mod) => mod.loadVrmPlayer(assetUrl(import.meta.env.BASE_URL, 'models/aaa.vrm')))
  .then((player) => {
    view.setPlayerModel(player);
    playerReady = true;
  })
  .catch((error) => {
    console.error('Failed to load VRM model', error);
    showFatalError('VRMモデルの読み込みに失敗しました（public/models/aaa.vrm を確認してください）。リロードしてください。');
  });

const state = createGame();
const input = createInput(window);
const hud = createHud({ onPrimary: () => primaryAction() });

/** Start a run from the title, or retry after clear / game over. */
function primaryAction(): void {
  if (canStartRun(state.phase, playerReady)) {
    input.clear();
    startGame(state);
    view.reset();
    hud.sync(state);
    view.render();
  }
}

/** One fixed step: simulate, hand events to the view, refresh the HUD. */
function advance(dt: number, frameInput: InputState): void {
  const freezeBefore = state.hitstop;
  stepGame(state, frameInput, dt);
  const events = drainEvents(state);
  // Freeze animations, camera shake and FX during hitstop too so each blow
  // gets a real impact hold instead of only pausing the simulation.
  const frozen = Math.min(freezeBefore, dt);
  view.update(state, dt - frozen, events);
  hud.sync(state);
}

const clock = new THREE.Clock();

function frame(): void {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (input.consumePrimary()) primaryAction();
  advance(dt, input.read());
  view.render();
}

window.addEventListener('pagehide', (event) => {
  if (shouldDisposeOnPageHide(event.persisted)) view.dispose();
});

// Initial paint (title screen behind the overlay).
hud.sync(state);
view.update(state, 0, []);
view.render();
view.start(frame);

// ------------------------------------------------------------------ dev-only debug hook
if (import.meta.env.DEV) {
  const debug = {
    get state() {
      return state;
    },
    start(): void {
      primaryAction();
    },
    /** Advance deterministically without relying on requestAnimationFrame. */
    advance(seconds: number, partial: Partial<InputState> = {}): void {
      const step = 1 / 60;
      const count = Math.max(1, Math.round(Math.min(seconds, 30) / step));
      const base: InputState = { left: partial.left ?? false, right: partial.right ?? false, attack: partial.attack ?? null };
      for (let i = 0; i < count; i++) {
        advance(step, i === 0 ? base : { left: base.left, right: base.right, attack: null });
      }
      view.render();
    },
    /** Same as advance(), but without an intermediate WebGL draw (fast scripted runs). */
    advanceQuiet(seconds: number, partial: Partial<InputState> = {}): void {
      const step = 1 / 60;
      const count = Math.max(1, Math.round(Math.min(seconds, 30) / step));
      const base: InputState = { left: partial.left ?? false, right: partial.right ?? false, attack: partial.attack ?? null };
      for (let i = 0; i < count; i++) {
        advance(step, i === 0 ? base : { left: base.left, right: base.right, attack: null });
      }
    },
    flush(): void {
      view.render();
    },
    /** Effect/resource counts for pooling and leak checks. */
    stats() {
      return view.stats();
    },
    /** World-space joint positions (debug). */
    probe() {
      return view.probe();
    },
    snapshot() {
      return {
        phase: state.phase,
        time: Number(state.time.toFixed(2)),
        player: {
          x: Number(state.player.x.toFixed(2)),
          facing: state.player.facing,
          hp: state.player.hp,
          action: state.player.action,
          attack: state.player.attack?.id ?? null,
        },
        enemies: state.enemies.map((enemy) => ({
          id: enemy.id,
          kind: enemy.kind,
          x: Number(enemy.x.toFixed(2)),
          hp: enemy.hp,
          action: enemy.action,
        })),
        activeWave: state.activeWave,
        clearedWaves: state.clearedWaves,
      };
    },
  };
  (window as unknown as { __game: typeof debug }).__game = debug;
}
