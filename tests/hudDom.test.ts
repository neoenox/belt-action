// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHud } from '../src/game/hud';
import { createInput } from '../src/game/input';
import { createGame, startGame } from '../src/game/sim';

const html = readFileSync('index.html', 'utf8');
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));

function pointer(type: 'pointerdown' | 'pointerup', target: Element): void {
  target.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
}

describe('HUD and touch input in a DOM', () => {
  beforeEach(() => {
    document.body.innerHTML = body;
    document.body.dataset.screen = 'title';
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
      cb(0);
      return 0;
    });
  });

  it('moves focus out of the overlay on start and restores it on game over', () => {
    const state = createGame(() => 0.5);
    let hud = createHud({ onPrimary: () => undefined });
    hud.sync(state);
    expect(document.activeElement?.id).toBe('overlay-button');

    startGame(state);
    hud.sync(state);
    expect(document.activeElement?.id).toBe('stage');
    expect(document.querySelector('#overlay')?.getAttribute('aria-hidden')).toBe('true');
    expect(document.body.dataset.screen).toBe('playing');

    state.phase = 'gameover';
    hud.sync(state);
    expect(document.activeElement?.id).toBe('overlay-button');
    expect(document.querySelector('#overlay')?.hasAttribute('aria-hidden')).toBe(false);
    hud.dispose();
  });

  it('touch buttons drive movement edges and queued attacks', () => {
    const input = createInput(window);
    const left = document.querySelector<HTMLElement>('[data-touch="left"]')!;
    const combo = document.querySelector<HTMLElement>('[data-touch="combo"]')!;
    const special = document.querySelector<HTMLElement>('[data-touch="special"]')!;

    pointer('pointerdown', left);
    expect(input.read().left).toBe(true);
    pointer('pointerup', left);
    expect(input.read().left).toBe(false);

    pointer('pointerdown', combo);
    expect(input.read().attack).toBe('combo');
    pointer('pointerdown', special);
    expect(input.read().attack).toBe('special');
    expect(input.read().attack).toBeNull();
    input.dispose();
    pointer('pointerdown', combo);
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
