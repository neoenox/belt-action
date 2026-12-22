import { STAGE, WAVES } from './rules';
import type { GamePhase, GameState } from './sim';

export interface HudOptions {
  /** Start / retry button or Enter / R key. */
  onPrimary(): void;
}

export interface Hud {
  sync(state: GameState): void;
  dispose(): void;
}

function must<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing HUD element: ${selector}`);
  return el;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function setText(el: HTMLElement, value: string): void {
  if (el.textContent !== value) el.textContent = value;
}

function setAttr(el: Element, name: string, value: string): void {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

function setWidth(el: HTMLElement, value: number): void {
  const css = `${value.toFixed(2)}%`;
  if (el.style.width !== css) el.style.width = css;
}

function formatTime(seconds: number): string {
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function totalEnemies(): number {
  return WAVES.reduce((sum, wave) => sum + wave.enemies.length, 0);
}

function remainingEnemies(state: GameState): number {
  let alive = 0;
  for (const enemy of state.enemies) if (enemy.hp > 0) alive++;
  const nextWave = state.clearedWaves + (state.activeWave >= 0 ? 1 : 0);
  let upcoming = 0;
  for (let i = nextWave; i < WAVES.length; i++) upcoming += WAVES[i]!.enemies.length;
  return alive + upcoming;
}

export function createHud(options: HudOptions): Hud {
  const overlay = must<HTMLElement>('#overlay');
  const overlayEyebrow = must<HTMLElement>('#overlay-eyebrow');
  const overlayTitle = must<HTMLElement>('#overlay-title');
  const overlayLead = must<HTMLElement>('#overlay-lead');
  const overlayKeys = must<HTMLElement>('#overlay-keys');
  const overlayStats = must<HTMLElement>('#overlay-stats');
  const statLabelA = must<HTMLElement>('#stat-label-a');
  const statValueA = must<HTMLElement>('#stat-value-a');
  const statLabelB = must<HTMLElement>('#stat-label-b');
  const statValueB = must<HTMLElement>('#stat-value-b');
  const overlayButton = must<HTMLButtonElement>('#overlay-button');
  const overlayHint = must<HTMLElement>('#overlay-hint');

  const playerFill = must<HTMLElement>('#player-hp-fill');
  const playerHpText = must<HTMLElement>('#player-hp-text');
  const playerBar = must<HTMLElement>('#player-hp-bar');
  const bossEl = must<HTMLElement>('#boss');
  const bossFill = must<HTMLElement>('#boss-hp-fill');
  const bossHpText = must<HTMLElement>('#boss-hp-text');
  const bossBar = must<HTMLElement>('#boss-hp-bar');
  const remainingEl = must<HTMLElement>('#remaining');
  const timerEl = must<HTMLElement>('#timer');
  const progressFill = must<HTMLElement>('#progress-fill');
  const progressMarker = must<HTMLElement>('#progress-marker');
  const progressTicks = must<HTMLElement>('#progress-ticks');

  const ticks = WAVES.map((wave, index) => {
    const tick = document.createElement('span');
    tick.className = 'progress__tick';
    tick.style.left = `${(wave.triggerX / STAGE.maxX) * 100}%`;
    tick.dataset.wave = String(index);
    progressTicks.append(tick);
    return tick;
  });

  const touchControls = document.querySelector<HTMLElement>('.touch-controls');
  let focusRaf = 0;
  let lastPhase: GamePhase | null = null;

  function applyPhase(state: GameState): void {
    const phase = state.phase;
    document.body.dataset.screen = phase;
    if (touchControls) touchControls.inert = phase !== 'playing';
    if (phase === 'playing') {
      if (focusRaf) {
        cancelAnimationFrame(focusRaf);
        focusRaf = 0;
      }
      overlay.dataset.screen = 'none';
      overlay.setAttribute('aria-hidden', 'true');
      // The overlay is only visually hidden: keep focus out of an aria-hidden
      // subtree by moving it to the (programmatically focusable) game canvas.
      if (overlay.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      document.querySelector<HTMLCanvasElement>('#stage')?.focus({ preventScroll: true });
      return;
    }
    overlay.removeAttribute('aria-hidden');
    overlay.dataset.screen = phase;

    if (phase === 'title') {
      overlayEyebrow.textContent = 'BELT ACTION — STAGE 1';
      overlayTitle.textContent = '夕暮れの河川敷';
      overlayLead.textContent = '学ラン不良を倒して、河川敷のタイマンを制せ。';
      overlayKeys.hidden = false;
      overlayStats.hidden = true;
      setText(overlayButton, 'はじめる');
      overlayHint.textContent = 'Enter キーでも開始できます';
    } else if (phase === 'clear') {
      overlayEyebrow.textContent = 'STAGE CLEAR';
      overlayTitle.textContent = '河川敷を制した';
      overlayLead.textContent = '番長を打ち倒し、夕暮れの河川敷に決着をつけた。';
      overlayKeys.hidden = true;
      overlayStats.hidden = false;
      statLabelA.textContent = 'クリアタイム';
      statValueA.textContent = formatTime(state.time);
      statLabelB.textContent = '残りHP';
      statValueB.textContent = `${Math.ceil(state.player.hp)} / ${state.player.maxHp}`;
      setText(overlayButton, 'もう一度あそぶ');
      overlayHint.textContent = 'Enter / R キーでもリトライできます';
    } else {
      overlayEyebrow.textContent = 'GAME OVER';
      overlayTitle.textContent = 'ここまで…';
      overlayLead.textContent = '学ラン不良たちの前に力尽きた。';
      overlayKeys.hidden = true;
      overlayStats.hidden = false;
      statLabelA.textContent = '到達タイム';
      statValueA.textContent = formatTime(state.time);
      statLabelB.textContent = '倒した不良';
      statValueB.textContent = `${totalEnemies() - remainingEnemies(state)} / ${totalEnemies()}人`;
      setText(overlayButton, 'もう一度いどむ');
      overlayHint.textContent = 'Enter / R キーでもリトライできます';
    }
    // Move focus to the primary action so Enter / Space work immediately,
    // unless a retry already returned us to gameplay in the meantime.
    focusRaf = requestAnimationFrame(() => {
      focusRaf = 0;
      if (document.body.dataset.screen !== 'playing') overlayButton.focus({ preventScroll: true });
    });
  }

  function sync(state: GameState): void {
    const player = state.player;
    const hpRatio = clamp(player.hp / player.maxHp, 0, 1);
    setWidth(playerFill, hpRatio * 100);
    const hpText = String(Math.ceil(player.hp));
    setText(playerHpText, hpText);
    setAttr(playerBar, 'aria-valuenow', hpText);
    playerBar.classList.toggle('is-low', player.hp > 0 && player.hp <= 30);

    const boss = state.enemies.find((enemy) => enemy.kind === 'boss');
    const showBoss = boss !== undefined && boss.hp > 0;
    bossEl.hidden = !showBoss;
    if (boss && showBoss) {
      const ratio = clamp(boss.hp / boss.maxHp, 0, 1);
      setWidth(bossFill, ratio * 100);
      setText(bossHpText, String(Math.ceil(boss.hp)));
      setAttr(bossBar, 'aria-valuenow', String(Math.ceil(boss.hp)));
      setAttr(bossBar, 'aria-valuemax', String(boss.maxHp));
    }

    const remaining = remainingEnemies(state);
    setText(remainingEl, remaining > 0 ? `残り ${remaining}人` : 'クリア！');
    setText(timerEl, formatTime(state.time));

    const fraction = clamp(player.x / STAGE.maxX, 0, 1);
    setWidth(progressFill, fraction * 100);
    const markerLeft = `${(fraction * 100).toFixed(2)}%`;
    if (progressMarker.style.left !== markerLeft) progressMarker.style.left = markerLeft;
    ticks.forEach((tick, index) => {
      tick.classList.toggle('is-cleared', state.clearedWaves > index);
      tick.classList.toggle('is-active', state.activeWave === index);
    });

    if (state.phase !== lastPhase) {
      lastPhase = state.phase;
      applyPhase(state);
    }
  }

  const onOverlayClick = (): void => options.onPrimary();
  if (touchControls) touchControls.inert = true;
  overlayButton.addEventListener('click', onOverlayClick);

  return {
    sync,
    dispose(): void {
      if (focusRaf) cancelAnimationFrame(focusRaf);
      overlayButton.removeEventListener('click', onOverlayClick);
      for (const tick of ticks) tick.remove();
    },
  };
}
