import { describe, expect, it } from 'vitest';
import { ATTACKS, ENEMIES, WAVES, type AttackId } from '../src/game/rules';
import { createInput } from '../src/game/input';
import { createGame, drainEvents, startGame, stepGame, type GameState, type InputState } from '../src/game/sim';

const IDLE: InputState = { left: false, right: false, attack: null };
const DT = 1 / 60;

function newGame(): GameState {
  const state = createGame(() => 0.5);
  startGame(state);
  return state;
}

function advanceUntil(state: GameState, predicate: () => boolean, maxSeconds = 5): boolean {
  const steps = Math.round(maxSeconds / DT);
  for (let i = 0; i < steps; i++) {
    if (predicate()) return true;
    stepGame(state, IDLE, DT);
  }
  return predicate();
}

function attackIds(state: GameState): AttackId[] {
  return drainEvents(state).flatMap((e) => (e.type === 'player-hit' ? [e.attack] : []));
}

function triggerWave(state: GameState, waveIndex: number): void {
  state.player.x = WAVES[waveIndex]!.triggerX + 0.01;
  state.player.action = 'idle';
  state.player.actionTime = 0;
  stepGame(state, IDLE, DT);
}

function placePassive(state: GameState, x: number, hp = 100): void {
  const enemy = state.enemies[0]!;
  enemy.x = x;
  enemy.hp = hp;
  enemy.maxHp = hp;
  enemy.action = 'wait';
  enemy.actionTime = 0;
  enemy.cooldown = 50;
  enemy.facing = state.player.x >= x ? 1 : -1;
}

describe('adversarial review round 4 regressions', () => {
  it('a queued direct attack cannot survive a later combo transition', () => {
    const state = newGame();
    const press = (attack: InputState['attack']): void => {
      stepGame(state, { left: false, right: false, attack }, DT);
    };
    press('combo'); // starts punch
    expect(state.player.attack?.id).toBe('punch');
    press('upper'); // direct follow-up queued
    expect(state.player.queuedAttack).toBe('upper');
    press('combo'); // the newer combo press wins and drops the stale direct queue
    expect(state.player.queuedAttack).toBeNull();
    expect(advanceUntil(state, () => state.player.attack?.id === 'kick', 1.5)).toBe(true);
    press('combo');
    expect(advanceUntil(state, () => state.player.attack?.id === 'high', 1.5)).toBe(true);
    expect(advanceUntil(state, () => state.player.action === 'idle', 2)).toBe(true);
    expect(attackIds(state)).toEqual([]);
    expect(state.player.queuedAttack).toBeNull();
    expect(state.player.comboQueued).toBe(false);
    // No phantom uppercut may start after the combo finished.
    stepGame(state, IDLE, DT);
    expect(state.player.attack).toBeNull();
  });

  it('a queued combo drops a previously queued direct attack', () => {
    const state = newGame();
    const press = (attack: InputState['attack']): void => {
      stepGame(state, { left: false, right: false, attack }, DT);
    };
    press('upper');
    expect(state.player.attack?.id).toBe('upper');
    press('combo');
    expect(state.player.comboQueued).toBe(true);
    expect(state.player.queuedAttack).toBeNull();
    // After the uppercut finishes, the combo's first move starts (not a second uppercut).
    expect(advanceUntil(state, () => state.player.attack?.id === 'punch', 2)).toBe(true);
    expect(advanceUntil(state, () => state.player.action === 'idle', 2)).toBe(true);
    stepGame(state, IDLE, DT);
    expect(state.player.attack).toBeNull();
  });

  it('re-measures boss combo reach for the second strike after first-hit knockback', () => {
    const state = newGame();
    state.rng = () => 0.55; // boss weights: attack .25, kick .20, combo .20, headlock .25, heavy .10 -> roll .55 picks combo
    state.clearedWaves = 2;
    triggerWave(state, 2);
    state.player.x = 20;
    state.player.facing = 1;
    state.player.invuln = 0;
    state.player.hp = 100;
    const boss = state.enemies[0]!;
    boss.x = 20.9;
    boss.facing = -1;
    boss.action = 'wait';
    boss.actionTime = 0;
    boss.cooldown = 0;
    drainEvents(state);

    stepGame(state, IDLE, DT);
    expect(boss.attackId).toBe('combo');
    const move = ENEMIES.boss.attacks.find((a) => a.id === 'combo')!;
    expect(advanceUntil(state, () => state.player.hp < 100, 2)).toBe(true);
    expect(state.player.hp).toBe(100 - move.damage);
    // The first jab pushed the player; move him well outside reach before the
    // second impact. The old stale-distance check still landed a hit here.
    state.player.x = 20 + 3;
    state.player.invuln = 0;
    const remainingHp = state.player.hp;
    advanceUntil(state, () => boss.secondLanded, 2);
    expect(state.player.hp).toBe(remainingHp);
    expect(drainEvents(state).filter((e) => e.type === 'enemy-hit')).toHaveLength(1);
  });

  it('freezes enemy simulation in the step where a player hit starts hitstop', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.invuln = 5; // ignore enemy counter-hits while setting up
    placePassive(state, 4.6);
    drainEvents(state);
    const move = ENEMIES.grunt.attacks[0]!;
    const enemy = state.enemies[0]!;

    stepGame(state, { left: false, right: false, attack: 'punch' }, DT);
    for (let i = 0; i < 40 && state.hitstop === 0; i++) {
      // Set the enemy's contact frame to occur in this very step.
      enemy.action = 'attack';
      enemy.attackId = move.id;
      enemy.actionTime = move.active - DT;
      enemy.attackLanded = false;
      stepGame(state, IDLE, DT);
    }
    expect(state.hitstop).toBeGreaterThan(0);
    // The hit put the enemy into 'hurt'; without the freeze, updateEnemies would
    // have advanced hurt's actionTime by a full step in this same frame.
    expect(enemy.action).toBe('hurt');
    expect(enemy.actionTime).toBe(0);
    expect(state.player.hp).toBe(100);
  });

  it('clears pending attack and primary edges on window blur', () => {
    const listeners = new Map<string, Array<(event: unknown) => void>>();
    const target = {
      addEventListener: (type: string, fn: (event: unknown) => void): void => {
        listeners.set(type, [...(listeners.get(type) ?? []), fn]);
      },
      removeEventListener: (type: string, fn: (event: unknown) => void): void => {
        listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn));
      },
    } as unknown as Window;
    const fire = (type: string, code = ''): void => {
      for (const fn of listeners.get(type) ?? []) {
        fn({ code, repeat: false, target: null, preventDefault: () => undefined });
      }
    };
    const input = createInput(target);

    fire('keydown', 'KeyJ');
    fire('keydown', 'Enter');
    fire('blur');
    expect(input.read().attack).toBeNull();
    expect(input.consumePrimary()).toBe(false);
    // Fresh presses after the blur still work.
    fire('keydown', 'KeyL');
    fire('keydown', 'Enter');
    expect(input.read().attack).toBe('upper');
    expect(input.consumePrimary()).toBe(true);
    input.dispose();
  });

  it('special still cancels on a full gauge and punch reach is unchanged', () => {
    expect(ATTACKS.punch.reach).toBeGreaterThanOrEqual(0.98);
    const state = newGame();
    state.player.special = 100;
    stepGame(state, { left: false, right: false, attack: 'special' }, DT);
    expect(state.player.attack?.id).toBe('special');
    expect(state.player.special).toBe(0);
  });
});
