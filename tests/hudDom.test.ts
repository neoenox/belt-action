// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHud } from '../src/game/hud';
import { createInput } from '../src/game/input';
import { createGame, startGame } from '../src/game/sim';

const html = readFileSync('index.html', 'utf8');
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));

/** jsdom has no PointerEvent; emulate the fields the input layer reads. */
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, pointerId: number) {
    super(type, { bubbles: true, cancelable: true });
    this.pointerId = pointerId;
  }
}

let rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
let rafId = 0;

function flushRaf(): void {
  const pending = rafQueue;
  rafQueue = [];
  for (const entry of pending) entry.cb(0);
}

function pointer(type: string, target: Element, id = 1): void {
  target.dispatchEvent(new TestPointerEvent(type, id));
}

function touch(action: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-touch="${action}"]`);
  if (!el) throw new Error(`missing touch button ${action}`);
  Object.defineProperty(el, 'setPointerCapture', { value: vi.fn(), configurable: true });
  Object.defineProperty(el, 'releasePointerCapture', { value: vi.fn(), configurable: true });
  return el;
}

describe('HUD and touch input in a DOM', () => {
  beforeEach(() => {
    document.body.innerHTML = body;
    document.body.dataset.screen = 'title';
    rafQueue = [];
    rafId = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
      rafQueue.push({ id: ++rafId, cb });
      return rafId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
      rafQueue = rafQueue.filter((entry) => entry.id !== id);
    });
  });

  it('moves focus out of the overlay on start and restores it on game over', () => {
    const state = createGame(() => 0.5);
    const hud = createHud({ onPrimary: () => undefined });
    hud.sync(state);
    flushRaf();
    expect(document.activeElement?.id).toBe('overlay-button');
    expect(document.querySelector<HTMLElement>('.touch-controls')?.inert).toBe(true);

    startGame(state);
    hud.sync(state);
    flushRaf();
    expect(document.activeElement?.id).toBe('stage');
    expect(document.querySelector('#overlay')?.getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelector<HTMLElement>('.touch-controls')?.inert).toBe(false);

    state.phase = 'gameover';
    hud.sync(state);
    flushRaf();
    expect(document.activeElement?.id).toBe('overlay-button');
    expect(document.querySelector('#overlay')?.hasAttribute('aria-hidden')).toBe(false);
    hud.dispose();
  });

  it('does not let a stale focus callback steal focus after an immediate retry', () => {
    const state = createGame(() => 0.5);
    const hud = createHud({ onPrimary: () => undefined });
    hud.sync(state);
    startGame(state);
    state.phase = 'gameover';
    hud.sync(state); // queues a focus-to-button callback
    startGame(state);
    hud.sync(state); // playing: cancels the stale callback
    flushRaf();
    expect(document.activeElement?.id).toBe('stage');
    hud.dispose();
  });

  it('touch buttons capture pointers and survive multi-touch on the same direction', () => {
    const input = createInput(window);
    const left = touch('left');
    const combo = touch('combo');
    const special = touch('special');

    pointer('pointerdown', left, 11);
    expect(input.read().left).toBe(true);
    expect((left.setPointerCapture as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith(11);

    pointer('pointerdown', left, 12); // second finger on the same button
    pointer('pointerup', left, 11);
    expect(input.read().left).toBe(true); // finger 12 still held
    pointer('lostpointercapture', left, 12);
    expect(input.read().left).toBe(false);

    pointer('pointerdown', combo, 21);
    expect(input.read().attack).toBe('combo');
    pointer('pointerdown', special, 22);
    expect(input.read().attack).toBe('special');
    expect(input.read().attack).toBeNull();
    input.dispose();

    pointer('pointerdown', combo, 23);
    expect(input.read().attack).toBeNull(); // listeners removed with dispose
  });

  it('does not rewrite unchanged timer text every frame', async () => {
    const state = createGame(() => 0.5);
    const hud = createHud({ onPrimary: () => undefined });
    startGame(state);
    hud.sync(state);
    const timer = document.querySelector('#timer')!;
    let mutations = 0;
    const observer = new MutationObserver((records) => {
      mutations += records.length;
    });
    observer.observe(timer, { childList: true, characterData: true, subtree: true });
    for (let i = 0; i < 40; i++) {
      state.time += 1 / 60;
      hud.sync(state);
    }
    await Promise.resolve();
    expect(mutations).toBe(0);
    expect(timer.textContent).toBe('00:00');
    observer.disconnect();
    hud.dispose();
  });
});
