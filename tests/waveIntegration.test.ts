import { describe, expect, it } from 'vitest';
import { createGame, startGame, stepGame, type GameState, type InputState } from '../src/game/sim';

const DT = 1 / 60;

/** A simple player controlled only through InputState: walk toward the nearest
 * living enemy and mash the J combo. No direct HP/position mutation. */
function botInput(state: GameState): InputState {
  const player = state.player;
  const target = state.enemies
    .filter((enemy) => enemy.hp > 0 && enemy.action !== 'defeated')
    .sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))[0];
  if (!target) return { left: false, right: true, attack: null };
  const dx = target.x - player.x;
  const dir = Math.abs(dx) > 0.9 ? (dx > 0 ? 'right' : 'left') : null;
  return {
    left: dir === 'left',
    right: dir === 'right',
    attack: Math.abs(dx) <= 1.0 && player.action !== 'grabbed' ? 'combo' : null,
  };
}

describe('real-input wave progression', () => {
  it('clears wave 1 with attacks and spawns wave 2 by walking', () => {
    const state = createGame(() => 0.5);
    startGame(state);
    let sawWaveClear = false;
    for (let i = 0; i < 60 * 90 && state.activeWave < 1 && state.phase === 'playing'; i++) {
      stepGame(state, botInput(state), DT);
      if (state.clearedWaves === 1) sawWaveClear = true;
    }
    expect(sawWaveClear).toBe(true);
    expect(state.activeWave).toBe(1);
    expect(state.enemies.some((enemy) => enemy.hp > 0)).toBe(true);
    expect(state.phase).toBe('playing');
  });
});
