import { defineMotion, type EasingName, type Keyframe, type Motion } from '../character/animation';
import { d, pose, type JointName, type Pose, type Vec3 } from '../character/poses';

type Overrides = Partial<Record<JointName, Vec3>>;

/**
 * Delinquent base stance: slouched shoulders, loose wide stance, fists hanging low.
 * Shares the character rig (faces +Z, right side -X, Euler XYZ).
 */
const BASE: Pose = pose(
  {
    hips: d(0, 0, 0),
    spine: d(2, 0, 0),
    chest: d(4, 0, 0),
    neck: d(-2, 0, 0),
    head: d(-3, 0, 0),
    armR: d(-15, 0, 16),
    forearmR: d(-62, 0, 0),
    handR: d(0, 0, 0),
    armL: d(-28, 0, 18),
    forearmL: d(-78, 0, 0),
    handL: d(0, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(15, 0, 0),
    footR: d(-29, 0, 0),
    legL: d(-12, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-30, 0, 0),
  },
  [0, -0.06, 0],
);

function v(overrides: Overrides = {}, hipsPos?: Vec3): Pose {
  return { joints: { ...BASE.joints, ...overrides }, hipsPos: hipsPos ?? BASE.hipsPos };
}

function k(time: number, value: Pose, easing?: EasingName): Keyframe {
  return easing ? { time, pose: value, easing } : { time, pose: value };
}

// ------------------------------------------------------------------ idle (loose bounce, 2.8s loop)
const IDLE_BOB = v(
  {
    spine: d(3, 0, 0),
    chest: d(6, 0, 0),
    head: d(-3, 0, 0),
    armR: d(-13, 0, 17),
    forearmR: d(-60, 0, 0),
    armL: d(-26, 0, 19),
    forearmL: d(-75, 0, 0),
    legL: d(-12, 0, 10),
    shinL: d(45, 0, 0),
    footL: d(-33, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(16, 0, 0),
    footR: d(-30, 0, 0),
  },
  [0, -0.073, 0],
);

const IDLE_SWAY = v(
  {
    spine: d(2.5, 0, 2),
    chest: d(5, 0, 3),
    head: d(-4, 3, -2),
    armR: d(-14, 0, 18),
    armL: d(-27, 0, 19),
    legL: d(-12, 0, 10),
    shinL: d(43, 0, 0),
    footL: d(-31, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(15, 0, 0),
    footR: d(-29, 0, 0),
  },
  [0.006, -0.066, 0],
);

const ENEMY_IDLE = defineMotion({
  id: 'idle',
  label: '待機',
  sublabel: 'IDLE',
  duration: 2.8,
  loop: true,
  keys: [
    k(0, BASE, 'easeInOutSine'),
    k(0.7, IDLE_BOB, 'easeInOutSine'),
    k(1.4, BASE, 'easeInOutSine'),
    k(2.1, IDLE_SWAY, 'easeInOutSine'),
    k(2.8, BASE),
  ],
});

// ------------------------------------------------------------------ walk (swagger in place, 0.76s loop)
const WALK_LIFT_L = v(
  {
    hips: d(0, 4, 0),
    spine: d(7, 0, -2),
    chest: d(11, -4, -3),
    neck: d(-5, 4, 0),
    head: d(-8, 4, 0),
    legL: d(-34, 0, 10),
    shinL: d(50, 0, 0),
    footL: d(-6, 0, 0),
    legR: d(0, 0, -8),
    shinR: d(8, 0, 0),
    footR: d(-8, 0, 0),
    armR: d(-10, 0, 14),
    forearmR: d(-56, 0, 0),
    armL: d(-34, 0, 18),
    forearmL: d(-82, 0, 0),
  },
  [-0.025, -0.012, 0],
);

const WALK_LIFT_R = v(
  {
    hips: d(0, -4, 0),
    spine: d(7, 0, 2),
    chest: d(11, 4, 3),
    neck: d(-5, -4, 0),
    head: d(-8, -4, 0),
    legR: d(-34, 0, -10),
    shinR: d(50, 0, 0),
    footR: d(-6, 0, 0),
    legL: d(0, 0, 8),
    shinL: d(8, 0, 0),
    footL: d(-8, 0, 0),
    armR: d(-22, 0, 16),
    forearmR: d(-66, 0, 0),
    armL: d(-24, 0, 18),
    forearmL: d(-72, 0, 0),
  },
  [0.025, -0.012, 0],
);

const WALK_CONTACT_A = v(
  {
    legL: d(-14, 0, 10),
    shinL: d(40, 0, 0),
    footL: d(-26, 0, 0),
    legR: d(10, 0, -10),
    shinR: d(24, 0, 0),
    footR: d(-21, 0, 0),
  },
  [0, -0.05, 0],
);
const WALK_CONTACT_B = v(
  {
    chest: d(11, 2, 2),
    legL: d(-14, 0, 10),
    shinL: d(40, 0, 0),
    footL: d(-26, 0, 0),
    legR: d(10, 0, -10),
    shinR: d(24, 0, 0),
    footR: d(-21, 0, 0),
  },
  [0, -0.05, 0],
);

const ENEMY_WALK = defineMotion({
  id: 'walk',
  label: '歩き',
  sublabel: 'WALK',
  duration: 0.76,
  loop: true,
  keys: [
    k(0, WALK_LIFT_L, 'easeInOutSine'),
    k(0.18, WALK_CONTACT_A, 'easeInOutSine'),
    k(0.38, WALK_LIFT_R, 'easeInOutSine'),
    k(0.56, WALK_CONTACT_B, 'easeInOutSine'),
    k(0.76, WALK_LIFT_L),
  ],
});

// ------------------------------------------------------------------ attack (telegraphed right lunge punch, 0.72s, strike at 0.34s)
const ATTACK_WINDUP = v(
  {
    hips: d(0, -12, 0),
    spine: d(5, -7, 0),
    chest: d(8, -11, 0),
    neck: d(-4, 10, 0),
    head: d(-6, 24, 0),
    armR: d(30, 0, -8),
    forearmR: d(-74, 0, 0),
    armL: d(-42, 0, 16),
    forearmL: d(-76, 0, 0),
    legL: d(-18, 0, 9),
    shinL: d(43, 0, 0),
    footL: d(-25, 0, 0),
    legR: d(12, 0, -10),
    shinR: d(20, 0, 0),
    footR: d(-17, 0, 0),
  },
  [-0.03, -0.055, -0.02],
);

const ATTACK_STRIKE = v(
  {
    hips: d(0, 26, 0),
    spine: d(6, 14, 0),
    chest: d(10, 18, 0),
    neck: d(-2, -20, 0),
    head: d(-4, -38, 0),
    armR: d(-86, 0, -56),
    forearmR: d(-6, 0, 0),
    armL: d(22, 0, 12),
    forearmL: d(-70, 0, 0),
    legL: d(-20, 0, 9),
    shinL: d(43, 0, 0),
    footL: d(-23, 0, 0),
    legR: d(24, 0, -8),
    shinR: d(8, 0, 0),
    footR: d(2, 0, 0),
  },
  [0.035, -0.055, 0.06],
);

// Follow-through: the punch drives a touch further before settling.
const ATTACK_FOLLOW: Pose = {
  joints: {
    ...ATTACK_STRIKE.joints,
    hips: d(0, 28, 0),
    chest: d(11, 19, 0),
    armR: d(-90, 0, -58),
    forearmR: d(-3, 0, 0),
  },
  hipsPos: [0.048, -0.058, 0.075],
};

const ATTACK_HOLD: Pose = {
  joints: {
    ...ATTACK_STRIKE.joints,
    chest: d(11, 19, 0),
    armR: d(-88, 0, -56),
  },
  hipsPos: [0.046, -0.058, 0.072],
};

const ENEMY_ATTACK = defineMotion({
  id: 'attack',
  label: '攻撃',
  sublabel: 'ATTACK',
  duration: 0.72,
  loop: false,
  keys: [
    k(0, BASE, 'easeInOutSine'),
    k(0.2, ATTACK_WINDUP, 'easeInOutSine'),
    k(0.34, ATTACK_STRIKE, 'easeInOutSine'),
    k(0.41, ATTACK_FOLLOW, 'easeInOutSine'),
    k(0.48, ATTACK_HOLD, 'easeInOutSine'),
    k(0.72, BASE),
  ],
});

// ------------------------------------------------------------------ enemy-kick (sloppy front kick, 0.86s, strike at 0.42s)
const KICK_WINDUP = v(
  {
    hips: d(0, -4, 0),
    spine: d(-2, 2, 0),
    chest: d(-3, 3, 0),
    neck: d(-2, 0, 0),
    head: d(-3, 0, 0),
    armR: d(-8, 0, 26),
    forearmR: d(-66, 0, 0),
    armL: d(-38, 0, 20),
    forearmL: d(-72, 0, 0),
    legL: d(-12, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(-52, 0, -6),
    shinR: d(92, 0, 0),
    footR: d(8, 0, 0),
  },
  [-0.015, -0.058, -0.012],
);

const KICK_LIFT = v(
  {
    hips: d(0, -1, 0),
    spine: d(0, 1, 0),
    chest: d(1, 2, 0),
    neck: d(-2, -2, 0),
    head: d(-3, -3, 0),
    armR: d(4, 0, 24),
    forearmR: d(-64, 0, 0),
    armL: d(-30, 0, 22),
    forearmL: d(-78, 0, 0),
    legL: d(-12, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(-26, 0, -5),
    shinR: d(68, 0, 0),
    footR: d(-18, 0, 0),
  },
  [-0.006, -0.06, -0.004],
);

const KICK_STRIKE = v(
  {
    hips: d(0, 6, 0),
    spine: d(2, 3, 0),
    chest: d(4, 4, 0),
    neck: d(-2, -4, 0),
    head: d(-4, -6, 0),
    armR: d(18, 0, 20),
    forearmR: d(-62, 0, 0),
    armL: d(-22, 0, 26),
    forearmL: d(-84, 0, 0),
    legL: d(-14, 0, 10),
    shinL: d(44, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(-78, 0, -2),
    shinR: d(8, 0, 0),
    footR: d(38, 0, 0),
  },
  [0.02, -0.054, 0.025],
);

const KICK_FOLLOW = v(
  {
    hips: d(0, 8, 0),
    spine: d(3, 3, 0),
    chest: d(5, 4, 0),
    neck: d(-2, -4, 0),
    head: d(-4, -6, 0),
    armR: d(22, 0, 18),
    forearmR: d(-60, 0, 0),
    armL: d(-20, 0, 28),
    forearmL: d(-86, 0, 0),
    legL: d(-14, 0, 10),
    shinL: d(44, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(-86, 0, -2),
    shinR: d(3, 0, 0),
    footR: d(42, 0, 0),
  },
  [0.028, -0.056, 0.038],
);

const KICK_RETRACT = v(
  {
    hips: d(0, 2, 0),
    spine: d(2, 1, 0),
    chest: d(3, 2, 0),
    neck: d(-2, -1, 0),
    head: d(-3, -2, 0),
    armR: d(4, 0, 22),
    forearmR: d(-64, 0, 0),
    armL: d(-26, 0, 22),
    forearmL: d(-80, 0, 0),
    legL: d(-12, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(-48, 0, -6),
    shinR: d(86, 0, 0),
    footR: d(14, 0, 0),
  },
  [0.008, -0.058, 0.006],
);

const KICK_PLANT = v(
  {
    hips: d(0, 0, 0),
    spine: d(2, 0, 0),
    chest: d(5, 0, 0),
    neck: d(-2, 0, 0),
    head: d(-3, 0, 0),
    armR: d(-14, 0, 17),
    forearmR: d(-62, 0, 0),
    armL: d(-27, 0, 19),
    forearmL: d(-76, 0, 0),
    legL: d(-13, 0, 10),
    shinL: d(43, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(18, 0, 0),
    footR: d(-26, 0, 0),
  },
  [0, -0.064, 0.004],
);

const ENEMY_KICK = defineMotion({
  id: 'enemy-kick',
  label: '蹴り',
  sublabel: 'KICK',
  duration: 0.86,
  loop: false,
  keys: [
    k(0, BASE, 'easeInOutSine'),
    k(0.2, KICK_WINDUP, 'easeInOutSine'),
    k(0.3, KICK_LIFT, 'easeInOutSine'),
    k(0.42, KICK_STRIKE, 'easeInOutSine'),
    k(0.5, KICK_FOLLOW, 'easeInOutSine'),
    k(0.6, KICK_RETRACT, 'easeInOutSine'),
    k(0.72, KICK_PLANT, 'easeInOutSine'),
    k(0.86, BASE),
  ],
});

// ------------------------------------------------------------------ enemy-sweep (boss heavy haymaker, 0.96s, strike at 0.48s)
const SWEEP_WINDUP = v(
  {
    hips: d(0, -20, 0),
    spine: d(2, -9, -2),
    chest: d(3, -14, -3),
    neck: d(-2, 10, 0),
    head: d(-4, 20, 0),
    armR: d(26, 0, -22),
    forearmR: d(-88, 0, 0),
    armL: d(-46, 0, 18),
    forearmL: d(-66, 0, 0),
    legR: d(16, 0, -10),
    shinR: d(24, 0, 0),
    footR: d(-40, 0, 0),
    legL: d(-16, 0, 10),
    shinL: d(44, 0, 0),
    footL: d(-28, 0, 0),
  },
  [-0.035, -0.07, -0.03],
);

const SWEEP_CHARGE = v(
  {
    hips: d(0, -24, 0),
    spine: d(2, -10, -2),
    chest: d(3, -16, -3),
    neck: d(-2, 12, 0),
    head: d(-4, 24, 0),
    armR: d(32, 0, -26),
    forearmR: d(-92, 0, 0),
    armL: d(-48, 0, 20),
    forearmL: d(-64, 0, 0),
    legR: d(16, 0, -10),
    shinR: d(24, 0, 0),
    footR: d(-40, 0, 0),
    legL: d(-18, 0, 10),
    shinL: d(46, 0, 0),
    footL: d(-28, 0, 0),
  },
  [-0.04, -0.074, -0.036],
);

const SWEEP_STRIKE = v(
  {
    hips: d(0, 30, 0),
    spine: d(6, 16, 0),
    chest: d(10, 20, 0),
    neck: d(-2, -14, 0),
    head: d(-4, -26, 0),
    armR: d(-70, 0, -64),
    forearmR: d(-10, 0, 0),
    armL: d(24, 0, 14),
    forearmL: d(-72, 0, 0),
    legL: d(-18, 0, 9),
    shinL: d(42, 0, 0),
    footL: d(-24, 0, 0),
    legR: d(24, 0, -8),
    shinR: d(10, 0, 0),
    footR: d(-30, 0, 0),
  },
  [0.04, -0.062, 0.055],
);

const SWEEP_FOLLOW = v(
  {
    hips: d(0, 32, 0),
    spine: d(7, 16, 0),
    chest: d(11, 21, 0),
    neck: d(-2, -14, 0),
    head: d(-4, -26, 0),
    armR: d(-78, 0, -70),
    forearmR: d(-8, 0, 0),
    armL: d(26, 0, 12),
    forearmL: d(-70, 0, 0),
    legL: d(-18, 0, 9),
    shinL: d(42, 0, 0),
    footL: d(-24, 0, 0),
    legR: d(24, 0, -8),
    shinR: d(8, 0, 0),
    footR: d(-28, 0, 0),
  },
  [0.05, -0.064, 0.065],
);

const SWEEP_RETRACT = v(
  {
    hips: d(0, 10, 0),
    spine: d(4, 5, 0),
    chest: d(6, 7, 0),
    neck: d(-2, -4, 0),
    head: d(-3, -8, 0),
    armR: d(-20, 0, -10),
    forearmR: d(-66, 0, 0),
    armL: d(-24, 0, 18),
    forearmL: d(-78, 0, 0),
    legL: d(-14, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(16, 0, -10),
    shinR: d(20, 0, 0),
    footR: d(-30, 0, 0),
  },
  [0.015, -0.062, 0.015],
);

const SWEEP_SETTLE = v(
  {
    hips: d(0, 0, 0),
    spine: d(2, 0, 0),
    chest: d(5, 0, 0),
    neck: d(-2, 0, 0),
    head: d(-3, 0, 0),
    armR: d(-14, 0, 17),
    forearmR: d(-62, 0, 0),
    armL: d(-27, 0, 19),
    forearmL: d(-76, 0, 0),
    legL: d(-13, 0, 10),
    shinL: d(43, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(18, 0, 0),
    footR: d(-26, 0, 0),
  },
  [0, -0.064, 0],
);

const ENEMY_SWEEP = defineMotion({
  id: 'enemy-sweep',
  label: '大振り',
  sublabel: 'SWEEP',
  duration: 0.96,
  loop: false,
  keys: [
    k(0, BASE, 'easeInOutSine'),
    k(0.26, SWEEP_WINDUP, 'easeInOutSine'),
    k(0.36, SWEEP_CHARGE, 'easeInOutSine'),
    k(0.48, SWEEP_STRIKE, 'easeInOutQuad'),
    k(0.57, SWEEP_FOLLOW, 'easeInOutSine'),
    k(0.7, SWEEP_RETRACT, 'easeInOutSine'),
    k(0.84, SWEEP_SETTLE, 'easeInOutSine'),
    k(0.96, BASE),
  ],
});

// ------------------------------------------------------------------ enemy-rush (boss 2-hit combo: left jab -> right cross, 1.04s; hits at 0.30s and 0.58s)
const RUSH_JAB_LOAD = v(
  {
    hips: d(0, 4, 0),
    spine: d(2, 2, 0),
    chest: d(3, 3, 0),
    neck: d(-2, 0, 0),
    head: d(-3, 0, 0),
    armL: d(-40, 4, 14),
    forearmL: d(-96, 0, 4),
    armR: d(4, 0, 22),
    forearmR: d(-70, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(15, 0, 0),
    footR: d(-29, 0, 0),
    legL: d(-12, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-30, 0, 0),
  },
  [-0.02, -0.06, -0.006],
);

const RUSH_JAB = v(
  {
    hips: d(0, 10, 0),
    spine: d(4, 5, 0),
    chest: d(7, 8, 0),
    neck: d(-2, -6, 0),
    head: d(-3, -10, 0),
    armL: d(-88, 6, 6),
    forearmL: d(-6, 0, 4),
    armR: d(8, 0, 20),
    forearmR: d(-72, 0, 0),
    legL: d(-16, 0, 9),
    shinL: d(43, 0, 0),
    footL: d(-27, 0, 0),
    legR: d(16, 0, -9),
    shinR: d(16, 0, 0),
    footR: d(-20, 0, 0),
  },
  [0.01, -0.058, 0.03],
);

const RUSH_RECOIL = v(
  {
    hips: d(0, -14, 0),
    spine: d(2, -6, 0),
    chest: d(4, -10, 0),
    neck: d(-2, 6, 0),
    head: d(-4, 12, 0),
    armL: d(-34, 4, 16),
    forearmL: d(-84, 0, 4),
    armR: d(26, 0, -18),
    forearmR: d(-84, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(16, 0, 0),
    footR: d(-30, 0, 0),
    legL: d(-12, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-30, 0, 0),
  },
  [-0.03, -0.062, -0.01],
);

const RUSH_CROSS = v(
  {
    hips: d(0, 24, 0),
    spine: d(5, 12, 0),
    chest: d(8, 16, 0),
    neck: d(-2, -14, 0),
    head: d(-4, -26, 0),
    armR: d(-88, 0, -30),
    forearmR: d(-6, 0, 0),
    armL: d(10, 0, 14),
    forearmL: d(-74, 0, 0),
    legL: d(-18, 0, 9),
    shinL: d(44, 0, 0),
    footL: d(-26, 0, 0),
    legR: d(22, 0, -8),
    shinR: d(10, 0, 0),
    footR: d(-30, 0, 0),
  },
  [0.03, -0.058, 0.05],
);

const RUSH_CROSS_FOLLOW = v(
  {
    hips: d(0, 26, 0),
    spine: d(6, 12, 0),
    chest: d(9, 17, 0),
    neck: d(-2, -14, 0),
    head: d(-4, -26, 0),
    armR: d(-92, 0, -34),
    forearmR: d(-4, 0, 0),
    armL: d(14, 0, 14),
    forearmL: d(-72, 0, 0),
    legL: d(-18, 0, 9),
    shinL: d(44, 0, 0),
    footL: d(-26, 0, 0),
    legR: d(22, 0, -8),
    shinR: d(12, 0, 0),
    footR: d(-30, 0, 0),
  },
  [0.04, -0.06, 0.06],
);

const RUSH_RETRACT = v(
  {
    hips: d(0, 6, 0),
    spine: d(3, 2, 0),
    chest: d(5, 2, 0),
    neck: d(-2, -2, 0),
    head: d(-3, -4, 0),
    armR: d(-24, 0, 4),
    forearmR: d(-66, 0, 0),
    armL: d(-20, 0, 18),
    forearmL: d(-78, 0, 0),
    legL: d(-14, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(16, 0, -10),
    shinR: d(18, 0, 0),
    footR: d(-28, 0, 0),
  },
  [0.012, -0.062, 0.012],
);

const RUSH_SETTLE = v(
  {
    hips: d(0, 0, 0),
    spine: d(2, 0, 0),
    chest: d(5, 0, 0),
    neck: d(-2, 0, 0),
    head: d(-3, 0, 0),
    armR: d(-14, 0, 17),
    forearmR: d(-62, 0, 0),
    armL: d(-27, 0, 19),
    forearmL: d(-76, 0, 0),
    legL: d(-13, 0, 10),
    shinL: d(43, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(18, 0, 0),
    footR: d(-26, 0, 0),
  },
  [0, -0.064, 0],
);

const ENEMY_RUSH = defineMotion({
  id: 'enemy-rush',
  label: '連撃',
  sublabel: 'RUSH',
  duration: 1.04,
  loop: false,
  keys: [
    k(0, BASE, 'easeInOutSine'),
    k(0.14, RUSH_JAB_LOAD, 'easeInOutSine'),
    k(0.30, RUSH_JAB, 'easeInQuad'),
    k(0.44, RUSH_RECOIL, 'easeInOutSine'),
    k(0.58, RUSH_CROSS, 'easeInQuad'),
    k(0.66, RUSH_CROSS_FOLLOW, 'easeInOutSine'),
    k(0.80, RUSH_RETRACT, 'easeInOutSine'),
    k(0.92, RUSH_SETTLE, 'easeInOutSine'),
    k(1.04, BASE),
  ],
});

// ------------------------------------------------------------------ hurt (flinch, 0.34s)
const HURT_RECOIL = v(
  {
    spine: d(-5, 0, 0),
    chest: d(-9, 0, 0),
    neck: d(-2, 0, 0),
    head: d(-13, 0, 0),
    armR: d(-10, 0, 30),
    forearmR: d(-50, 0, 0),
    armL: d(-20, 0, 34),
    forearmL: d(-62, 0, 0),
    legL: d(-20, 0, 9),
    shinL: d(44, 0, 0),
    footL: d(-24, 0, 0),
    legR: d(16, 0, -10),
    shinR: d(18, 0, 0),
    footR: d(-18, 0, 0),
  },
  [0, -0.058, -0.04],
);
const HURT_SETTLE = v(
  {
    spine: d(4, 0, 0),
    chest: d(6, 0, 0),
    head: d(-4, 0, 0),
    armR: d(-14, 0, 18),
    armL: d(-26, 0, 20),
    legL: d(-14, 0, 9),
    shinL: d(42, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(15, 0, -10),
    shinR: d(22, 0, 0),
    footR: d(-16, 0, 0),
  },
  [0, -0.062, -0.01],
);

const ENEMY_HURT = defineMotion({
  id: 'hurt',
  label: '被弾',
  sublabel: 'HURT',
  duration: 0.34,
  loop: false,
  keys: [
    k(0, BASE, 'easeOutQuad'),
    k(0.07, HURT_RECOIL, 'easeInOutSine'),
    k(0.2, HURT_SETTLE, 'easeInOutSine'),
    k(0.34, BASE),
  ],
});

// ------------------------------------------------------------------ down (falls onto the back, 0.95s)
const DOWN_STAGGER = v(
  {
    hips: d(-14, -6, 0),
    spine: d(-6, -4, 0),
    chest: d(-8, -5, 0),
    neck: d(-3, 6, 0),
    head: d(-10, 14, 0),
    armL: d(-45, 8, 34),
    forearmL: d(-44, 0, 0),
    armR: d(-24, -8, -30),
    forearmR: d(-40, 0, 0),
    legL: d(-4, 0, 10),
    shinL: d(46, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(38, 0, -12),
    shinR: d(20, 0, 0),
    footR: d(-16, 0, 0),
  },
  [0, -0.075, -0.045],
);

const DOWN_SIT = v(
  {
    hips: d(-34, -6, 0),
    spine: d(-4, -4, 0),
    chest: d(-4, -5, 0),
    neck: d(-2, 6, 0),
    head: d(-6, 14, 0),
    armL: d(-32, 8, 50),
    forearmL: d(-38, 0, 0),
    armR: d(-18, -8, -44),
    forearmR: d(-34, 0, 0),
    legL: d(-10, 0, 10),
    shinL: d(80, 0, 0),
    footL: d(-36, 0, 0),
    legR: d(24, 0, -12),
    shinR: d(68, 0, 0),
    footR: d(-58, 0, 0),
  },
  [0, -0.2, -0.07],
);

const DOWN_GROUND = v(
  {
    hips: d(-52, -6, 0),
    spine: d(-3, -4, 0),
    chest: d(-3, -5, 0),
    neck: d(-2, 6, 0),
    head: d(-6, 14, 0),
    armL: d(-26, 8, 58),
    forearmL: d(-36, 0, 0),
    armR: d(-16, -8, -50),
    forearmR: d(-32, 0, 0),
    legL: d(-16, 0, 10),
    shinL: d(113, 0, 0),
    footL: d(-45, 0, 0),
    legR: d(6, 0, -12),
    shinR: d(114, 0, 0),
    footR: d(-68, 0, 0),
  },
  [0, -0.38, -0.085],
);

const DOWN_KICK = v(
  {
    hips: d(-66, -6, 0),
    spine: d(-2, -4, 0),
    chest: d(-2, -5, 0),
    neck: d(-2, 6, 0),
    head: d(-6, 14, 0),
    armL: d(-22, 8, 60),
    forearmL: d(-35, 0, 0),
    armR: d(-14, -8, -54),
    forearmR: d(-31, 0, 0),
    legL: d(-54, 0, 10),
    shinL: d(70, 0, 0),
    footL: d(15, 0, 0),
    legR: d(-29, 0, -12),
    shinR: d(140, 0, 0),
    footR: d(-25, 0, 0),
  },
  [0, -0.46, -0.095],
);

const DOWN_AIR = v(
  {
    hips: d(-78, -6, 0),
    spine: d(-1, -4, 0),
    chest: d(-1, -5, 0),
    neck: d(-2, 6, 0),
    head: d(-6, 14, 0),
    armL: d(-18, 8, 64),
    forearmL: d(-34, 0, 0),
    armR: d(-12, -8, -58),
    forearmR: d(-30, 0, 0),
    legL: d(-44, 0, 10),
    shinL: d(77, 0, 0),
    footL: d(45, 0, 0),
    legR: d(-47, 0, -12),
    shinR: d(85, 0, 0),
    footR: d(15, 0, 0),
  },
  [0, -0.58, -0.105],
);

const DOWN_LIE = v(
  {
    hips: d(-86, -5, 0),
    spine: d(2, -4, 0),
    chest: d(2, -6, 0),
    neck: d(-8, 6, 0),
    head: d(-14, 8, 0),
    armL: d(-8, 24, 72),
    forearmL: d(-20, 0, 0),
    armR: d(-6, -22, -66),
    forearmR: d(-18, 0, 0),
    legL: d(-42, 0, 10),
    shinL: d(104, 0, 0),
    footL: d(24, 0, 0),
    legR: d(-22, 0, -12),
    shinR: d(56, 0, 0),
    footR: d(52, 0, 0),
  },
  [0, -0.705, -0.12],
);

const DOWN_BOUNCE: Pose = {
  joints: {
    ...DOWN_LIE.joints,
    armL: d(-11, 24, 82),
    armR: d(-9, -22, -74),
    legL: d(-45, 0, 12),
    shinL: d(98, 0, 0),
  },
  hipsPos: [0, -0.688, -0.12],
};

const ENEMY_DOWN = defineMotion({
  id: 'down',
  label: 'ダウン',
  sublabel: 'DOWN',
  duration: 0.95,
  loop: false,
  keys: [
    k(0, BASE, 'easeInOutSine'),
    k(0.10, DOWN_STAGGER, 'easeInQuad'),
    k(0.22, DOWN_SIT, 'easeInQuad'),
    k(0.32, DOWN_GROUND, 'easeInOutSine'),
    k(0.40, DOWN_KICK, 'easeInOutSine'),
    k(0.50, DOWN_AIR, 'easeInOutSine'),
    k(0.59, DOWN_LIE, 'easeOutQuad'),
    k(0.66, DOWN_BOUNCE, 'easeInOutSine'),
    k(0.75, DOWN_LIE, 'easeInOutSine'),
    k(0.95, DOWN_LIE),
  ],
});
// ------------------------------------------------------------------ getup (back to feet, 0.66s)
// Same hands-planted push as the player: roll to the side, plant both palms,
// straighten the arms to lift the torso, tuck a knee under, then stand.
const GETUP_ROLL = pose(
  {
    hips: d(-46, -4, 34),
    spine: d(5, -3, 7),
    chest: d(6, -4, 9),
    neck: d(-4, 5, 5),
    head: d(-8, 12, 5),
    armR: d(-52, -6, -24),
    forearmR: d(-14, 0, 0),
    handR: d(46, 0, 0),
    armL: d(-30, 10, 30),
    forearmL: d(-26, 0, 0),
    handL: d(34, 0, 0),
    legR: d(-32, 0, -12),
    shinR: d(72, 0, 0),
    footR: d(-18, 0, 0),
    legL: d(-48, 0, 12),
    shinL: d(94, 0, 0),
    footL: d(14, 0, 0),
  },
  [0, -0.62, -0.1],
);

const GETUP_PLANT = pose(
  {
    hips: d(82, 0, 4),
    spine: d(3, 0, 0),
    chest: d(4, 0, 0),
    neck: d(-4, 0, 0),
    head: d(-8, 0, 0),
    armR: d(-84, -4, -13),
    forearmR: d(-28, 0, 0),
    handR: d(90, 0, 0),
    armL: d(-84, 4, 13),
    forearmL: d(-28, 0, 0),
    handL: d(90, 0, 0),
    legR: d(-82, 0, -8),
    shinR: d(82, 0, 0),
    footR: d(0, 0, 0),
    legL: d(-82, 0, 8),
    shinL: d(82, 0, 0),
    footL: d(0, 0, 0),
  },
  [0, -0.53, 0.02],
);

const GETUP_PUSH = pose(
  {
    hips: d(70, 0, 3),
    spine: d(5, 0, 0),
    chest: d(6, 0, 0),
    neck: d(-4, 0, 0),
    head: d(-8, 0, 0),
    armR: d(-88, -4, -13),
    forearmR: d(0, 0, 0),
    handR: d(90, 0, 0),
    armL: d(-88, 4, 13),
    forearmL: d(0, 0, 0),
    handL: d(90, 0, 0),
    legR: d(-72, 0, -8),
    shinR: d(74, 0, 0),
    footR: d(-2, 0, 0),
    legL: d(-72, 0, 8),
    shinL: d(74, 0, 0),
    footL: d(-2, 0, 0),
  },
  [0, -0.46, 0.02],
);

const GETUP_CROUCH = v(
  {
    hips: d(-8, -8, 0),
    spine: d(12, -4, 0),
    chest: d(10, -6, 0),
    neck: d(-4, 10, 0),
    head: d(-6, 18, 0),
    armL: d(-24, 8, 14),
    forearmL: d(-56, 0, 4),
    armR: d(-16, -6, -16),
    forearmR: d(-60, 0, 4),
    legL: d(-66, 0, 8),
    shinL: d(80, 0, 0),
    footL: d(-14, 0, 0),
    legR: d(12, 0, -12),
    shinR: d(84, 0, 0),
    footR: d(-48, 0, 0),
  },
  [0.01, -0.32, -0.02],
);

const ENEMY_GETUP = defineMotion({
  id: 'getup',
  label: '起き上がり',
  sublabel: 'GETUP',
  duration: 0.66,
  loop: false,
  keys: [
    k(0, DOWN_LIE, 'easeInOutSine'),
    k(0.13, GETUP_ROLL, 'easeInOutSine'),
    k(0.25, GETUP_PLANT, 'easeInOutSine'),
    k(0.38, GETUP_PUSH, 'easeInOutSine'),
    k(0.53, GETUP_CROUCH, 'easeInOutSine'),
    k(0.66, BASE),
  ],
});

// ------------------------------------------------------------------ enemy-headlock (boss grab, 0.56s, pin at 0.34s)
// The boss turns side-on and swings his left (camera-side) arm around the
// player's neck. At 0.34s the pose reaches the clamp; if the grab connects the
// game switches to enemy-headlock-hold from there (the hold loop starts on the
// same clamp pose), otherwise the arm settles and he recovers.
const HEADLOCK_TORSO = {
  hips: d(0, -14, 0),
  spine: d(12, -8, 0),
  chest: d(14, -14, 0),
  neck: d(-4, 8, 0),
  head: d(8, 14, 0),
  armR: d(-38, -6, -20),
  forearmR: d(-112, 0, 0),
  handR: d(0, 0, 0),
  legL: d(-30, 0, 10),
  shinL: d(48, 0, 0),
  footL: d(-18, 0, 0),
  legR: d(18, 0, -10),
  shinR: d(22, 0, 0),
  footR: d(-40, 0, 0),
};
const HEADLOCK_ARM = {
  armL: d(-21, -17, 57),
  forearmL: d(-125, 0, -17),
  handL: d(0, 0, 0),
};
// Clamp pose (arm crook around the player's neck, hand across the far side).
const HEADLOCK_CLAMP: Pose = v({ ...HEADLOCK_TORSO, ...HEADLOCK_ARM }, [0, -0.12, 0.06]);
// Squeeze beat: chest drops, forearm tightens across the throat.
const HEADLOCK_SQUEEZE: Pose = v(
  {
    ...HEADLOCK_TORSO,
    spine: d(14, -8, 0),
    chest: d(16, -14, 0),
    head: d(11, 14, 0),
    armL: d(-24, -17, 58),
    forearmL: d(-129, 0, -17),
    legL: d(-32, 0, 10),
    shinL: d(52, 0, 0),
    footL: d(-20, 0, 0),
  },
  [0, -0.128, 0.06],
);
// Shake beat: torso rocks the victim the other way.
const HEADLOCK_SHAKE: Pose = v(
  {
    ...HEADLOCK_TORSO,
    hips: d(0, -11, 0),
    spine: d(12, -6, 0),
    armL: d(-21, -17, 59),
    forearmL: d(-123, 0, -17),
  },
  [-0.012, -0.118, 0.06],
);

const HEADLOCK_WINDUP: Pose = v(
  {
    hips: d(0, 8, 0),
    spine: d(10, 5, 0),
    chest: d(12, 8, 0),
    neck: d(-2, -4, 0),
    head: d(2, -6, 0),
    armL: d(-38, 0, 46),
    forearmL: d(-92, 0, 0),
    armR: d(-24, 0, -14),
    forearmR: d(-84, 0, 0),
    legL: d(-22, 0, 10),
    shinL: d(40, 0, 0),
    footL: d(-18, 0, 0),
    legR: d(16, 0, -10),
    shinR: d(20, 0, 0),
    footR: d(-36, 0, 0),
  },
  [-0.02, -0.09, 0.02],
);
const HEADLOCK_REACH: Pose = v(
  {
    ...HEADLOCK_TORSO,
    hips: d(0, -13, 0),
    spine: d(13, -8, 0),
    chest: d(15, -13, 0),
    armL: d(-24, -15, 55),
    forearmL: d(-110, 0, -14),
  },
  [0, -0.11, 0.06],
);

const ENEMY_HEADLOCK = defineMotion({
  id: 'enemy-headlock',
  label: 'ヘッドロック',
  sublabel: 'HEADLOCK',
  duration: 0.56,
  loop: false,
  keys: [
    k(0, BASE, 'easeInOutSine'),
    k(0.14, HEADLOCK_WINDUP, 'easeInOutSine'),
    k(0.34, HEADLOCK_REACH, 'easeInQuad'),
    k(0.44, HEADLOCK_CLAMP, 'easeInOutSine'),
    k(0.56, HEADLOCK_CLAMP),
  ],
});

// ------------------------------------------------------------------ enemy-headlock-hold (1.3s loop)
// Tighten → ease → shake → back. Synced with the player's `held` loop (also 1.3s).
const ENEMY_HEADLOCK_HOLD = defineMotion({
  id: 'enemy-headlock-hold',
  label: 'ヘッドロック保持',
  sublabel: 'HEADLOCK HOLD',
  duration: 1.3,
  loop: true,
  keys: [
    k(0, HEADLOCK_CLAMP, 'easeInOutSine'),
    k(0.34, HEADLOCK_SQUEEZE, 'easeInOutSine'),
    k(0.66, HEADLOCK_CLAMP, 'easeInOutSine'),
    k(0.98, HEADLOCK_SHAKE, 'easeInOutSine'),
    k(1.3, HEADLOCK_CLAMP),
  ],
});

// ------------------------------------------------------------------ enemy-headlock-finish (throw down, 1.06s, slam at 0.46s)
const FINISH_HOIST: Pose = v(
  {
    ...HEADLOCK_TORSO,
    hips: d(-4, -12, 0),
    spine: d(2, -8, 0),
    chest: d(0, -12, 0),
    neck: d(-2, 8, 0),
    head: d(2, 12, 0),
    armL: d(-48, -14, 52),
    forearmL: d(-128, 0, -17),
    armR: d(-52, -8, -24),
    forearmR: d(-96, 0, 0),
    legL: d(-18, 0, 10),
    shinL: d(26, 0, 0),
    footL: d(-8, 0, 0),
    legR: d(10, 0, -10),
    shinR: d(10, 0, 0),
    footR: d(-20, 0, 0),
  },
  [0, -0.04, 0.02],
);
const FINISH_SLAM: Pose = v(
  {
    ...HEADLOCK_TORSO,
    hips: d(10, -12, 0),
    spine: d(25, -8, 0),
    chest: d(22, -12, 0),
    neck: d(-4, 8, 0),
    head: d(4, 10, 0),
    armL: d(-12, -12, 40),
    forearmL: d(-36, 0, -10),
    armR: d(-20, -8, -30),
    forearmR: d(-70, 0, 0),
    legL: d(-44, 0, 10),
    shinL: d(62, 0, 0),
    footL: d(-20, 0, 0),
    legR: d(26, 0, -10),
    shinR: d(26, 0, 0),
    footR: d(-52, 0, 0),
  },
  [0, -0.2, 0.12],
);
const FINISH_FOLLOW: Pose = v(
  {
    ...HEADLOCK_TORSO,
    hips: d(12, -12, 0),
    spine: d(25, -8, 0),
    chest: d(24, -12, 0),
    neck: d(-4, 8, 0),
    head: d(4, 10, 0),
    armL: d(0, -10, 36),
    forearmL: d(-28, 0, -6),
    armR: d(-16, -8, -32),
    forearmR: d(-64, 0, 0),
    legL: d(-48, 0, 10),
    shinL: d(68, 0, 0),
    footL: d(-22, 0, 0),
    legR: d(28, 0, -10),
    shinR: d(30, 0, 0),
    footR: d(-58, 0, 0),
  },
  [0, -0.23, 0.14],
);
const FINISH_RISE: Pose = v(
  {
    ...HEADLOCK_TORSO,
    hips: d(4, -6, 0),
    spine: d(14, -4, 0),
    chest: d(14, -6, 0),
    neck: d(-2, 4, 0),
    head: d(2, 6, 0),
    armL: d(-18, -4, 34),
    forearmL: d(-52, 0, -4),
    armR: d(-20, -4, -22),
    forearmR: d(-76, 0, 0),
    legL: d(-26, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-16, 0, 0),
    legR: d(18, 0, -10),
    shinR: d(22, 0, 0),
    footR: d(-40, 0, 0),
  },
  [0, -0.11, 0.05],
);

const ENEMY_HEADLOCK_FINISH = defineMotion({
  id: 'enemy-headlock-finish',
  label: '投げ落とし',
  sublabel: 'SLAM',
  duration: 1.06,
  loop: false,
  keys: [
    k(0, HEADLOCK_CLAMP, 'easeInOutSine'),
    k(0.18, FINISH_HOIST, 'easeInOutSine'),
    k(0.46, FINISH_SLAM, 'easeInOutSine'),
    k(0.6, FINISH_FOLLOW, 'easeInOutSine'),
    k(0.82, FINISH_RISE, 'easeInOutSine'),
    k(1.06, BASE),
  ],
});

// ------------------------------------------------------------------ enemy-armhold (grunt grabs the player's arm, 0.54s, pin at 0.30s)
// The grunt catches the player's right wrist with his LEFT hand (reaching
// across), holds it up between them, and keeps that grip through the whole
// knee rush. His right arm is free to balance / drive the knees.
const ARMHOLD_TORSO = {
  hips: d(0, 8, 0),
  spine: d(5, 5, 0),
  chest: d(7, 7, 0),
  neck: d(-3, -5, 0),
  head: d(-5, -8, 0),
  armL: d(-40, -10, 15),
  forearmL: d(-65, 0, 0),
  handL: d(0, 0, 0),
  armR: d(-24, 0, 18),
  forearmR: d(-76, 0, 0),
  handR: d(0, 0, 0),
  legL: d(-16, 0, 9),
  shinL: d(40, 0, 0),
  footL: d(-24, 0, 0),
  legR: d(14, 0, -10),
  shinR: d(20, 0, 0),
  footR: d(-26, 0, 0),
};
const ARMHOLD_WINDUP_POSE = v(
  {
    ...ARMHOLD_TORSO,
    hips: d(0, 2, 0),
    spine: d(2, 1, 0),
    chest: d(3, 2, 0),
    armL: d(-18, 12, 14),
    forearmL: d(-84, 0, 0),
  },
  [-0.02, -0.066, -0.01],
);
const ARMHOLD_REACH_POSE = v(
  {
    ...ARMHOLD_TORSO,
    hips: d(0, 12, 0),
    spine: d(6, 6, 0),
    chest: d(8, 9, 0),
    armL: d(-38, 0, 8),
    forearmL: d(-40, 0, 0),
    armR: d(-18, 0, 20),
    forearmR: d(-70, 0, 0),
  },
  [0.01, -0.062, 0.05],
);
const ARMHOLD_GRIP_POSE = v(
  {
    ...ARMHOLD_TORSO,
    armL: d(-40, -10, 15),
    forearmL: d(-65, 0, 0),
    handL: d(0, 0, 0),
    armR: d(-24, 0, 18),
    forearmR: d(-76, 0, 0),
    handR: d(0, 0, 0),
  },
  [0, -0.072, 0.04],
);
const ARMHOLD_TUG_A = v(
  {
    ...ARMHOLD_TORSO,
    hips: d(0, 5, 0),
    spine: d(4, 3, 0),
    chest: d(5, 5, 0),
    armL: d(-42, -10, 15),
    forearmL: d(-63, 0, 0),
    armR: d(-26, 0, 18),
    forearmR: d(-78, 0, 0),
  },
  [-0.012, -0.076, 0.035],
);
const ARMHOLD_TUG_B = v(
  {
    ...ARMHOLD_TORSO,
    hips: d(0, 11, 0),
    spine: d(6, 6, 0),
    chest: d(8, 9, 0),
    armL: d(-38, -10, 15),
    forearmL: d(-67, 0, 0),
    armR: d(-22, 0, 18),
    forearmR: d(-74, 0, 0),
  },
  [0.008, -0.07, 0.045],
);

const ENEMY_ARMHOLD = defineMotion({
  id: 'enemy-armhold',
  label: '腕つかみ',
  sublabel: 'ARM HOLD',
  duration: 0.54,
  loop: false,
  keys: [
    k(0, BASE, 'easeInOutSine'),
    k(0.14, ARMHOLD_WINDUP_POSE, 'easeInOutSine'),
    k(0.3, ARMHOLD_REACH_POSE, 'easeInQuad'),
    k(0.4, ARMHOLD_GRIP_POSE, 'easeInOutSine'),
    k(0.54, ARMHOLD_GRIP_POSE),
  ],
});

// ------------------------------------------------------------------ enemy-armhold-hold (1.0s loop)
// Tugging at the captured arm; synced with the player's `arm-held` loop (1.0s).
const ENEMY_ARMHOLD_HOLD = defineMotion({
  id: 'enemy-armhold-hold',
  label: '腕つかみ保持',
  sublabel: 'ARM HOLD',
  duration: 1.0,
  loop: true,
  keys: [
    k(0, ARMHOLD_GRIP_POSE, 'easeInOutSine'),
    k(0.25, ARMHOLD_TUG_A, 'easeInOutSine'),
    k(0.5, ARMHOLD_GRIP_POSE, 'easeInOutSine'),
    k(0.75, ARMHOLD_TUG_B, 'easeInOutSine'),
    k(1.0, ARMHOLD_GRIP_POSE),
  ],
});

// ------------------------------------------------------------------ enemy-armhold-finish (knee rush, 3.3s, hits at 0.44/1.06/1.68/2.30s)
// His left hand never lets go of her wrist: armL stays at the measured grip
// (-40,-15,-10 / forearm -80) through chamber, strike and follow.
const ARMHOLD_KNEE_CHAMBER = v(
  {
    ...ARMHOLD_TORSO,
    hips: d(0, -4, 0),
    spine: d(0, 2, 0),
    chest: d(2, 4, 0),
    neck: d(-2, -4, 0),
    head: d(-3, -6, 0),
    armL: d(-50, -15, -10),
    forearmL: d(-90, 0, 0),
    handL: d(0, 0, 0),
    armR: d(-26, 4, 20),
    forearmR: d(-78, 0, 0),
    handR: d(0, 0, 0),
    legL: d(-22, 0, 10),
    shinL: d(54, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(-48, 0, -4),
    shinR: d(124, 0, 0),
    footR: d(2, 0, 0),
  },
  [0.0, -0.075, -0.025],
);
// The knee drives high into the victim's belly while the grip yanks her onto it.
const ARMHOLD_KNEE_STRIKE = v(
  {
    ...ARMHOLD_TORSO,
    hips: d(0, 24, 0),
    spine: d(17, 9, 0),
    chest: d(20, 14, 0),
    neck: d(-6, -11, 0),
    head: d(-9, -16, 0),
    armL: d(-50, -15, -10),
    forearmL: d(-90, 0, 0),
    handL: d(0, 0, 0),
    armR: d(30, 8, 20),
    forearmR: d(-54, 0, 0),
    handR: d(0, 0, 0),
    legL: d(-24, 0, 10),
    shinL: d(54, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(-110, 0, -2),
    shinR: d(108, 0, 0),
    footR: d(20, 0, 0),
  },
  [0.05, 0.0, -0.025],
);
const ARMHOLD_KNEE_FOLLOW = v(
  {
    ...ARMHOLD_TORSO,
    hips: d(0, 27, 0),
    spine: d(18, 9, 0),
    chest: d(21, 14, 0),
    neck: d(-6, -11, 0),
    head: d(-9, -16, 0),
    armL: d(-50, -15, -10),
    forearmL: d(-88, 0, 0),
    handL: d(0, 0, 0),
    armR: d(38, 8, 16),
    forearmR: d(-48, 0, 0),
    handR: d(0, 0, 0),
    legL: d(-26, 0, 10),
    shinL: d(58, 0, 0),
    footL: d(-32, 0, 0),
    legR: d(-114, 0, -2),
    shinR: d(104, 0, 0),
    footR: d(24, 0, 0),
  },
  [0.058, 0.008, -0.03],
);
const ARMHOLD_KNEE_RETRACT = v(
  {
    ...ARMHOLD_TORSO,
    hips: d(0, 10, 0),
    spine: d(7, 4, 0),
    chest: d(9, 6, 0),
    armL: d(-50, -15, -10),
    forearmL: d(-90, 0, 0),
    handL: d(0, 0, 0),
    armR: d(-20, 0, 20),
    forearmR: d(-72, 0, 0),
    handR: d(0, 0, 0),
    legL: d(-14, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(-46, 0, -6),
    shinR: d(92, 0, 0),
    footR: d(10, 0, 0),
  },
  [0.01, -0.06, 0.02],
);

const ENEMY_ARMHOLD_FINISH = defineMotion({
  id: 'enemy-armhold-finish',
  label: '腹部への連続膝蹴り',
  sublabel: 'KNEE RUSH',
  duration: 3.3,
  loop: false,
  keys: [
    k(0, ARMHOLD_GRIP_POSE, 'easeInOutSine'),
    // 1st knee (0.44s) — deep coil, then a 0.20s hammer snap
    k(0.24, ARMHOLD_KNEE_CHAMBER, 'easeInOutSine'),
    k(0.44, ARMHOLD_KNEE_STRIKE, 'easeInQuad'),
    k(0.54, ARMHOLD_KNEE_FOLLOW, 'easeOutQuad'),
    // 2nd knee (1.06s)
    k(0.86, ARMHOLD_KNEE_CHAMBER, 'easeInOutSine'),
    k(1.06, ARMHOLD_KNEE_STRIKE, 'easeInQuad'),
    k(1.16, ARMHOLD_KNEE_FOLLOW, 'easeOutQuad'),
    // 3rd knee (1.68s)
    k(1.48, ARMHOLD_KNEE_CHAMBER, 'easeInOutSine'),
    k(1.68, ARMHOLD_KNEE_STRIKE, 'easeInQuad'),
    k(1.78, ARMHOLD_KNEE_FOLLOW, 'easeOutQuad'),
    // 4th knee (2.30s) — the finisher
    k(2.1, ARMHOLD_KNEE_CHAMBER, 'easeInOutSine'),
    k(2.3, ARMHOLD_KNEE_STRIKE, 'easeInQuad'),
    k(2.42, ARMHOLD_KNEE_FOLLOW, 'easeOutQuad'),
    k(2.74, ARMHOLD_KNEE_RETRACT, 'easeInOutSine'),
    k(3.02, BASE, 'easeInOutSine'),
    k(3.3, BASE),
  ],
});

export const ENEMY_MOTIONS = [ENEMY_IDLE, ENEMY_WALK, ENEMY_ATTACK, ENEMY_KICK, ENEMY_RUSH, ENEMY_SWEEP, ENEMY_HURT, ENEMY_DOWN, ENEMY_GETUP, ENEMY_HEADLOCK, ENEMY_HEADLOCK_HOLD, ENEMY_HEADLOCK_FINISH, ENEMY_ARMHOLD, ENEMY_ARMHOLD_HOLD, ENEMY_ARMHOLD_FINISH] satisfies Motion[];

/** Every enemy motion id, derived from the authored motions. */
export type EnemyMotionId = (typeof ENEMY_MOTIONS)[number]['id'];