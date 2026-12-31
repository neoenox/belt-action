import type { PlayerMotionId } from '../character/motions';
import type { EnemyMotionId } from '../enemy/enemyMotions';

export type AttackId = 'punch' | 'kick' | 'high' | 'low' | 'upper' | 'rush' | 'elbow' | 'knee' | 'axe' | 'special';

export type ComboRequest = 'combo' | 'combo-low';

export interface AttackDef {
  id: AttackId;
  /** Motion id in src/character/motions.ts */
  motion: PlayerMotionId;
  label: string;
  sublabel: string;
  keyHint: string;
  damage: number;
  /** Animator playback speed multiplier. */
  speed: number;
  /** Total attack lock in seconds (= clip duration / speed). */
  duration: number;
  /** Hit window in seconds from the attack start (clip time / speed). */
  activeStart: number;
  activeEnd: number;
  /** Centre-to-centre reach in metres. */
  reach: number;
  knockback: number;
  /** Knocks the target down even when it survives. */
  knockdown: boolean;
  hitstop: number;
  heavy: boolean;
  /** Extra seconds added to the victim's flinch (stagger) after a light hit. */
  stagger: number;
  /** Forward slide in metres performed across the active window. */
  advance: number;
  /** Special-gauge cost (omit / 0 for normal moves). */
  cost?: number;
}

/**
 * Player attacks. Clip timings come from motions.ts:
 * gyaku-zuki 0.62s (impact 0.22-0.34), mae-geri 0.76s (0.26-0.36), mawashi-geri 0.98s (0.34-0.48).
 */
export const ATTACKS: Record<AttackId, AttackDef> = {
  punch: {
    id: 'punch',
    motion: 'gyaku-zuki',
    label: '正拳',
    sublabel: 'PUNCH',
    keyHint: 'J',
    damage: 12,
    speed: 1.7,
    duration: 0.62 / 1.7,
    activeStart: 0.22 / 1.7,
    activeEnd: 0.34 / 1.7,
    reach: 0.98,
    knockback: 0.22,
    knockdown: false,
    hitstop: 0.055,
    heavy: false,
    stagger: 0,
    advance: 0,
  },
  kick: {
    id: 'kick',
    motion: 'mae-geri',
    label: '前蹴り',
    sublabel: 'KICK',
    keyHint: 'J',
    damage: 18,
    speed: 1.45,
    duration: 0.76 / 1.45,
    activeStart: 0.26 / 1.45,
    activeEnd: 0.36 / 1.45,
    reach: 1.06,
    knockback: 0.4,
    knockdown: false,
    hitstop: 0.07,
    heavy: false,
    stagger: 0,
    advance: 0,
  },
  high: {
    id: 'high',
    motion: 'mawashi-geri',
    label: '回し蹴り',
    sublabel: 'ROUNDHOUSE',
    keyHint: 'J',
    damage: 30,
    speed: 1.22,
    duration: 0.98 / 1.22,
    activeStart: 0.34 / 1.22,
    activeEnd: 0.48 / 1.22,
    reach: 1.2,
    knockback: 0.75,
    knockdown: true,
    hitstop: 0.1,
    heavy: true,
    stagger: 0,
    advance: 0,
  },
  low: {
    id: 'low',
    motion: 'low-kick',
    label: '下段蹴り',
    sublabel: 'LOW KICK',
    keyHint: 'K',
    damage: 9,
    speed: 1.6,
    duration: 0.68 / 1.6,
    activeStart: 0.20 / 1.6,
    activeEnd: 0.32 / 1.6,
    reach: 1.14,
    knockback: 0.12,
    knockdown: false,
    hitstop: 0.045,
    heavy: false,
    stagger: 0.24,
    advance: 0,
  },
  upper: {
    id: 'upper',
    motion: 'upper-cut',
    label: 'アッパーカット',
    sublabel: 'UPPERCUT',
    keyHint: 'L',
    damage: 22,
    speed: 1.55,
    duration: 0.60 / 1.55,
    activeStart: 0.17 / 1.55,
    activeEnd: 0.28 / 1.55,
    reach: 0.84,
    knockback: 0.3,
    knockdown: true,
    hitstop: 0.085,
    heavy: true,
    stagger: 0,
    advance: 0,
  },
  rush: {
    id: 'rush',
    motion: 'rush-punch',
    label: '踏み込み正拳',
    sublabel: 'DASH PUNCH',
    keyHint: 'I',
    damage: 16,
    speed: 1.5,
    duration: 0.72 / 1.5,
    activeStart: 0.22 / 1.5,
    activeEnd: 0.34 / 1.5,
    reach: 1.0,
    knockback: 0.55,
    knockdown: false,
    hitstop: 0.075,
    heavy: true,
    stagger: 0,
    advance: 0.55,
  },
  elbow: {
    id: 'elbow',
    motion: 'elbow-strike',
    label: '肘打ち',
    sublabel: 'ELBOW',
    keyHint: 'U',
    damage: 14,
    speed: 1.75,
    duration: 0.50 / 1.75,
    activeStart: 0.14 / 1.75,
    activeEnd: 0.24 / 1.75,
    reach: 0.78,
    knockback: 0.2,
    knockdown: false,
    hitstop: 0.06,
    heavy: false,
    stagger: 0.18,
    advance: 0.1,
  },
  knee: {
    id: 'knee',
    motion: 'knee-strike',
    label: '膝蹴り',
    sublabel: 'KNEE',
    keyHint: 'K',
    damage: 14,
    speed: 1.6,
    duration: 0.56 / 1.6,
    activeStart: 0.15 / 1.6,
    activeEnd: 0.25 / 1.6,
    reach: 0.8,
    knockback: 0.18,
    knockdown: false,
    hitstop: 0.065,
    heavy: false,
    stagger: 0.1,
    advance: 0.12,
  },
  axe: {
    id: 'axe',
    motion: 'axe-kick',
    label: '踵落とし',
    sublabel: 'AXE KICK',
    keyHint: 'K',
    damage: 26,
    speed: 1.35,
    duration: 0.72 / 1.35,
    activeStart: 0.30 / 1.35,
    activeEnd: 0.40 / 1.35,
    reach: 0.98,
    knockback: 0.32,
    knockdown: true,
    hitstop: 0.095,
    heavy: true,
    stagger: 0,
    advance: 0,
  },
  special: {
    id: 'special',
    motion: 'special-kick',
    label: '必殺・昇龍脚',
    sublabel: 'SPECIAL',
    keyHint: 'O',
    damage: 42,
    speed: 1.0,
    duration: 1.1,
    activeStart: 0.4,
    activeEnd: 0.52,
    reach: 1.28,
    knockback: 0.9,
    knockdown: true,
    hitstop: 0.2,
    heavy: true,
    stagger: 0,
    advance: 0.35,
    cost: 100,
  },
};

export const ATTACK_ORDER: AttackId[] = ['punch', 'kick', 'high', 'low', 'upper', 'rush', 'elbow', 'knee', 'axe', 'special'];

/** Special gauge: full at 100, charged by landing normal attacks. */
export const SPECIAL_GAUGE_MAX = 100;
export const SPECIAL_GAIN_LIGHT = 12;
export const SPECIAL_GAIN_HEAVY = 18;
export const SPECIAL_GAIN_KILL = 6;

/** Combo chains: each press of the mapped button steps to the next move. */
export const COMBO_CHAINS: Record<ComboRequest, AttackId[]> = {
  /** J: jab -> front kick -> roundhouse */
  combo: ['punch', 'kick', 'high'],
  /** K: low kick -> knee -> axe kick */
  'combo-low': ['low', 'knee', 'axe'],
};
/** Back-compatible alias for the main J chain. */
export const COMBO_CHAIN: AttackId[] = COMBO_CHAINS.combo;
/** Seconds after a combo hit during which the next press continues the chain. */
export const COMBO_WINDOW = 1.1;

export type EnemyKind = 'grunt' | 'boss';

export type EnemyAttackId = 'attack' | 'kick' | 'heavy' | 'combo' | 'headlock' | 'headlock-finish' | 'armhold' | 'armhold-finish';

/** Grab-hold details: the active frame pins the player instead of knocking them back. */
export interface EnemyHoldDef {
  /** Loop motion played by the enemy while the hold is active. */
  motion: EnemyMotionId;
  /** Seconds the hold lasts before the enemy switches to the finish move. */
  duration: number;
  /** Damage dealt to the victim on each squeeze tick. */
  tickDamage: number;
  /** Seconds between squeeze ticks. */
  tickInterval: number;
  /** Attack presses needed to break free (accumulated through the hold and its finish follow-up). */
  escapePresses: number;
  /** Extra flinch seconds the enemy takes when the victim escapes. */
  escapeStun: number;
  /** Follow-up move id (in the same moveset) played when the hold runs out. */
  finish: EnemyAttackId;
  /** Victim placement in enemy-local space (metres): `left` toward the grabber's left, `forward` in front. */
  anchor: { left: number; forward: number };
}

export interface EnemyAttackDef {
  id: EnemyAttackId;
  /** Motion id in src/enemy/enemyMotions.ts */
  motion: EnemyMotionId;
  label: string;
  sublabel: string;
  damage: number;
  /** Seconds from attack start to the hit check. */
  active: number;
  /** Total animation length in seconds. */
  duration: number;
  /** Centre distance checked on the active frame. */
  reach: number;
  /** Distance at which the AI may choose this move. */
  triggerRange: number;
  /** Weighted random selection weight within the moveset (0 = never picked by the AI). */
  weight: number;
  /** Push applied to the player on hit. */
  knockback: number;
  /** Optional second strike of a combo (lands only if the first connected). */
  second?: { active: number; damage: number; knockback: number };
  /** Multi-hit sequence (e.g. repeated knee strikes) checked in order at the listed times. */
  hits?: Array<{ active: number; damage: number; knockback?: number }>;
  /** Grab hold: connects by pinning the player, who must mash to escape. */
  hold?: EnemyHoldDef;
  /** Drops the player to the ground on hit (non-lethal if HP remains). */
  knockdown?: boolean;
}

export interface EnemyDef {
  kind: EnemyKind;
  label: string;
  hp: number;
  damage: number;
  speed: number;
  /** Centre distance at which the enemy stops walking and starts attacking. */
  attackRange: number;
  /** Default (first) move's reach — kept for tests/preview; see `attacks`. */
  attackReach: number;
  /** Default (first) move's hit timing — see `attacks`. */
  attackActive: number;
  /** Default (first) move's length — see `attacks`. */
  attackDuration: number;
  /** Moveset: the AI picks one by `weight` when it starts an attack. */
  attacks: EnemyAttackDef[];
  cooldownMin: number;
  cooldownMax: number;
  /** Flinch stun after taking a light hit. */
  hurtTime: number;
  /** Breathing room given to the player after an enemy flinches or gets up. */
  recoverCooldown: number;
  /** Time spent on the ground after a knockdown before getting back up. */
  downTime: number;
  /** Seconds spent rising from down to a standing pose. */
  getupTime: number;
  /** Time before a defeated body is removed. */
  defeatTime: number;
  /** Visual scale applied to the rig root. */
  scale: number;
  halfWidth: number;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  grunt: {
    kind: 'grunt',
    label: '不良',
    hp: 45,
    damage: 6,
    speed: 1.5,
    attackRange: 0.95,
    attackReach: 1.0,
    attackActive: 0.34,
    attackDuration: 0.72,
    attacks: [
      {
        id: 'attack',
        motion: 'attack',
        label: '殴り',
        sublabel: 'PUNCH',
        damage: 6,
        active: 0.34,
        duration: 0.72,
        reach: 1.0,
        triggerRange: 0.95,
        weight: 0.35,
        knockback: 0.3,
      },
      {
        id: 'kick',
        motion: 'enemy-kick',
        label: '蹴り',
        sublabel: 'KICK',
        damage: 8,
        active: 0.42,
        duration: 0.86,
        reach: 1.15,
        triggerRange: 0.95,
        weight: 0.3,
        knockback: 0.34,
      },
      {
        id: 'armhold',
        motion: 'enemy-armhold',
        label: '腕つかみ',
        sublabel: 'ARM HOLD',
        // No damage on the grab: the hold pins the arm, and a failed escape
        // eats a knee strike to the belly.
        damage: 0,
        active: 0.3,
        duration: 0.54,
        reach: 0.98,
        triggerRange: 0.95,
        weight: 0.25,
        knockback: 0,
        hold: {
          motion: 'enemy-armhold-hold',
          duration: 1.0,
          tickDamage: 0,
          tickInterval: 0.5,
          escapePresses: 6,
          escapeStun: 0.45,
          finish: 'armhold-finish',
          anchor: { left: 0.17, forward: 0.62 },
        },
      },
      {
        // Follow-up of the arm hold only: weight 0 keeps it out of the AI pool.
        id: 'armhold-finish',
        motion: 'enemy-armhold-finish',
        label: '腹部への連続膝蹴り',
        sublabel: 'KNEE RUSH',
        // Four knees to the belly: 3 + 3 + 3, then a final 7 that drops her.
        damage: 16,
        active: 0.44,
        duration: 3.3,
        reach: 1.12,
        triggerRange: 0,
        weight: 0,
        // Launches the player well clear of the grunt on the final knee.
        knockback: 1.15,
        knockdown: true,
        // Slower, weightier rhythm (0.62s apart) so every knee visibly lifts her.
        hits: [
          { active: 0.44, damage: 3 },
          { active: 1.06, damage: 3 },
          { active: 1.68, damage: 3 },
          { active: 2.3, damage: 7 },
        ],
      },
    ],
    cooldownMin: 0.9,
    cooldownMax: 1.8,
    hurtTime: 0.34,
    recoverCooldown: 0.45,
    downTime: 1.4,
    getupTime: 0.66,
    defeatTime: 1.3,
    scale: 1.06,
    halfWidth: 0.25,
  },
  boss: {
    kind: 'boss',
    label: '番長',
    hp: 95,
    damage: 10,
    speed: 1.6,
    attackRange: 1.02,
    attackReach: 1.08,
    attackActive: 0.34,
    attackDuration: 0.72,
    attacks: [
      {
        id: 'attack',
        motion: 'attack',
        label: '重い一発',
        sublabel: 'PUNCH',
        damage: 10,
        active: 0.34,
        duration: 0.72,
        reach: 1.08,
        triggerRange: 1.02,
        weight: 0.25,
        knockback: 0.3,
      },
      {
        id: 'kick',
        motion: 'enemy-kick',
        label: '蹴り',
        sublabel: 'KICK',
        damage: 12,
        active: 0.42,
        duration: 0.86,
        reach: 1.2,
        triggerRange: 1.02,
        weight: 0.2,
        knockback: 0.38,
      },
      {
        id: 'combo',
        motion: 'enemy-rush',
        label: '連撃',
        sublabel: 'RUSH',
        damage: 7,
        active: 0.3,
        duration: 1.04,
        reach: 1.1,
        triggerRange: 1.02,
        weight: 0.2,
        knockback: 0.18,
        second: { active: 0.58, damage: 11, knockback: 0.46 },
      },
      {
        id: 'headlock',
        motion: 'enemy-headlock',
        label: 'ヘッドロック',
        sublabel: 'HEADLOCK',
        // The grab itself deals no damage: the hold ticks and the follow-up slam do.
        damage: 0,
        active: 0.34,
        duration: 0.56,
        reach: 1.04,
        triggerRange: 1.02,
        weight: 0.25,
        knockback: 0,
        hold: {
          motion: 'enemy-headlock-hold',
          duration: 1.3,
          tickDamage: 5,
          tickInterval: 0.4,
          escapePresses: 8,
          escapeStun: 0.5,
          finish: 'headlock-finish',
          anchor: { left: 0.125, forward: 0.698 },
        },
      },
      {
        id: 'heavy',
        motion: 'enemy-sweep',
        label: '大振り',
        sublabel: 'SWEEP',
        damage: 16,
        active: 0.48,
        duration: 0.96,
        reach: 1.24,
        triggerRange: 1.02,
        weight: 0.1,
        knockback: 0.48,
      },
      {
        // Follow-up of the headlock hold only: weight 0 keeps it out of the AI pool.
        id: 'headlock-finish',
        motion: 'enemy-headlock-finish',
        label: '投げ落とし',
        sublabel: 'SLAM',
        damage: 14,
        active: 0.46,
        duration: 1.06,
        reach: 1.24,
        triggerRange: 0,
        weight: 0,
        knockback: 0.55,
        knockdown: true,
      },
    ],
    cooldownMin: 0.9,
    cooldownMax: 1.45,
    hurtTime: 0.28,
    recoverCooldown: 0.5,
    downTime: 1.1,
    getupTime: 0.66,
    defeatTime: 1.6,
    scale: 1.12,
    halfWidth: 0.28,
  },
};

/** Hold definition for an enemy's grab or its finish follow-up (e.g. armhold / armhold-finish). */
export function findHoldDef(kind: EnemyKind, attackId: EnemyAttackId | null): EnemyHoldDef | undefined {
  const attacks = ENEMIES[kind].attacks;
  const active = attacks.find((move) => move.id === attackId);
  if (active?.hold) return active.hold;
  return attacks.find((move) => move.hold?.finish === attackId)?.hold;
}

export interface WaveDef {
  id: string;
  triggerX: number;
  arenaLeft: number;
  arenaRight: number;
  boss: boolean;
  enemies: Array<{ kind: EnemyKind; x: number }>;
}

export const WAVES: WaveDef[] = [
  {
    id: 'riverside-1',
    triggerX: 2.5,
    arenaLeft: 0,
    arenaRight: 8,
    boss: false,
    enemies: [
      { kind: 'grunt', x: 9.2 },
      { kind: 'grunt', x: 10.8 },
    ],
  },
  {
    id: 'riverside-2',
    triggerX: 10.0,
    arenaLeft: 7.2,
    arenaRight: 16,
    boss: false,
    enemies: [
      { kind: 'grunt', x: 17.2 },
      { kind: 'grunt', x: 18.8 },
      { kind: 'grunt', x: 20.3 },
    ],
  },
  {
    id: 'riverside-boss',
    triggerX: 18.0,
    arenaLeft: 15.2,
    arenaRight: 24,
    boss: true,
    enemies: [{ kind: 'boss', x: 25.2 }],
  },
];

export const STAGE = {
  minX: 0,
  maxX: 24,
  startX: 0.8,
  playerSpeed: 1.9,
  playerMaxHp: 100,
  invulnTime: 0.9,
  hurtTime: 0.38,
  /** How long the in-place gut-stagger reaction lasts between multi-hit knees. */
  gutStaggerTime: 0.8,
  /** Non-lethal knockdown: seconds on the ground before rising (matches the down reaction). */
  playerDownTime: 1.0,
  /** Seconds spent rising after a non-lethal knockdown (matches the getup reaction). */
  playerGetupTime: 0.7,
  playerKnockback: 0.3,
  /** Minimum gap kept between two living enemies that are not downed. */
  enemySpacing: 0.78,
  /** Camera view half-width used for clamping the camera. */
  cameraMinX: 2.2,
  cameraMaxX: 23.0,
} as const;
