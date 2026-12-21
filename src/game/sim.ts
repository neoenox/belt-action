import { ATTACKS, COMBO_CHAINS, COMBO_WINDOW, ENEMIES, SPECIAL_GAIN_HEAVY, SPECIAL_GAIN_KILL, SPECIAL_GAIN_LIGHT, SPECIAL_GAUGE_MAX, STAGE, WAVES, type AttackDef, type AttackId, type ComboRequest, type EnemyAttackDef, type EnemyAttackId, type EnemyDef, type EnemyKind } from './rules';

export interface InputState {
  left: boolean;
  right: boolean;
  /** Edge-triggered attack request (consumed by the simulation step that receives it).
   *  `'combo'` / `'combo-low'` ask the simulation for the next hit of a combo chain. */
  attack: AttackId | ComboRequest | null;
}

function isComboRequest(value: InputState['attack']): value is ComboRequest {
  return value === 'combo' || value === 'combo-low';
}

export const NO_INPUT: InputState = { left: false, right: false, attack: null };

export type GamePhase = 'title' | 'playing' | 'clear' | 'gameover';
export type PlayerAction = 'idle' | 'walk' | 'attack' | 'hurt' | 'down' | 'grabbed';

export interface PlayerState {
  x: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  action: PlayerAction;
  actionTime: number;
  attack: AttackDef | null;
  attackSerial: number;
  /** Enemy ids already struck by the current swing. */
  hitIds: number[];
  invuln: number;
  /** One-button combo: next chain index, window left to continue, queued press. */
  comboStep: number;
  comboTimer: number;
  comboQueued: boolean;
  /** Which chain the queued combo press belongs to. */
  comboQueuedChain: ComboRequest | null;
  /** Chain currently being advanced (null when not in a chain). */
  comboChain: ComboRequest | null;
  /** Attack press received while the world was frozen (hitstop); consumed next update. */
  bufferedAttack: InputState['attack'];
  /** Direct attack queued while the current swing is still playing. */
  queuedAttack: InputState['attack'];
  /** Enemy id currently holding the player in a grab (null when free). */
  grabbedBy: number | null;
  /** Special gauge (0..SPECIAL_GAUGE_MAX), charged by landing normal hits. */
  special: number;
}

export type EnemyAction = 'approach' | 'wait' | 'attack' | 'hurt' | 'down' | 'getup' | 'defeated';

export interface EnemyState {
  id: number;
  kind: EnemyKind;
  /** Index of the wave that spawned this enemy. */
  wave: number;
  x: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  action: EnemyAction;
  actionTime: number;
  attackLanded: boolean;
  /** Second (follow-up) strike of a combo move has been checked. */
  secondLanded: boolean;
  /** First strike actually connected (a combo follow-up only fires then). */
  attackConnected: boolean;
  /** Grab move has caught the player. */
  grabConnected: boolean;
  /** Grab has released (thrown or broken). */
  grabReleased: boolean;
  attackSerial: number;
  /** Move chosen for the current attack (null outside attacks). */
  attackId: EnemyAttackId | null;
  cooldown: number;
  /** Bonus flinch time stacked by stagger attacks (low kick). */
  stun: number;
  /** Remaining hit-flash time in seconds (visual only). */
  flash: number;
  removed: boolean;
}

export type GameEvent =
  | { type: 'player-attack'; attack: AttackId; facing: 1 | -1; x: number }
  | { type: 'player-hit'; attack: AttackId; enemyId: number; x: number; damage: number; heavy: boolean; killed: boolean }
  | { type: 'enemy-attack'; enemyId: number; attack: EnemyAttackId }
  | { type: 'enemy-hit'; enemyId: number; x: number; damage: number; killed: boolean }
  | { type: 'wave-start'; wave: number; boss: boolean }
  | { type: 'wave-clear'; wave: number }
  | { type: 'player-down' }
  | { type: 'clear'; time: number }
  | { type: 'gameover' };

export interface GameState {
  phase: GamePhase;
  /** Elapsed gameplay time in seconds (paused on title / clear / gameover). */
  time: number;
  player: PlayerState;
  enemies: EnemyState[];
  /** Index into WAVES of the wave currently being fought, or -1. */
  activeWave: number;
  clearedWaves: number;
  events: GameEvent[];
  hitstop: number;
  /** Remaining camera shake time in seconds (consumed by the view). */
  shake: number;
  nextEnemyId: number;
  rng: () => number;
}

function createPlayer(): PlayerState {
  return {
    x: STAGE.startX,
    facing: 1,
    hp: STAGE.playerMaxHp,
    maxHp: STAGE.playerMaxHp,
    action: 'idle',
    actionTime: 0,
    attack: null,
    attackSerial: 0,
    hitIds: [],
    invuln: 0,
    comboStep: 0,
    comboTimer: 0,
    comboQueued: false,
    comboQueuedChain: null,
    comboChain: null,
    bufferedAttack: null,
    queuedAttack: null,
    grabbedBy: null,
    special: 0,
  };
}

export function createGame(rng: () => number = Math.random): GameState {
  return {
    phase: 'title',
    time: 0,
    player: createPlayer(),
    enemies: [],
    activeWave: -1,
    clearedWaves: 0,
    events: [],
    hitstop: 0,
    shake: 0,
    nextEnemyId: 1,
    rng,
  };
}

/** Begin a fresh run (from the title, or "retry" after clear / game over). */
export function startGame(state: GameState): void {
  state.phase = 'playing';
  state.time = 0;
  state.player = createPlayer();
  state.enemies = [];
  state.activeWave = -1;
  state.clearedWaves = 0;
  state.events = [];
  state.hitstop = 0;
  state.shake = 0;
  state.nextEnemyId = 1;
}

export function drainEvents(state: GameState): GameEvent[] {
  const events = state.events;
  state.events = [];
  return events;
}

function clampPlayerX(state: GameState): void {
  const player = state.player;
  let minX: number = STAGE.minX;
  let maxX: number = STAGE.maxX;
  const wave = state.activeWave >= 0 ? WAVES[state.activeWave] : undefined;
  if (wave) {
    minX = Math.max(minX, wave.arenaLeft);
    maxX = Math.min(maxX, wave.arenaRight);
  }
  player.x = Math.min(Math.max(player.x, minX), maxX);
}

function canStartAttack(player: PlayerState, attackId: AttackId): boolean {
  const cost = ATTACKS[attackId].cost ?? 0;
  return cost <= 0 || player.special >= cost;
}

function startPlayerAttack(state: GameState, attackId: AttackId): void {  const player = state.player;
  const attack = ATTACKS[attackId];
  // The special grants super-armour for its whole animation.
  if (attackId === 'special') player.invuln = Math.max(player.invuln, attack.duration);
  player.action = 'attack';
  player.actionTime = 0;
  player.attack = attack;
  player.hitIds = [];
  player.attackSerial += 1;
  state.events.push({ type: 'player-attack', attack: attackId, facing: player.facing, x: player.x });
}

/** Next hit of a combo chain; restarts at the first move when the window lapsed or the chain changed. */
function startComboAttack(state: GameState, chain: ComboRequest = 'combo'): void {
  const player = state.player;
  if (player.comboTimer <= 0 || player.comboChain !== chain) player.comboStep = 0;
  const sequence = COMBO_CHAINS[chain];
  const attackId = sequence[player.comboStep % sequence.length] ?? 'punch';
  player.comboStep = (player.comboStep + 1) % sequence.length;
  player.comboChain = chain;
  player.comboTimer = COMBO_WINDOW;
  startPlayerAttack(state, attackId);
}

/** Start a direct (non-chain) attack; cancels any pending combo chain. */
function startDirectAttack(state: GameState, attackId: AttackId): void {
  const player = state.player;
  const cost = ATTACKS[attackId].cost ?? 0;
  if (cost > 0) {
    if (player.special < cost) return;
    player.special -= cost;
  }
  player.comboStep = 0;
  player.comboTimer = 0;
  player.comboChain = null;
  player.comboQueued = false;
  player.comboQueuedChain = null;
  startPlayerAttack(state, attackId);
}

function resolvePlayerHits(state: GameState, attack: AttackDef): void {
  const player = state.player;
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0 || enemy.action === 'down' || enemy.action === 'getup' || enemy.action === 'defeated' || enemy.removed) continue;
    if (player.hitIds.includes(enemy.id)) continue;
    const ahead = (enemy.x - player.x) * player.facing;
    if (ahead < -0.15 || ahead > attack.reach) continue;

    player.hitIds.push(enemy.id);
    enemy.hp = Math.max(0, enemy.hp - attack.damage);
    enemy.flash = 0.09;
    if (attack.id !== 'special') {
      const gain = (attack.heavy ? SPECIAL_GAIN_HEAVY : SPECIAL_GAIN_LIGHT) + (enemy.hp <= 0 ? SPECIAL_GAIN_KILL : 0);
      player.special = Math.min(SPECIAL_GAUGE_MAX, player.special + gain);
    }
    enemy.facing = player.facing === 1 ? -1 : 1;
    const killed = enemy.hp <= 0;
    const knockback = attack.knockback + (killed ? 0.25 : 0);
    enemy.x += player.facing * knockback;
    enemy.actionTime = 0;
    enemy.cooldown = 0;
    enemy.attackId = null;
    enemy.stun = 0;
    if (killed) {
      enemy.action = 'defeated';
    } else if (attack.knockdown) {
      enemy.action = 'down';
    } else {
      enemy.action = 'hurt';
      enemy.stun = attack.stagger;
    }
    state.events.push({
      type: 'player-hit',
      attack: attack.id,
      enemyId: enemy.id,
      x: enemy.x - player.facing * 0.15,
      damage: attack.damage,
      heavy: attack.heavy,
      killed,
    });
    // Finishing blows freeze the world a beat longer for the finisher close-up.
    const killFreeze = killed ? (attack.id === 'special' ? 0.16 : 0.09) : 0;
    state.hitstop = Math.max(state.hitstop, attack.hitstop + killFreeze);
    state.shake = Math.max(state.shake, killed ? 0.55 : attack.heavy ? 0.3 : 0.14);
  }
}

function enemyMove(def: EnemyDef, attackId: EnemyAttackId | null): EnemyAttackDef {
  return def.attacks.find((move) => move.id === attackId) ?? def.attacks[0]!;
}

function pickEnemyMove(def: EnemyDef, dist: number, rng: () => number): EnemyAttackDef {
  const eligible = def.attacks.filter((move) => dist <= move.triggerRange + 0.05);
  const pool = eligible.length > 0 ? eligible : def.attacks;
  const total = pool.reduce((sum, move) => sum + move.weight, 0);
  let roll = rng() * total;
  for (const move of pool) {
    if (roll < move.weight) return move;
    roll -= move.weight;
  }
  return pool[pool.length - 1]!;
}

function applyEnemyHit(
  state: GameState,
  enemy: EnemyState,
  def: EnemyDef,
  move: EnemyAttackDef,
  damage = move?.damage ?? def.damage,
  knockback = move?.knockback ?? STAGE.playerKnockback,
): void {
  const player = state.player;
  player.hp = Math.max(0, player.hp - damage);
  player.invuln = STAGE.invulnTime;
  player.attack = null;
  player.hitIds = [];
  player.comboQueued = false;
  player.comboQueuedChain = null;
  player.comboChain = null;
  player.queuedAttack = null;
  player.comboStep = 0;
  player.comboTimer = 0;
  player.grabbedBy = null;
  const dir = enemy.facing; // enemy faces the player, so this pushes the player away from it
  player.x += dir * knockback;
  player.facing = dir === 1 ? -1 : 1;
  state.shake = Math.max(
    state.shake,
    move?.id === 'heavy' ? 0.34 : move?.id === 'grab' ? 0.32 : move?.id === 'kick' ? 0.24 : move?.id === 'combo' ? 0.28 : 0.2,
  );
  state.events.push({
    type: 'enemy-hit',
    enemyId: enemy.id,
    x: player.x,
    damage,
    killed: player.hp <= 0,
  });
  if (player.hp <= 0) {
    player.action = 'down';
    player.actionTime = 0;
    state.phase = 'gameover';
    state.events.push({ type: 'player-down' });
    state.events.push({ type: 'gameover' });
  } else {
    player.action = 'hurt';
    player.actionTime = 0;
  }
}

function updatePlayer(state: GameState, input: InputState, dt: number): void {
  const player = state.player;
  player.invuln = Math.max(0, player.invuln - dt);
  player.comboTimer = Math.max(0, player.comboTimer - dt);
  // A press buffered during hitstop counts as this frame's attack input.
  const attackInput = input.attack ?? player.bufferedAttack;
  player.bufferedAttack = null;

  if (player.action === 'attack') {
    const previousTime = player.actionTime;
    player.actionTime += dt;
    const attack = player.attack;
    // Buffer the next combo press so a mash during a swing still chains.
    // Other attack buttons queue as the follow-up once this swing finishes.
    if (isComboRequest(attackInput)) {
      // The two queues must be mutually exclusive: a stale direct attack must
      // not fire later, after an unrelated combo transition.
      player.queuedAttack = null;
      player.comboQueued = true;
      player.comboQueuedChain = attackInput;
    } else if (attackInput) {
      player.comboQueued = false;
      player.comboQueuedChain = null;
      player.queuedAttack = attackInput;
    }
    // Forward slide (dash punch): move linearly across the active window,
    // counting only the portion of this step that overlaps it.
    if (attack && attack.advance > 0) {
      const span = attack.activeEnd - attack.activeStart;
      if (span > 0) {
        const before = Math.max(0, Math.min(previousTime, attack.activeEnd) - attack.activeStart);
        const after = Math.max(0, Math.min(player.actionTime, attack.activeEnd) - attack.activeStart);
        player.x += player.facing * attack.advance * ((after - before) / span);
      }
    }
    // Interval overlap, not a point check: a coarse dt must not jump over the window.
    if (attack && previousTime <= attack.activeEnd + 1e-9 && player.actionTime >= attack.activeStart) {
      resolvePlayerHits(state, attack);
    }
    if (attack && player.actionTime >= attack.duration) {
      player.action = 'idle';
      player.actionTime = 0;
      player.attack = null;
      player.hitIds = [];
      if (player.comboQueued) {
        const chain = player.comboQueuedChain ?? 'combo';
        player.comboQueued = false;
        player.comboQueuedChain = null;
        player.queuedAttack = null;
        startComboAttack(state, chain);
      } else if (player.queuedAttack) {
        const next = player.queuedAttack;
        player.queuedAttack = null;
        player.comboQueued = false;
        player.comboQueuedChain = null;
        if (isComboRequest(next)) startComboAttack(state, next);
        else if (canStartAttack(player, next)) startDirectAttack(state, next);
      }
    }
  } else if (player.action === 'grabbed') {
    // Held by an enemy grab: no movement or attacks until the throw (the
    // holding enemy drives the release in updateEnemies).
    player.actionTime += dt;
    player.queuedAttack = null;
    player.comboQueued = false;
    player.comboQueuedChain = null;
  } else if (player.action === 'hurt') {
    player.actionTime += dt;
    if (player.actionTime >= STAGE.hurtTime) {
      player.action = 'idle';
      player.actionTime = 0;
    }
  } else if (player.action === 'down') {
    player.actionTime += dt;
  } else if (attackInput && (isComboRequest(attackInput) || canStartAttack(player, attackInput))) {
    player.queuedAttack = null;
    if (isComboRequest(attackInput)) startComboAttack(state, attackInput);
    else startDirectAttack(state, attackInput);
  } else {
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir !== 0) {
      player.facing = dir === 1 ? 1 : -1;
      player.x += dir * STAGE.playerSpeed * dt;
      player.action = 'walk';
    } else {
      player.action = 'idle';
    }
    player.actionTime += dt;
  }
  clampPlayerX(state);
}

function spawnWave(state: GameState, waveIndex: number): void {
  const wave = WAVES[waveIndex];
  if (!wave) return;
  state.activeWave = waveIndex;
  for (const spawn of wave.enemies) {
    const def = ENEMIES[spawn.kind];
    state.enemies.push({
      id: state.nextEnemyId++,
      kind: spawn.kind,
      wave: waveIndex,
      x: spawn.x,
      facing: -1,
      hp: def.hp,
      maxHp: def.hp,
      action: 'approach',
      actionTime: 0,
      attackLanded: false,
      secondLanded: false,
      attackConnected: false,
      grabConnected: false,
      grabReleased: false,
      attackSerial: 0,
      attackId: null,
      cooldown: 0.2 + state.rng() * 0.4,
      stun: 0,
      flash: 0,
      removed: false,
    });
  }
  state.events.push({ type: 'wave-start', wave: waveIndex, boss: wave.boss });
}

function updateWaves(state: GameState): void {
  if (state.activeWave >= 0) return;
  const nextIndex = state.clearedWaves;
  const next = WAVES[nextIndex];
  if (next && state.player.x >= next.triggerX) {
    spawnWave(state, nextIndex);
    clampPlayerX(state);
  }
}

function checkWaveClear(state: GameState): void {
  const waveIndex = state.activeWave;
  if (waveIndex < 0) return;
  const alive = state.enemies.some((enemy) => enemy.wave === waveIndex && enemy.hp > 0);
  if (alive) return;
  state.activeWave = -1;
  state.clearedWaves = waveIndex + 1;
  state.events.push({ type: 'wave-clear', wave: waveIndex });
  if (waveIndex >= WAVES.length - 1) {
    state.phase = 'clear';
    state.events.push({ type: 'clear', time: state.time });
  }
}

function updateEnemies(state: GameState, dt: number): void {
  const player = state.player;

  for (const enemy of state.enemies) {
    enemy.flash = Math.max(0, enemy.flash - dt);
    if (enemy.removed) continue;
    const def = ENEMIES[enemy.kind];

    if (enemy.action === 'defeated') {
      enemy.actionTime += dt;
      if (enemy.actionTime >= def.defeatTime) enemy.removed = true;
      continue;
    }
    if (enemy.action === 'down') {
      enemy.actionTime += dt;
      if (enemy.actionTime >= def.downTime) {
        enemy.action = 'getup';
        enemy.actionTime = 0;
      }
      continue;
    }
    if (enemy.action === 'getup') {
      enemy.actionTime += dt;
      if (enemy.actionTime >= def.getupTime) {
        enemy.action = 'wait';
        enemy.actionTime = 0;
        enemy.cooldown = def.recoverCooldown;
      }
      continue;
    }
    if (enemy.action === 'hurt') {
      enemy.actionTime += dt;
      if (enemy.actionTime >= def.hurtTime + enemy.stun) {
        enemy.action = 'wait';
        enemy.actionTime = 0;
        enemy.stun = 0;
        enemy.cooldown = def.recoverCooldown;
      }
      continue;
    }

    const dxPlayer = player.x - enemy.x;
    const dist = Math.abs(dxPlayer);
    enemy.facing = dxPlayer >= 0 ? 1 : -1;

    if (enemy.action === 'attack') {
      const move = enemyMove(def, enemy.attackId);
      enemy.actionTime += dt;
      const inFront = dxPlayer * enemy.facing > 0;
      if (!enemy.attackLanded && enemy.actionTime >= move.active) {
        enemy.attackLanded = true;
        if (
          inFront &&
          dist <= move.reach &&
          player.action !== 'down' &&
          player.action !== 'grabbed' &&
          player.invuln <= 0
        ) {
          if (move.grab) {
            // Grab connects: hold the player in front of the enemy. The throw
            // happens after `move.grab.hold` seconds (damage + knockback).
            enemy.grabConnected = true;
            player.action = 'grabbed';
            player.actionTime = 0;
            player.attack = null;
            player.hitIds = [];
            player.comboQueued = false;
            player.comboQueuedChain = null;
            player.comboChain = null;
            player.queuedAttack = null;
            player.comboStep = 0;
            player.comboTimer = 0;
            player.grabbedBy = enemy.id;
            player.facing = enemy.facing === 1 ? -1 : 1;
            player.x = enemy.x + enemy.facing * 0.62;
          } else {
            enemy.attackConnected = true;
            applyEnemyHit(state, enemy, def, move);
            if (state.phase !== 'playing') return;
          }
        }
      }
      // Second hit of a combo move: only after the first connected, and it
      // deliberately ignores the short invulnerability from its own first hit.
      if (move.second && enemy.attackConnected && !enemy.secondLanded && enemy.actionTime >= move.second.active) {
        enemy.secondLanded = true;
        // The first strike may knock the player away (or behind the enemy).
        // Re-measure at the second impact instead of using the stale values
        // captured before the first strike.
        const secondDx = player.x - enemy.x;
        const secondInFront = secondDx * enemy.facing > 0;
        if (secondInFront && Math.abs(secondDx) <= move.reach && player.action !== 'down') {
          applyEnemyHit(state, enemy, def, move, move.second.damage, move.second.knockback);
          if (state.phase !== 'playing') return;
        }
      }
      // Hold and throw while a grab is active.
      if (move.grab && enemy.grabConnected && !enemy.grabReleased) {
        if (player.action !== 'grabbed' || player.grabbedBy !== enemy.id) {
          enemy.grabReleased = true; // grab broken by another hit / state change
        } else {
          player.x = enemy.x + enemy.facing * 0.62;
          player.facing = enemy.facing === 1 ? -1 : 1;
          if (enemy.actionTime >= move.active + move.grab.hold) {
            enemy.grabReleased = true;
            player.grabbedBy = null;
            applyEnemyHit(state, enemy, def, move, move.grab.damage, move.grab.knockback);
            if (state.phase !== 'playing') return;
          }
        }
      }
      if (enemy.actionTime >= move.duration) {
        enemy.action = 'wait';
        enemy.actionTime = 0;
        enemy.attackId = null;
        enemy.cooldown = def.cooldownMin + state.rng() * (def.cooldownMax - def.cooldownMin);
      }
      continue;
    }

    // approach / wait
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    const range = def.attackRange;

    if (enemy.cooldown <= 0 && dist <= range + 0.05 && player.action !== 'down') {
      const move = pickEnemyMove(def, dist, state.rng);
      enemy.action = 'attack';
      enemy.actionTime = 0;
      enemy.attackLanded = false;
      enemy.secondLanded = false;
      enemy.attackConnected = false;
      enemy.grabConnected = false;
      enemy.grabReleased = false;
      enemy.attackId = move.id;
      enemy.attackSerial += 1;
      state.events.push({ type: 'enemy-attack', enemyId: enemy.id, attack: move.id });
      continue;
    }

    let moved = false;
    if (dist > range + 0.02) {
      const dir = enemy.facing;
      let nextX = enemy.x + dir * def.speed * dt;
      const willReachRange = dist - def.speed * dt <= range;
      if (willReachRange) nextX = player.x - dir * range;

      // Never overtake a standing ally that is closer to the player.
      for (const other of state.enemies) {
        if (other === enemy) continue;
        if (other.hp <= 0 || other.action === 'down' || other.action === 'defeated' || other.removed) continue;
        const ahead = (other.x - enemy.x) * dir;
        if (ahead > 0 && ahead <= STAGE.enemySpacing + def.speed * dt) {
          const limit = other.x - dir * STAGE.enemySpacing;
          nextX = dir > 0 ? Math.min(nextX, Math.max(enemy.x, limit)) : Math.max(nextX, Math.min(enemy.x, limit));
        }
      }

      if (Math.abs(nextX - enemy.x) > 1e-6) {
        enemy.x = nextX;
        moved = true;
      }
    }
    enemy.action = moved ? 'approach' : 'wait';
    enemy.actionTime += dt;
  }

  // Safety: release the player if the holding enemy vanished or was interrupted.
  if (player.action === 'grabbed') {
    const held = state.enemies.some(
      (enemy) =>
        enemy.id === player.grabbedBy &&
        enemy.action === 'attack' &&
        enemy.grabConnected &&
        !enemy.grabReleased &&
        !enemy.removed,
    );
    if (!held) {
      player.action = 'idle';
      player.actionTime = 0;
      player.grabbedBy = null;
    }
  }

  state.enemies = state.enemies.filter((enemy) => !enemy.removed);
}

/**
 * Advance the simulation by dt seconds.
 * Mutates state; push-style effects are appended to state.events (drain them with drainEvents).
 */
export function stepGame(state: GameState, input: InputState, dt: number): void {
  if (state.phase === 'title' || state.phase === 'clear') return;

  if (state.phase === 'gameover') {
    const player = state.player;
    if (player.action === 'down') player.actionTime += dt;
    return;
  }

  if (state.hitstop > 0) {
    // Only the frozen portion is skipped: a step that crosses the end of the
    // hitstop simulates the remainder instead of dropping it.
    const frozenTime = Math.min(state.hitstop, dt);
    state.hitstop -= frozenTime;
    dt -= frozenTime;
    // Keep the press instead of dropping it: it fires when the freeze ends.
    if (input.attack) state.player.bufferedAttack = input.attack;
    if (dt <= 1e-9) return;
  }

  const hitstopBefore = state.hitstop;
  state.time += dt;
  updatePlayer(state, input, dt);
  updateWaves(state);
  if (state.hitstop > hitstopBefore) {
    // A hit this step just started hitstop: the rest of the world must not
    // advance for the remainder of the step (e.g. an enemy attack landing in
    // the same frame). The player's own action already used the full step.
  } else {
    updateEnemies(state, dt);
  }
  if (state.phase !== 'playing') return;
  clampPlayerX(state);
  checkWaveClear(state);
}
