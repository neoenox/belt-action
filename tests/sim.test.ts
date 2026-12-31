import { describe, expect, it } from 'vitest';
import { ATTACKS, ENEMIES, SPECIAL_GAIN_HEAVY, SPECIAL_GAIN_LIGHT, SPECIAL_GAUGE_MAX, STAGE, WAVES, type AttackId } from '../src/game/rules';
import { createGame, drainEvents, startGame, stepGame, type GameState, type InputState } from '../src/game/sim';

const IDLE: InputState = { left: false, right: false, attack: null };
const RIGHT: InputState = { left: false, right: true, attack: null };
const LEFT: InputState = { left: true, right: false, attack: null };
const DT = 1 / 60;

function newGame(): GameState {
  const state = createGame(() => 0.5);
  startGame(state);
  return state;
}

function advance(state: GameState, seconds: number, input: InputState = IDLE): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) stepGame(state, input, DT);
}

function advanceUntil(state: GameState, predicate: () => boolean, maxSeconds = 5, input: InputState = IDLE): boolean {
  const steps = Math.round(maxSeconds / DT);
  for (let i = 0; i < steps; i++) {
    if (predicate()) return true;
    stepGame(state, input, DT);
  }
  return predicate();
}

function attackOnce(state: GameState, attack: InputState['attack']): void {
  stepGame(state, { left: false, right: false, attack }, DT);
}

/** Put a living, passive enemy at a specific spot so combat tests are deterministic. */
function placePassive(state: GameState, enemyIndex: number, x: number, hp = 45): void {
  const enemy = state.enemies[enemyIndex]!;
  enemy.x = x;
  enemy.hp = hp;
  enemy.maxHp = hp;
  enemy.action = 'wait';
  enemy.actionTime = 0;
  enemy.cooldown = 50;
  enemy.facing = state.player.x >= x ? 1 : -1;
}

function triggerWave(state: GameState, waveIndex: number): void {
  state.player.x = WAVES[waveIndex]!.triggerX + 0.01;
  state.player.action = 'idle';
  state.player.actionTime = 0;
  stepGame(state, IDLE, DT);
}

/** Place the boss in front of the player on wave 3 and bias the AI roll to `roll`. */
function placeBossForMove(state: GameState, roll: number): void {
  state.rng = () => roll;
  state.clearedWaves = 2;
  triggerWave(state, 2);
  state.player.x = 20;
  state.player.facing = 1;
  state.player.action = 'idle';
  state.player.actionTime = 0;
  state.player.invuln = 0;
  state.player.hp = 100;
  const boss = state.enemies[0]!;
  boss.x = 20.9;
  boss.facing = -1;
  boss.action = 'wait';
  boss.actionTime = 0;
  boss.cooldown = 0;
  drainEvents(state);
}

describe('game flow', () => {
  it('stays on the title screen until the game is started', () => {
    const state = createGame(() => 0.5);
    expect(state.phase).toBe('title');
    const startX = state.player.x;
    advance(state, 0.5, RIGHT);
    expect(state.phase).toBe('title');
    expect(state.player.x).toBe(startX);

    startGame(state);
    expect(state.phase).toBe('playing');
    expect(state.player.hp).toBe(STAGE.playerMaxHp);
    expect(state.enemies).toHaveLength(0);
    advance(state, 0.5, RIGHT);
    expect(state.player.x).toBeGreaterThan(startX);
    expect(state.player.action).toBe('walk');
  });

  it('walks along one line, turns around, and is bounded by the stage edge', () => {
    const state = newGame();
    advance(state, 0.5, RIGHT);
    expect(state.player.x).toBeCloseTo(STAGE.startX + STAGE.playerSpeed * 0.5, 2);
    expect(state.player.facing).toBe(1);
    advance(state, 1.0, LEFT);
    expect(state.player.facing).toBe(-1);
    expect(state.player.x).toBe(STAGE.minX);
    advance(state, 0.3, IDLE);
    expect(state.player.action).toBe('idle');
  });

  it('resets everything on startGame after a game over', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.hp = 0;
    state.phase = 'gameover';
    state.player.action = 'down';
    startGame(state);
    expect(state.phase).toBe('playing');
    expect(state.player.hp).toBe(STAGE.playerMaxHp);
    expect(state.player.action).toBe('idle');
    expect(state.enemies).toHaveLength(0);
    expect(state.activeWave).toBe(-1);
    expect(state.clearedWaves).toBe(0);
    expect(state.time).toBe(0);
  });
});

describe('waves', () => {
  it('spawns the first wave at its trigger point and fires wave-start', () => {
    const state = newGame();
    drainEvents(state);
    advanceUntil(state, () => state.player.x >= WAVES[0]!.triggerX, 2, RIGHT);
    stepGame(state, IDLE, DT);
    expect(state.activeWave).toBe(0);
    expect(state.enemies.map((e) => e.kind)).toEqual(['grunt', 'grunt']);
    // They spawn at 9.2 and 10.8 and may already have taken a step or two toward the player.
    expect(Math.abs(state.enemies[0]!.x - 9.2)).toBeLessThan(0.15);
    expect(Math.abs(state.enemies[1]!.x - 10.8)).toBeLessThan(0.15);
    expect(drainEvents(state).some((e) => e.type === 'wave-start' && e.wave === 0)).toBe(true);
  });

  it('locks the player inside the arena while a wave is active', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 7.6;
    state.player.action = 'idle';
    advance(state, 0.4, RIGHT);
    expect(state.player.x).toBeCloseTo(WAVES[0]!.arenaRight, 5);
    expect(state.activeWave).toBe(0);
    expect(state.player.hp).toBe(100);
    state.player.x = 0.6;
    state.player.action = 'idle';
    advance(state, 0.4, LEFT);
    expect(state.player.x).toBeCloseTo(WAVES[0]!.arenaLeft, 5);
    expect(state.activeWave).toBe(0);
  });

  it('clears waves in order and reaches STAGE CLEAR after the boss falls', () => {
    const state = newGame();
    triggerWave(state, 0);
    expect(state.enemies.filter((e) => e.wave === 0)).toHaveLength(2);
    drainEvents(state);
    for (const enemy of state.enemies) {
      enemy.hp = 0;
      enemy.action = 'defeated';
      enemy.actionTime = 0;
    }
    stepGame(state, IDLE, DT);
    expect(state.activeWave).toBe(-1);
    expect(state.clearedWaves).toBe(1);
    expect(drainEvents(state).some((e) => e.type === 'wave-clear' && e.wave === 0)).toBe(true);

    triggerWave(state, 1);
    expect(state.activeWave).toBe(1);
    expect(state.enemies.filter((e) => e.wave === 1 && e.hp > 0)).toHaveLength(3);
    for (const enemy of state.enemies) {
      if (enemy.wave === 1) {
        enemy.hp = 0;
        enemy.action = 'defeated';
        enemy.actionTime = 0;
      }
    }
    stepGame(state, IDLE, DT);
    expect(state.clearedWaves).toBe(2);
    expect(state.phase).toBe('playing');

    triggerWave(state, 2);
    expect(state.activeWave).toBe(2);
    const boss = state.enemies.find((e) => e.kind === 'boss');
    expect(boss).toBeDefined();
    expect(boss!.hp).toBe(ENEMIES.boss.hp);
    drainEvents(state);
    boss!.hp = 0;
    boss!.action = 'defeated';
    boss!.actionTime = 0;
    stepGame(state, IDLE, DT);
    expect(state.phase).toBe('clear');
    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'clear')).toBe(true);
    expect(events.filter((e) => e.type === 'wave-clear')).toHaveLength(1);

    const clearedAt = state.time;
    advance(state, 0.5, RIGHT);
    expect(state.time).toBe(clearedAt);
    expect(state.player.action).not.toBe('walk');
  });
});

describe('player attacks', () => {
  it('punch hits an enemy in front once per swing', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    placePassive(state, 0, 4.62);
    placePassive(state, 1, 3.3); // behind the player
    drainEvents(state);

    attackOnce(state, 'punch');
    expect(state.player.action).toBe('attack');
    expect(state.player.attack?.id).toBe('punch');
    advance(state, 0.05);
    expect(state.enemies[0]!.hp).toBe(45); // still winding up
    advance(state, 0.1);
    expect(state.enemies[0]!.hp).toBe(45 - ATTACKS.punch.damage);
    expect(state.hitstop).toBeGreaterThan(0);
    advance(state, 0.4);
    expect(state.enemies[0]!.hp).toBe(45 - ATTACKS.punch.damage); // never hits twice
    expect(state.enemies[1]!.hp).toBe(45);
    expect(state.player.action).toBe('idle');
    const hits = drainEvents(state).filter((e) => e.type === 'player-hit');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ type: 'player-hit', attack: 'punch', damage: ATTACKS.punch.damage, killed: false });
  });

  it('respects reach: a punch misses at 1.02m where a front kick connects', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    placePassive(state, 0, 5.02);
    placePassive(state, 1, 3.3);

    attackOnce(state, 'punch');
    // Pin the enemy: otherwise it closes the gap while the punch winds up.
    for (let i = 0; i < 27; i++) {
      state.enemies[0]!.x = 5.02;
      stepGame(state, IDLE, DT);
    }
    expect(state.enemies[0]!.hp).toBe(45);
    expect(state.player.action).toBe('idle');

    attackOnce(state, 'kick');
    advance(state, 0.4);
    expect(state.enemies[0]!.hp).toBe(45 - ATTACKS.kick.damage);
    advance(state, 0.4);
    expect(state.player.action).toBe('idle');
  });

  it('only hits in the direction the player is facing', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = -1;
    state.player.action = 'idle';
    placePassive(state, 0, 3.3); // in front of the left-facing player
    placePassive(state, 1, 4.7); // behind

    attackOnce(state, 'punch');
    advance(state, 0.4);
    expect(state.enemies[0]!.hp).toBe(45 - ATTACKS.punch.damage);
    expect(state.enemies[1]!.hp).toBe(45);
  });

  it('roundhouse knocks enemies down; downed enemies cannot be hit until they get up', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    placePassive(state, 0, 5.0);
    placePassive(state, 1, 2.2);

    attackOnce(state, 'high');
    advanceUntil(state, () => state.player.action === 'idle', 2);
    expect(state.enemies[0]!.hp).toBe(45 - ATTACKS.high.damage);
    expect(state.enemies[0]!.action).toBe('down');

    const hpWhileDown = state.enemies[0]!.hp;
    attackOnce(state, 'high');
    advance(state, 0.36);
    expect(state.enemies[0]!.action).toBe('down');
    expect(state.enemies[0]!.hp).toBe(hpWhileDown);

    const gotUp = advanceUntil(state, () => state.enemies[0]!.action !== 'down', 2.5);
    expect(gotUp).toBe(true);
  });

  it('defeated enemies collapse and are removed after their defeat timer', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    placePassive(state, 0, 4.6, 10);
    placePassive(state, 1, 2.2);
    drainEvents(state);

    attackOnce(state, 'punch');
    advance(state, 0.25);
    expect(state.enemies[0]!.hp).toBe(0);
    expect(state.enemies[0]!.action).toBe('defeated');
    expect(drainEvents(state).some((e) => e.type === 'player-hit' && e.killed)).toBe(true);

    advance(state, ENEMIES.grunt.defeatTime + 0.3);
    expect(state.enemies.find((e) => e.id === 1)).toBeUndefined();
    expect(state.activeWave).toBe(0); // the second enemy is still standing
  });

  it('low kick out-reaches the punch and staggers the enemy for longer', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    // 1.09m away: past the punch reach (0.98) but inside low-kick reach (1.14).
    const pinX = 4 + 1.09;
    placePassive(state, 0, pinX);
    placePassive(state, 1, 2.2);
    drainEvents(state);

    attackOnce(state, 'low');
    expect(state.player.attack?.id).toBe('low');
    for (let i = 0; i < 40 && state.enemies[0]!.hp === 45; i++) {
      state.enemies[0]!.x = pinX; // pin so it cannot close the gap while winding up
      stepGame(state, IDLE, DT);
    }
    expect(state.enemies[0]!.hp).toBe(45 - ATTACKS.low.damage);
    expect(state.enemies[0]!.action).toBe('hurt');
    expect(state.enemies[0]!.stun).toBe(ATTACKS.low.stagger);

    const tHit = state.time;
    advanceUntil(state, () => state.enemies[0]!.action !== 'hurt', 2);
    const flinch = state.time - tHit;
    expect(flinch).toBeGreaterThanOrEqual(ENEMIES.grunt.hurtTime + ATTACKS.low.stagger - 0.06);
    expect(flinch).toBeGreaterThan(ENEMIES.grunt.hurtTime + 0.12);
    expect(state.enemies[0]!.stun).toBe(0);
  });

  it('uppercut is a close-range launcher that knocks the enemy down', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    placePassive(state, 0, 4.7);
    placePassive(state, 1, 2.2);
    drainEvents(state);

    attackOnce(state, 'upper');
    advanceUntil(state, () => state.enemies[0]!.hp < 45, 1);
    expect(state.enemies[0]!.hp).toBe(45 - ATTACKS.upper.damage);
    expect(state.enemies[0]!.action).toBe('down');
    expect(state.hitstop).toBeGreaterThan(0);
    const hits = drainEvents(state).filter((e) => e.type === 'player-hit');
    expect(hits[0]).toMatchObject({ attack: 'upper', damage: ATTACKS.upper.damage, heavy: true });

    // Out of uppercut range (0.84m) it whiffs: 1.0m is only in low-kick reach.
    advanceUntil(state, () => state.player.action === 'idle', 2);
    placePassive(state, 1, 5.0);
    attackOnce(state, 'upper');
    for (let i = 0; i < 30; i++) {
      state.enemies[1]!.x = 5.0;
      stepGame(state, IDLE, DT);
    }
    expect(state.enemies[1]!.hp).toBe(45);
    expect(state.player.attack).toBeNull();
  });

  it('dash punch slides forward across its active window and connects from outside standing reach', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    const startX = state.player.x;
    // 1.35m away: outside every standing reach, inside dash reach (1.0 + 0.55 slide).
    const pinX = startX + 1.35;
    placePassive(state, 0, pinX);
    placePassive(state, 1, 2.2);
    drainEvents(state);

    attackOnce(state, 'rush');
    expect(state.player.attack?.id).toBe('rush');
    for (let i = 0; i < 60 && state.enemies[0]!.hp === 45; i++) {
      state.enemies[0]!.x = pinX;
      stepGame(state, IDLE, DT);
    }
    expect(state.enemies[0]!.hp).toBe(45 - ATTACKS.rush.damage);
    advanceUntil(state, () => state.player.action === 'idle', 2);
    expect(state.player.x).toBeCloseTo(startX + ATTACKS.rush.advance, 2);
    expect(state.enemies[0]!.action).toBe('hurt');
  });

  it('charges the special gauge with hits and gates the special on a full gauge', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    placePassive(state, 0, 4.6, 120);
    placePassive(state, 1, 12);
    drainEvents(state);

    // O with an empty gauge does nothing.
    attackOnce(state, 'special');
    expect(state.player.attack).toBeNull();
    expect(state.player.action).toBe('idle');

    const enemy = state.enemies[0]!;
    const pin = (): void => {
      enemy.x = 4.6;
      enemy.action = 'wait';
      enemy.actionTime = 0;
      enemy.cooldown = 50;
    };
    const strike = (id: AttackId): void => {
      pin();
      attackOnce(state, id);
      advanceUntil(state, () => state.player.action === 'idle', 2);
    };
    strike('punch');
    expect(state.player.special).toBe(SPECIAL_GAIN_LIGHT);
    strike('kick');
    expect(state.player.special).toBe(SPECIAL_GAIN_LIGHT * 2);
    strike('high');
    expect(state.player.special).toBe(SPECIAL_GAIN_LIGHT * 2 + SPECIAL_GAIN_HEAVY);
    expect(enemy.hp).toBe(120 - ATTACKS.punch.damage - ATTACKS.kick.damage - ATTACKS.high.damage);
    // Gauge caps at max.
    state.player.special = 96;
    strike('punch');
    expect(state.player.special).toBe(SPECIAL_GAUGE_MAX);
  });

  it('special consumes the full gauge, grants super armour, and knocks down for heavy damage', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.invuln = 0;
    state.player.hp = 100;
    state.player.special = SPECIAL_GAUGE_MAX;
    placePassive(state, 0, 4.7, 120);
    placePassive(state, 1, 12);
    const enemy = state.enemies[0]!;
    drainEvents(state);

    attackOnce(state, 'special');
    expect(state.player.action).toBe('attack');
    expect(state.player.attack?.id).toBe('special');
    expect(state.player.special).toBe(0);
    expect(state.player.invuln).toBeGreaterThanOrEqual(ATTACKS.special.duration - 0.05);

    const hpBefore = enemy.hp;
    const hit = advanceUntil(state, () => enemy.hp < hpBefore, 2);
    expect(hit).toBe(true);
    expect(enemy.hp).toBe(hpBefore - ATTACKS.special.damage);
    expect(enemy.action).toBe('down');
    expect(state.hitstop).toBeGreaterThan(0.15);
    expect(state.player.special).toBe(0); // the special itself does not charge the gauge
    const hits = drainEvents(state).filter((e) => e.type === 'player-hit');
    expect(hits[0]).toMatchObject({ attack: 'special', damage: ATTACKS.special.damage, heavy: true });
  });

  it('special super armour ignores enemy attacks landing during its windup', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.invuln = 0;
    state.player.hp = 100;
    state.player.special = SPECIAL_GAUGE_MAX;
    placePassive(state, 1, 12);
    const enemy = state.enemies[0]!;
    enemy.x = 4.9;
    enemy.facing = -1;
    enemy.action = 'attack';
    enemy.attackId = 'attack';
    enemy.actionTime = 0.33;
    enemy.attackLanded = false;
    enemy.cooldown = 50;
    drainEvents(state);

    attackOnce(state, 'special');
    expect(state.player.attack?.id).toBe('special');
    advance(state, 0.1); // the enemy's punch lands inside the special windup
    expect(state.player.hp).toBe(100);
    expect(state.player.action).toBe('attack');
    expect(state.player.attack?.id).toBe('special');
  });

  it('finishing blows add extra hitstop and stronger shake', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    placePassive(state, 0, 4.6, 10);
    placePassive(state, 1, 12);
    drainEvents(state);
    attackOnce(state, 'punch');
    const killed = advanceUntil(state, () => state.enemies[0]!.hp <= 0, 1);
    expect(killed).toBe(true);
    expect(state.enemies[0]!.action).toBe('defeated');
    expect(state.hitstop).toBeGreaterThanOrEqual(ATTACKS.punch.hitstop + 0.085);
    expect(state.shake).toBeGreaterThanOrEqual(0.54);

    advance(state, 0.7);
    expect(state.shake).toBe(0);
  });

  it('decays camera shake back to zero even after clear or gameover', () => {
    for (const phase of ['clear', 'gameover'] as const) {
      const state = newGame();
      state.phase = phase;
      state.shake = 0.55;
      advance(state, 0.6);
      expect(state.shake).toBe(0);
    }
  });

  it('queues a direct attack pressed during a swing and fires it when the swing ends', () => {
    const state = newGame();
    attackOnce(state, 'punch');
    expect(state.player.attack?.id).toBe('punch');
    advance(state, 0.05);
    attackOnce(state, 'upper'); // queued mid-swing
    expect(state.player.attack?.id).toBe('punch');
    const fired = advanceUntil(state, () => state.player.attack?.id === 'upper', 1.5);
    expect(fired).toBe(true);
    expect(state.player.action).toBe('attack');
    advanceUntil(state, () => state.player.action === 'idle', 2);
    expect(state.player.attack).toBeNull();
  });

  it('J combo chains punch -> kick -> high when mashed', () => {
    const state = newGame();
    const press = (attack: InputState['attack']): void => {
      stepGame(state, { left: false, right: false, attack }, DT);
    };
    press('combo');
    expect(state.player.attack?.id).toBe('punch');
    advance(state, 0.05);
    press('combo');
    expect(advanceUntil(state, () => state.player.attack?.id === 'kick', 1.5)).toBe(true);
    advance(state, 0.05);
    press('combo');
    expect(advanceUntil(state, () => state.player.attack?.id === 'high', 1.5)).toBe(true);
    expect(advanceUntil(state, () => state.player.action === 'idle', 2)).toBe(true);
  });

  it('K combo chains low -> knee -> axe and all three hits land (axe knocks down)', () => {
    // Order of the chain without targets.
    const order = newGame();
    const press = (attack: InputState['attack']): void => {
      stepGame(order, { left: false, right: false, attack }, DT);
    };
    press('combo-low');
    expect(order.player.attack?.id).toBe('low');
    advance(order, 0.05);
    press('combo-low');
    expect(advanceUntil(order, () => order.player.attack?.id === 'knee', 1.5)).toBe(true);
    advance(order, 0.03);
    press('combo-low');
    expect(advanceUntil(order, () => order.player.attack?.id === 'axe', 1.5)).toBe(true);
    expect(advanceUntil(order, () => order.player.action === 'idle', 2)).toBe(true);

    // Full connect against a durable grunt.
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    placePassive(state, 0, 4.5, 80);
    placePassive(state, 1, 12);
    drainEvents(state);
    for (let i = 0; i < 300 && state.enemies[0]!.action !== 'down'; i++) {
      if (state.enemies[0]!.hp === 80) state.enemies[0]!.x = 4.5;
      stepGame(state, { left: false, right: false, attack: 'combo-low' }, DT);
    }
    const enemy = state.enemies[0]!;
    expect(enemy.action).toBe('down');
    const expected = ATTACKS.low.damage + ATTACKS.knee.damage + ATTACKS.axe.damage;
    expect(enemy.hp).toBe(80 - expected);
    const hits = drainEvents(state).filter((e) => e.type === 'player-hit');
    expect(hits.map((e) => (e.type === 'player-hit' ? e.attack : ''))).toEqual(['low', 'knee', 'axe']);
    expect(hits.map((e) => (e.type === 'player-hit' ? e.damage : 0))).toEqual([
      ATTACKS.low.damage,
      ATTACKS.knee.damage,
      ATTACKS.axe.damage,
    ]);
  });

  it('elbow strikes in close, staggers and steps forward', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    const pinX = 4.72;
    placePassive(state, 0, pinX);
    placePassive(state, 1, 12);
    drainEvents(state);
    attackOnce(state, 'elbow');
    expect(state.player.attack?.id).toBe('elbow');
    for (let i = 0; i < 40 && state.enemies[0]!.hp === 45; i++) {
      state.enemies[0]!.x = pinX;
      stepGame(state, IDLE, DT);
    }
    expect(state.enemies[0]!.hp).toBe(45 - ATTACKS.elbow.damage);
    expect(state.enemies[0]!.action).toBe('hurt');
    expect(state.enemies[0]!.stun).toBe(ATTACKS.elbow.stagger);
    advanceUntil(state, () => state.player.action === 'idle', 2);
    expect(state.player.x).toBeCloseTo(4 + ATTACKS.elbow.advance, 2);
  });

  it('knee strike closes a small gap and axe kick knocks down from range', () => {
    // Knee: 0.85m away, advance 0.12m brings it into its 0.80m reach.
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    const pinX = 4.85;
    placePassive(state, 0, pinX, 80);
    placePassive(state, 1, 12);
    drainEvents(state);
    attackOnce(state, 'knee');
    for (let i = 0; i < 40 && state.enemies[0]!.hp === 80; i++) {
      state.enemies[0]!.x = pinX;
      stepGame(state, IDLE, DT);
    }
    expect(state.enemies[0]!.hp).toBe(80 - ATTACKS.knee.damage);
    expect(state.enemies[0]!.action).toBe('hurt');

    // Axe: 0.95m away, fast knockdown finisher.
    advanceUntil(state, () => state.player.action === 'idle', 2);
    state.player.x = 4;
    state.player.attack = null;
    state.player.action = 'idle';
    placePassive(state, 0, 4.95, 80);
    state.player.action = 'idle';
    attackOnce(state, 'axe');
    for (let i = 0; i < 50 && state.enemies[0]!.hp === 80; i++) {
      state.enemies[0]!.x = 4.95;
      stepGame(state, IDLE, DT);
    }
    expect(state.enemies[0]!.hp).toBe(80 - ATTACKS.axe.damage);
    expect(state.enemies[0]!.action).toBe('down');
    expect(state.hitstop).toBeGreaterThan(0);
  });
});

describe('enemy AI and damage to the player', () => {
  it('walks into range, waits behind allies, and attacks when in range', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.rng = () => 0;
    state.player.x = 5;
    state.player.facing = 1;
    const [front, back] = state.enemies;
    const startBackX = back!.x;
    const hpBefore = state.player.hp;

    const landed = advanceUntil(state, () => state.player.hp < hpBefore, 8);
    expect(landed).toBe(true);
    expect(state.player.hp).toBe(hpBefore - ENEMIES.grunt.damage);
    expect(state.player.action).toBe('hurt');
    expect(state.player.invuln).toBeGreaterThan(0);
    // The front enemy stopped at attack range, then knocked the player back.
    expect(front!.x).toBeCloseTo(5 + ENEMIES.grunt.attackRange, 1);
    expect(state.player.x).toBeCloseTo(5 - STAGE.playerKnockback, 5);
    expect(back!.x).toBeGreaterThan(front!.x + 0.7); // never overtakes the front enemy
    expect(back!.x).toBeLessThan(startBackX);
    expect(drainEvents(state).some((e) => e.type === 'enemy-attack')).toBe(true);
  });

  it('grants brief invulnerability after a hit so simultaneous strikes only count once', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 5;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.invuln = 0;
    const def = ENEMIES.grunt;
    for (const enemy of state.enemies) {
      enemy.x = 5.9;
      enemy.facing = -1;
      enemy.action = 'attack';
      enemy.actionTime = def.attackActive - 0.01;
      enemy.attackLanded = false;
      enemy.cooldown = 50;
    }
    drainEvents(state);

    stepGame(state, IDLE, DT);
    expect(state.player.hp).toBe(100 - def.damage);
    expect(state.player.action).toBe('hurt');
    expect(state.player.invuln).toBeGreaterThan(0.7);
    const hurtEvents = drainEvents(state).filter((e) => e.type === 'enemy-hit');
    expect(hurtEvents).toHaveLength(1);

    stepGame(state, IDLE, DT);
    expect(state.player.hp).toBe(100 - def.damage);
  });

  it('interrupts an enemy windup when the player lands a hit', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 4;
    state.player.facing = 1;
    state.player.action = 'idle';
    placePassive(state, 0, 4.62);
    state.enemies[0]!.action = 'attack';
    state.enemies[0]!.actionTime = 0.05;
    state.enemies[0]!.attackLanded = false;
    placePassive(state, 1, 2.0);

    attackOnce(state, 'punch');
    advance(state, 0.2);
    expect(state.enemies[0]!.action).toBe('hurt');
    expect(state.player.hp).toBe(100);
  });

  it('ends the game when the player runs out of HP and freezes the simulation', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.player.x = 5;
    state.player.hp = 5;
    state.player.invuln = 0;
    state.player.action = 'idle';
    const enemy = state.enemies[0]!;
    enemy.x = 5.9;
    enemy.facing = -1;
    enemy.action = 'attack';
    enemy.actionTime = ENEMIES.grunt.attackActive - 0.01;
    enemy.attackLanded = false;
    placePassive(state, 1, 9.0);
    drainEvents(state);

    stepGame(state, IDLE, DT);
    expect(state.player.hp).toBe(0);
    expect(state.player.action).toBe('down');
    expect(state.phase).toBe('gameover');
    const types = drainEvents(state).map((e) => e.type);
    expect(types).toContain('player-down');
    expect(types).toContain('gameover');

    const frozenTime = state.time;
    advance(state, 1.0, IDLE);
    expect(state.time).toBe(frozenTime);
    expect(state.player.hp).toBe(0);
  });

  it('grunt arm hold pins the player and a failed escape eats a knee strike', () => {
    const state = newGame();
    state.rng = () => 0.85; // grunt weights: punch .35, kick .30, armhold .25 -> armhold
    triggerWave(state, 0);
    state.player.x = 5;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.actionTime = 0;
    state.player.invuln = 0;
    state.player.hp = 100;
    placePassive(state, 1, 12);
    const grunt = state.enemies[0]!;
    grunt.x = 5.9;
    grunt.facing = -1;
    grunt.action = 'wait';
    grunt.actionTime = 0;
    grunt.cooldown = 0;
    drainEvents(state);

    stepGame(state, IDLE, DT);
    expect(grunt.attackId).toBe('armhold');
    const move = ENEMIES.grunt.attacks.find((a) => a.id === 'armhold')!;
    const hold = move.hold!;
    const finish = ENEMIES.grunt.attacks.find((a) => a.id === hold.finish)!;
    expect(advanceUntil(state, () => state.player.action === 'held', 1.5)).toBe(true);
    expect(grunt.action).toBe('hold');
    expect(grunt.holdAnchor).toEqual(hold.anchor);
    expect(state.player.heldBy).toBe(grunt.id);
    expect(state.player.x).toBeCloseTo(grunt.x + grunt.facing * hold.anchor.forward, 5);
    // No squeeze damage while held: only the failed-escape knee hurts.
    advance(state, hold.duration * 0.6, LEFT);
    expect(state.player.hp).toBe(100);
    expect(state.player.action).toBe('held');

    // Timer expires -> four-knee rush starts.
    expect(advanceUntil(state, () => grunt.action === 'attack' && grunt.attackId === hold.finish, 2)).toBe(true);
    expect(drainEvents(state).some((e) => e.type === 'enemy-attack' && e.attack === move.hold!.finish)).toBe(true);
    const hits = finish.hits!;
    expect(hits).toHaveLength(4);
    const total = hits.reduce((sum, hit) => sum + hit.damage, 0);
    const pinnedX = grunt.x + grunt.facing * hold.anchor.forward;

    // 1st knee: damage lands, player stays pinned and recoils in place.
    expect(advanceUntil(state, () => state.player.hp === 100 - hits[0]!.damage, 2)).toBe(true);
    expect(state.player.action).toBe('gut');
    expect(state.player.heldBy).toBe(grunt.id);
    expect(state.player.x).toBeCloseTo(pinnedX, 5);
    expect(grunt.holdAnchor).not.toBeNull();
    const firstSerial = state.player.hitSerial;

    // 2nd knee restarts the recoil (new hit serial) while still pinned.
    expect(advanceUntil(state, () => state.player.hp === 100 - hits[0]!.damage - hits[1]!.damage, 2)).toBe(true);
    expect(state.player.action).toBe('gut');
    expect(state.player.heldBy).toBe(grunt.id);
    expect(state.player.hitSerial).toBe(firstSerial + 1);
    expect(state.player.x).toBeCloseTo(pinnedX, 5);

    // 3rd and 4th knees: the last one drops her with the gut-down reaction.
    expect(advanceUntil(state, () => state.player.action === 'down', 3)).toBe(true);
    expect(state.player.hp).toBe(100 - total);
    expect(state.player.heldBy).toBeNull();
    expect(state.player.downKind).toBe('gut');
    const hitDamages = drainEvents(state)
      .filter((e) => e.type === 'enemy-hit')
      .map((e) => (e.type === 'enemy-hit' ? e.damage : 0));
    expect(hitDamages).toEqual(hits.map((hit) => hit.damage));

    // The gut reaction holds the contact position while folding, then slides back.
    const contactX = state.player.x;
    expect(contactX).toBeCloseTo(pinnedX, 5);
    // Final knee's 0.24s hitstop freezes the simulation first, then the flight slides.
    advance(state, 1.0, IDLE);
    expect(state.player.x).toBeCloseTo(contactX + grunt.facing * finish.knockback, 5);
    expect(state.player.downKind).toBe('gut');
    expect(grunt.holdAnchor).toBeNull();
    expect(finish.weight).toBe(0);
  });

  it('mashing frees the player from the grunt arm hold before the knee strike', () => {
    const state = newGame();
    state.rng = () => 0.85;
    triggerWave(state, 0);
    state.player.x = 5;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.actionTime = 0;
    state.player.invuln = 0;
    state.player.hp = 100;
    placePassive(state, 1, 12);
    const grunt = state.enemies[0]!;
    grunt.x = 5.9;
    grunt.facing = -1;
    grunt.action = 'wait';
    grunt.actionTime = 0;
    grunt.cooldown = 0;
    drainEvents(state);
    stepGame(state, IDLE, DT);
    expect(advanceUntil(state, () => state.player.action === 'held', 1.5)).toBe(true);
    const hold = ENEMIES.grunt.attacks.find((a) => a.id === 'armhold')!.hold!;
    const mash: InputState = { left: false, right: false, attack: 'punch' };
    for (let i = 0; i < 40 && String(state.player.action) === 'held'; i++) stepGame(state, mash, DT);
    expect(state.player.action).toBe('idle');
    expect(state.player.heldBy).toBeNull();
    expect(grunt.action).toBe('hurt');
    expect(grunt.stun).toBe(hold.escapeStun);
    expect(grunt.attackId).toBeNull();
    expect(drainEvents(state).some((e) => e.type === 'hold-escape')).toBe(true);
    advance(state, 1.2, IDLE);
    expect(state.player.hp).toBe(100); // staggered grunt never landed the knee
  });

  it('mashing can still break free between the knees of the arm hold finish', () => {
    const state = newGame();
    state.rng = () => 0.85;
    triggerWave(state, 0);
    state.player.x = 5;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.actionTime = 0;
    state.player.invuln = 0;
    state.player.hp = 100;
    placePassive(state, 1, 12);
    const grunt = state.enemies[0]!;
    grunt.x = 5.9;
    grunt.facing = -1;
    grunt.action = 'wait';
    grunt.actionTime = 0;
    grunt.cooldown = 0;
    drainEvents(state);
    stepGame(state, IDLE, DT);
    const hold = ENEMIES.grunt.attacks.find((a) => a.id === 'armhold')!.hold!;
    const finish = ENEMIES.grunt.attacks.find((a) => a.id === hold.finish)!;
    expect(advanceUntil(state, () => state.player.action === 'held', 1.5)).toBe(true);
    // Sit through the hold loop without mashing; the knee rush starts.
    expect(advanceUntil(state, () => grunt.action === 'attack' && grunt.attackId === hold.finish, 2)).toBe(true);
    expect(advanceUntil(state, () => state.player.action === 'gut', 2)).toBe(true);
    const hpAfterFirstKnee = 100 - finish.hits![0]!.damage;
    expect(state.player.hp).toBe(hpAfterFirstKnee);
    expect(state.player.heldBy).toBe(grunt.id);
    drainEvents(state);

    // Mashing between knees tears the wrist free before the second knee lands.
    const mash: InputState = { left: false, right: false, attack: 'punch' };
    for (let i = 0; i < 120 && state.player.heldBy != null; i++) stepGame(state, mash, DT);
    expect(state.player.heldBy).toBeNull();
    expect(state.player.action).toBe('idle');
    expect(state.player.escape).toBe(0);
    expect(grunt.action).toBe('hurt');
    expect(grunt.attackId).toBeNull();
    expect(grunt.holdAnchor).toBeNull();
    expect(grunt.stun).toBe(hold.escapeStun);
    expect(drainEvents(state).some((e) => e.type === 'hold-escape')).toBe(true);

    // The interrupted knee rush never lands another hit.
    advance(state, 0.6, IDLE);
    expect(state.player.hp).toBe(hpAfterFirstKnee);
    expect(state.player.action).toBe('idle');
    expect(drainEvents(state).some((e) => e.type === 'enemy-hit')).toBe(false);
  });

  it('picks a grunt kick by weight and applies its damage, reach and knockback', () => {
    const state = newGame();
    state.rng = () => 0.6; // roll picks the kick (weights: punch 0.35, kick 0.30)
    triggerWave(state, 0);
    state.player.x = 5;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.invuln = 0;
    state.player.hp = 100;
    placePassive(state, 1, 12);
    const enemy = state.enemies[0]!;
    enemy.x = 5.9;
    enemy.facing = -1;
    enemy.action = 'wait';
    enemy.actionTime = 0;
    enemy.cooldown = 0;
    drainEvents(state);

    stepGame(state, IDLE, DT);
    expect(enemy.action).toBe('attack');
    expect(enemy.attackId).toBe('kick');
    expect(drainEvents(state).find((e) => e.type === 'enemy-attack')).toMatchObject({
      type: 'enemy-attack',
      enemyId: enemy.id,
      attack: 'kick',
    });

    const kick = ENEMIES.grunt.attacks.find((a) => a.id === 'kick')!;
    const landed = advanceUntil(state, () => state.player.hp < 100, 2);
    expect(landed).toBe(true);
    expect(state.player.hp).toBe(100 - kick.damage);
    expect(state.player.x).toBeCloseTo(5 - kick.knockback, 5);
    expect(state.player.action).toBe('hurt');
  });

  it('enemy kick outranges the default punch at 1.08m', () => {
    for (const [attackId, shouldHit] of [['attack', false], ['kick', true]] as const) {
      const state = newGame();
      triggerWave(state, 0);
      state.player.x = 5;
      state.player.facing = 1;
      state.player.action = 'idle';
      state.player.invuln = 0;
      state.player.hp = 100;
      placePassive(state, 1, 12);
      const def = ENEMIES.grunt;
      const move = def.attacks.find((a) => a.id === attackId)!;
      const enemy = state.enemies[0]!;
      enemy.x = 5 + 1.08; // beyond punch reach (1.0), inside kick reach (1.15)
      enemy.facing = -1;
      enemy.action = 'attack';
      enemy.attackId = attackId;
      enemy.actionTime = move.active - 0.01;
      enemy.attackLanded = false;
      enemy.cooldown = 50;
      stepGame(state, IDLE, DT);
      expect(state.player.hp).toBe(shouldHit ? 100 - move.damage : 100);
    }
  });

  it('boss selects the heavy sweep by weight with heavy damage and knockback', () => {
    const state = newGame();
    state.rng = () => 0.99; // selects the last move: heavy (weights 0.45 / 0.30 / 0.25)
    state.clearedWaves = 2; // jump straight to the boss wave
    triggerWave(state, 2);
    state.player.x = 20;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.invuln = 0;
    state.player.hp = 100;
    const boss = state.enemies[0]!;
    expect(boss.kind).toBe('boss');
    boss.x = 20.9;
    boss.facing = -1;
    boss.action = 'wait';
    boss.actionTime = 0;
    boss.cooldown = 0;
    drainEvents(state);

    stepGame(state, IDLE, DT);
    expect(boss.action).toBe('attack');
    expect(boss.attackId).toBe('heavy');
    expect(drainEvents(state).find((e) => e.type === 'enemy-attack')).toMatchObject({ attack: 'heavy' });

    const heavy = ENEMIES.boss.attacks.find((a) => a.id === 'heavy')!;
    const landed = advanceUntil(state, () => state.player.hp < 100, 2);
    expect(landed).toBe(true);
    expect(state.player.hp).toBe(100 - heavy.damage);
    expect(state.player.x).toBeCloseTo(20 - heavy.knockback, 5);
  });


  it('boss rush combo lands both hits when the first jab connects', () => {
    const state = newGame();
    state.rng = () => 0.55; // boss weights: attack .25, kick .20, combo .20, headlock .25, heavy .10 -> roll .55 picks combo
    state.clearedWaves = 2;
    triggerWave(state, 2);
    state.player.x = 20;
    state.player.facing = 1;
    state.player.action = 'idle';
    state.player.invuln = 0;
    state.player.hp = 100;
    const boss = state.enemies[0]!;
    expect(boss.kind).toBe('boss');
    boss.x = 20.9;
    boss.facing = -1;
    boss.action = 'wait';
    boss.actionTime = 0;
    boss.cooldown = 0;
    drainEvents(state);

    stepGame(state, IDLE, DT);
    expect(boss.attackId).toBe('combo');
    expect(drainEvents(state).find((e) => e.type === 'enemy-attack')).toMatchObject({ attack: 'combo' });

    const move = ENEMIES.boss.attacks.find((a) => a.id === 'combo')!;
    expect(move.second).toBeDefined();
    const first = advanceUntil(state, () => state.player.hp < 100, 2);
    expect(first).toBe(true);
    expect(state.player.hp).toBe(100 - move.damage);

    const second = advanceUntil(state, () => state.player.hp < 100 - move.damage, 2);
    expect(second).toBe(true);
    expect(state.player.hp).toBe(100 - move.damage - move.second!.damage);
    expect(state.player.x).toBeCloseTo(20 - move.knockback - move.second!.knockback, 5);
    const hits = drainEvents(state).filter((e) => e.type === 'enemy-hit');
    expect(hits.map((e) => (e.type === 'enemy-hit' ? e.damage : 0))).toEqual([move.damage, move.second!.damage]);
  });

  it('boss rush combo follow-up does not land when the first jab misses', () => {
    const state = newGame();
    state.rng = () => 0.55; // combo sits in the 0.45-0.65 band (see weights above)
    state.clearedWaves = 2;
    triggerWave(state, 2);
    state.player.x = 20;
    state.player.facing = 1;
    state.player.action = 'idle';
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
    state.player.x = 22.3; // step out during the windup: first jab whiffs
    advance(state, 1.2, IDLE);
    expect(state.player.hp).toBe(100);
    expect(drainEvents(state).some((e) => e.type === 'enemy-hit')).toBe(false);
  });

  it('simulates the remainder of a step that crosses the end of hitstop', () => {
    const state = newGame();
    triggerWave(state, 0);
    state.hitstop = 0.02;
    const before = state.time;
    stepGame(state, IDLE, 0.05);
    expect(state.hitstop).toBe(0);
    expect(state.time - before).toBeCloseTo(0.03, 6);
  });

  it('boss headlock grab pins the player at the hold anchor and ticks squeeze damage', () => {
    const state = newGame();
    placeBossForMove(state, 0.7); // boss weights: attack .25, kick .20, combo .20, headlock .25, heavy .10 -> headlock
    const boss = state.enemies[0]!;
    stepGame(state, IDLE, DT);
    expect(boss.action).toBe('attack');
    expect(boss.attackId).toBe('headlock');
    expect(drainEvents(state).find((e) => e.type === 'enemy-attack')).toMatchObject({ attack: 'headlock' });

    expect(advanceUntil(state, () => state.player.action === 'held', 1.5)).toBe(true);
    const hold = ENEMIES.boss.attacks.find((a) => a.id === 'headlock')!.hold!;
    expect(boss.action).toBe('hold');
    expect(boss.holdAnchor).toEqual(hold.anchor);
    expect(state.player.heldBy).toBe(boss.id);
    expect(state.player.hp).toBe(100);
    expect(state.player.facing).toBe(1); // boss faces -1, so the pinned player faces +1 toward the boss
    expect(state.player.x).toBeCloseTo(boss.x + boss.facing * hold.anchor.forward, 5);
    expect(drainEvents(state).some((e) => e.type === 'enemy-grab')).toBe(true);

    // Walking during the hold cannot pull the player out of the anchor.
    advance(state, 0.1, LEFT);
    expect(state.player.x).toBeCloseTo(boss.x + boss.facing * hold.anchor.forward, 5);
    expect(state.player.action).toBe('held');

    // Squeeze ticks every tickInterval (0.4 / 0.8 / 1.2 s across the 1.3 s hold).
    expect(advanceUntil(state, () => state.player.hp === 95, 1)).toBe(true);
    const tickEvents = drainEvents(state).filter((e) => e.type === 'hold-tick');
    expect(tickEvents).toHaveLength(1);
    expect(tickEvents[0]).toMatchObject({ enemyId: boss.id, damage: hold.tickDamage });
    expect(advanceUntil(state, () => state.player.hp === 90, 1)).toBe(true);
    expect(advanceUntil(state, () => state.player.hp === 85, 1)).toBe(true);
    expect(state.player.action).toBe('held');
  });

  it('mashing attack breaks the boss headlock and staggers the boss', () => {
    const state = newGame();
    placeBossForMove(state, 0.7);
    const boss = state.enemies[0]!;
    stepGame(state, IDLE, DT);
    expect(advanceUntil(state, () => state.player.action === 'held', 1.5)).toBe(true);
    const hold = ENEMIES.boss.attacks.find((a) => a.id === 'headlock')!.hold!;
    advance(state, 0.12); // let the grab hitstop expire before mashing
    const mash: InputState = { left: false, right: false, attack: 'combo' };
    for (let i = 0; i < hold.escapePresses - 1; i++) stepGame(state, mash, DT);
    expect(state.player.action).toBe('held');
    expect(state.player.escape).toBe(hold.escapePresses - 1);
    drainEvents(state);

    stepGame(state, mash, DT);
    expect(state.player.action).toBe('idle');
    expect(state.player.heldBy).toBeNull();
    expect(state.player.escape).toBe(0);
    expect(state.player.invuln).toBeGreaterThan(STAGE.invulnTime * 0.9);
    expect(boss.action).toBe('hurt');
    expect(boss.stun).toBe(hold.escapeStun);
    expect(boss.holdAnchor).toBeNull();
    expect(drainEvents(state).some((e) => e.type === 'hold-escape')).toBe(true);
  });

  it('headlock times out into the slam follow-up, knocks the player down, then they get up', () => {
    const state = newGame();
    placeBossForMove(state, 0.7);
    const boss = state.enemies[0]!;
    stepGame(state, IDLE, DT);
    expect(advanceUntil(state, () => state.player.action === 'held', 1.5)).toBe(true);
    const hold = ENEMIES.boss.attacks.find((a) => a.id === 'headlock')!.hold!;
    const finish = ENEMIES.boss.attacks.find((a) => a.id === hold.finish)!;
    const pinnedX = boss.x + boss.facing * hold.anchor.forward;

    // Hold timer expires: the boss moves on to the slam and the third tick has landed.
    expect(advanceUntil(state, () => boss.action === 'attack' && boss.attackId === hold.finish, 3)).toBe(true);
    expect(state.player.hp).toBe(100 - hold.tickDamage * 3);
    expect(state.player.action).toBe('held');
    expect(state.player.x).toBeCloseTo(pinnedX, 5);
    expect(drainEvents(state).some((e) => e.type === 'enemy-attack' && e.attack === hold.finish)).toBe(true);

    // Slam lands at its active frame: knockdown + knockback, no hold anchor left.
    const beforeSlam = 100 - hold.tickDamage * 3;
    expect(advanceUntil(state, () => state.player.hp < beforeSlam, 1.5)).toBe(true);
    expect(state.player.hp).toBe(beforeSlam - finish.damage);
    expect(state.player.action).toBe('down');
    expect(state.player.heldBy).toBeNull();
    expect(state.player.x).toBeCloseTo(pinnedX + boss.facing * finish.knockback, 5);
    expect(boss.holdAnchor).toBeNull();

    // Non-lethal knockdown: lies for playerDownTime, rises for playerGetupTime, then gets invulnerability.
    advance(state, 0.95);
    expect(state.player.action).toBe('down');
    expect(advanceUntil(state, () => state.player.action === 'getup', 0.3)).toBe(true);
    expect(advanceUntil(state, () => state.player.action === 'idle', 1.5)).toBe(true);
    expect(state.player.invuln).toBeGreaterThan(STAGE.invulnTime * 0.8);
    expect(state.player.hp).toBe(beforeSlam - finish.damage);
  });

  it('a squeeze tick that drops the player to zero HP ends the run', () => {
    const state = newGame();
    placeBossForMove(state, 0.7);
    const boss = state.enemies[0]!;
    stepGame(state, IDLE, DT);
    expect(advanceUntil(state, () => state.player.action === 'held', 1.5)).toBe(true);
    const hold = ENEMIES.boss.attacks.find((a) => a.id === 'headlock')!.hold!;
    state.player.hp = hold.tickDamage;
    drainEvents(state);

    expect(advanceUntil(state, () => state.phase === 'gameover', 1.2)).toBe(true);
    expect(state.player.hp).toBe(0);
    expect(state.player.action).toBe('down');
    expect(state.player.heldBy).toBeNull();
    expect(boss.action).toBe('wait');
    expect(boss.holdAnchor).toBeNull();
    const types = drainEvents(state).map((e) => e.type);
    expect(types).toContain('hold-tick');
    expect(types).toContain('player-down');
    expect(types).toContain('gameover');
  });

  it('keeps the headlock anchor consistent even at the right arena boundary', () => {
    const state = newGame();
    placeBossForMove(state, 0.7);
    const boss = state.enemies[0]!;
    state.player.x = 23.95;
    boss.x = 24.85; // anchor would be 24.152, past the arena edge (24)
    boss.facing = -1;
    drainEvents(state);
    stepGame(state, IDLE, DT);
    expect(boss.attackId).toBe('headlock');
    expect(advanceUntil(state, () => state.player.action === 'held', 1.5)).toBe(true);
    const hold = ENEMIES.boss.attacks.find((a) => a.id === 'headlock')!.hold!;
    expect(state.player.x).toBeCloseTo(24, 5);
    expect(state.player.x).toBeCloseTo(boss.x + boss.facing * hold.anchor.forward, 5);
    // Still consistent after several held frames.
    advance(state, 0.2, LEFT);
    expect(state.player.x).toBeCloseTo(24, 5);
    expect(state.player.x).toBeCloseTo(boss.x + boss.facing * hold.anchor.forward, 5);
  });

  it('allows an escape press just before the headlock timeout', () => {
    const state = newGame();
    placeBossForMove(state, 0.7);
    const boss = state.enemies[0]!;
    stepGame(state, IDLE, DT);
    expect(advanceUntil(state, () => state.player.action === 'held', 1.5)).toBe(true);
    const hold = ENEMIES.boss.attacks.find((a) => a.id === 'headlock')!.hold!;
    const mash: InputState = { left: false, right: false, attack: 'punch' };
    let presses = 0;
    for (let i = 0; i < 60 && state.player.escape < hold.escapePresses - 1; i++) {
      stepGame(state, mash, DT);
      if (state.player.escape > presses) presses = state.player.escape;
      if (state.player.escape >= hold.escapePresses - 1) break;
    }
    expect(state.player.escape).toBe(hold.escapePresses - 1);
    const remaining = hold.duration - boss.actionTime;
    expect(remaining).toBeGreaterThan(0.03);
    advance(state, remaining - 0.02 - DT, IDLE);
    expect(state.player.action).toBe('held');
    // A squeeze tick can leave a few frames of hitstop; keep pressing until it resolves.
    for (let i = 0; i < 10 && state.player.action === 'held'; i++) stepGame(state, mash, DT);
    expect(state.player.action).toBe('idle');
    expect(state.player.heldBy).toBeNull();
    expect(boss.action).toBe('hurt');
    expect(boss.attackId).toBeNull();
    expect(drainEvents(state).some((e) => e.type === 'hold-escape')).toBe(true);
    expect(drainEvents(state).some((e) => e.type === 'enemy-attack' && e.attack === hold.finish)).toBe(false);
  });

  it('the headlock grab whiffs on invulnerability and the weight-0 finish is never an AI pick', () => {
    const state = newGame();
    placeBossForMove(state, 0.7);
    state.player.invuln = 0.9;
    const boss = state.enemies[0]!;
    stepGame(state, IDLE, DT);
    expect(boss.attackId).toBe('headlock');
    advance(state, 0.6, IDLE);
    expect(state.player.action).toBe('idle');
    expect(state.player.heldBy).toBeNull();
    expect(state.player.hp).toBe(100);
    expect(boss.action).not.toBe('hold');
    expect(drainEvents(state).some((e) => e.type === 'enemy-grab')).toBe(false);

    const finish = ENEMIES.boss.attacks.find((a) => a.id === 'headlock-finish')!;
    expect(finish.weight).toBe(0);
    expect(finish.triggerRange).toBe(0);
    const state2 = newGame();
    placeBossForMove(state2, 0.999); // highest roll still lands on heavy, never the weight-0 finish
    stepGame(state2, IDLE, DT);
    expect(state2.enemies[0]!.attackId).toBe('heavy');
  });
});
