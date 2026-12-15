import type { EasingName, Keyframe, Motion } from '../character/animation';
import { d, pose, type JointName, type Pose, type Vec3 } from '../character/poses';

type Overrides = Partial<Record<JointName, Vec3>>;

/**
 * Hunched delinquent stance: shoulders rolled forward, fists loose, left foot slightly forward.
 * Uses the shared character rig, so the same joint conventions apply as in motions.ts.
 */
const BASE: Pose = pose(
  {
    hips: d(0, 0, 0),
    spine: d(7, 0, 0),
    chest: d(11, 0, 0),
    neck: d(-5, 0, 0),
    head: d(-8, 0, 0),
    armR: d(-15, 0, 16),
    forearmR: d(-62, 0, 0),
    handR: d(0, 0, 0),
    armL: d(-28, 0, 18),
    forearmL: d(-78, 0, 0),
    handL: d(0, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(22, 0, 0),
    footR: d(-11, 0, 0),
    legL: d(-12, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-30, 0, 0),
  },
  [0, -0.06, 0],
);

function e(overrides: Overrides = {}, hipsPos?: Vec3): Pose {
  return { joints: { ...BASE.joints, ...overrides }, hipsPos: hipsPos ?? BASE.hipsPos };
}

function k(time: number, value: Pose, easing?: EasingName): Keyframe {
  return easing ? { time, pose: value, easing } : { time, pose: value };
}

// ------------------------------------------------------------------ idle
const IDLE_BOB = e(
  {
    spine: d(9, 0, 0),
    chest: d(14, 0, 0),
    head: d(-7, 0, 0),
    armR: d(-13, 0, 17),
    forearmR: d(-60, 0, 0),
    armL: d(-26, 0, 19),
    forearmL: d(-75, 0, 0),
    legL: d(-12, 0, 10),
    shinL: d(46, 0, 0),
    footL: d(-34, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(25, 0, 0),
    footR: d(-16, 0, 0),
  },
  [0, -0.075, 0],
);

const IDLE_SWAY = e(
  {
    spine: d(8, 0, 2),
    chest: d(12, 0, 3),
    head: d(-8, 3, -2),
    armR: d(-14, 0, 18),
    armL: d(-27, 0, 19),
    legL: d(-12, 0, 10),
    shinL: d(44, 0, 0),
    footL: d(-32, 0, 0),
    legR: d(14, 0, -10),
    shinR: d(24, 0, 0),
    footR: d(-13, 0, 0),
  },
  [0, -0.068, 0],
);

const ENEMY_IDLE: Motion = {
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
};

// ------------------------------------------------------------------ walk (swagger, in place)
const WALK_LIFT_L = e(
  {
    hips: d(0, 4, 0),
    spine: d(7, 0, -2),
    chest: d(11, -4, -3),
    neck: d(-5, 4, 0),
    head: d(-8, 4, 0),
    legL: d(-46, 0, 10),
    shinL: d(64, 0, 0),
    footL: d(-6, 0, 0),
    legR: d(0, 0, -8),
    shinR: d(8, 0, 0),
    footR: d(-8, 0, 0),
    armR: d(-10, 0, 14),
    forearmR: d(-56, 0, 0),
    armL: d(-34, 0, 18),
    forearmL: d(-82, 0, 0),
  },
  [0, -0.02, 0],
);

const WALK_LIFT_R = e(
  {
    hips: d(0, -4, 0),
    spine: d(7, 0, 2),
    chest: d(11, 4, 3),
    neck: d(-5, -4, 0),
    head: d(-8, -4, 0),
    legR: d(-46, 0, -10),
    shinR: d(64, 0, 0),
    footR: d(-6, 0, 0),
    legL: d(0, 0, 8),
    shinL: d(8, 0, 0),
    footL: d(-8, 0, 0),
    armR: d(-22, 0, 16),
    forearmR: d(-66, 0, 0),
    armL: d(-24, 0, 18),
    forearmL: d(-72, 0, 0),
  },
  [0, -0.02, 0],
);

const WALK_CONTACT_A = e(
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
const WALK_CONTACT_B = e({ chest: d(11, 2, 2) }, [0, -0.05, 0]);

const ENEMY_WALK: Motion = {
  id: 'walk',
  label: '歩き',
  sublabel: 'WALK',
  duration: 0.72,
  loop: true,
  keys: [
    k(0, WALK_LIFT_L, 'easeInOutSine'),
    k(0.18, WALK_CONTACT_A, 'easeInOutSine'),
    k(0.36, WALK_LIFT_R, 'easeInOutSine'),
    k(0.54, WALK_CONTACT_B, 'easeInOutSine'),
    k(0.72, WALK_LIFT_L),
  ],
};

// ------------------------------------------------------------------ attack (telegraphed right haymaker)
const ATTACK_WINDUP = e(
  {
    hips: d(0, -14, 0),
    spine: d(5, -8, 0),
    chest: d(8, -12, 0),
    neck: d(-4, 10, 0),
    head: d(-6, 26, 0),
    armR: d(32, 0, -8),
    forearmR: d(-72, 0, 0),
    armL: d(-42, 0, 16),
    forearmL: d(-76, 0, 0),
    legL: d(-18, 0, 9),
    shinL: d(43, 0, 0),
    footL: d(-25, 0, 0),
    legR: d(12, 0, -10),
    shinR: d(20, 0, 0),
    footR: d(-17, 0, 0),
  },
  [0, -0.055, -0.02],
);

const ATTACK_STRIKE = e(
  {
    hips: d(0, 30, 0),
    spine: d(6, 16, 0),
    chest: d(10, 20, 0),
    neck: d(-2, -22, 0),
    head: d(-4, -42, 0),
    // z rotation cancels the torso yaw so the fist travels straight along +Z.
    armR: d(-86, 0, -62),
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
  [0, -0.055, 0.055],
);

const ATTACK_HOLD: Pose = {
  joints: {
    ...ATTACK_STRIKE.joints,
    chest: d(11, 21, 0),
    armR: d(-88, 0, -62),
  },
  hipsPos: [0, -0.058, 0.065],
};

const ENEMY_ATTACK: Motion = {
  id: 'attack',
  label: '攻撃',
  sublabel: 'ATTACK',
  duration: 0.72,
  loop: false,
  keys: [
    k(0, BASE, 'easeInOutQuad'),
    k(0.2, ATTACK_WINDUP, 'easeOutCubic'),
    k(0.34, ATTACK_STRIKE, 'easeOutQuart'),
    k(0.46, ATTACK_HOLD, 'easeInOutCubic'),
    k(0.72, BASE),
  ],
};

// ------------------------------------------------------------------ hurt (flinch)
const HURT_RECOIL = e(
  {
    spine: d(-6, 0, 0),
    chest: d(-10, 0, 0),
    neck: d(-2, 0, 0),
    head: d(-14, 0, 0),
    armR: d(-10, 0, 30),
    forearmR: d(-50, 0, 0),
    armL: d(-20, 0, 34),
    forearmL: d(-62, 0, 0),
    legL: d(-20, 0, 9),
    shinL: d(51, 0, 0),
    footL: d(-31, 0, 0),
    legR: d(16, 0, -10),
    shinR: d(18, 0, 0),
    footR: d(-17, 0, 0),
  },
  [0, -0.065, -0.04],
);
const HURT_SETTLE = e(
  {
    spine: d(4, 0, 0),
    chest: d(6, 0, 0),
    head: d(-4, 0, 0),
    armR: d(-14, 0, 18),
    armL: d(-26, 0, 20),
  },
  [0, -0.062, -0.01],
);

const ENEMY_HURT: Motion = {
  id: 'hurt',
  label: '被弾',
  sublabel: 'HURT',
  duration: 0.34,
  loop: false,
  keys: [
    k(0, BASE, 'easeOutCubic'),
    k(0.07, HURT_RECOIL, 'easeOutCubic'),
    k(0.2, HURT_SETTLE, 'easeInOutCubic'),
    k(0.34, BASE),
  ],
};

// ------------------------------------------------------------------ down (knocked out onto the back)
const DOWN_STAGGER = e(
  {
    hips: d(-18, 0, 0),
    spine: d(0, 0, 0),
    chest: d(-2, 0, 0),
    neck: d(-4, 0, 0),
    head: d(-10, 0, 0),
    armL: d(-40, 5, 34),
    forearmL: d(-50, 0, 0),
    armR: d(-26, -5, -24),
    forearmR: d(-44, 0, 0),
    legL: d(-34, 0, 9),
    shinL: d(62, 0, 0),
    footL: d(-10, 0, 0),
    legR: d(14, 0, -13),
    shinR: d(34, 0, 0),
    footR: d(-18, 0, 0),
  },
  [0, -0.02, -0.04],
);

const DOWN_AIR = e(
  {
    hips: d(-45, 0, 0),
    spine: d(-2, 0, 0),
    chest: d(-2, 0, 0),
    neck: d(-2, 0, 0),
    head: d(-8, 0, 0),
    armL: d(-20, 10, 64),
    forearmL: d(-34, 0, 0),
    armR: d(-14, -10, -58),
    forearmR: d(-30, 0, 0),
    legL: d(-40, 0, 10),
    shinL: d(58, 0, 0),
    footL: d(5, 0, 0),
    legR: d(-28, 0, -12),
    shinR: d(40, 0, 0),
    footR: d(5, 0, 0),
  },
  [0, -0.22, -0.07],
);

const DOWN_LIE = e(
  {
    hips: d(-86, 0, 0),
    spine: d(2, 0, 0),
    chest: d(2, 0, 0),
    neck: d(-8, 0, 0),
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

const ENEMY_DOWN: Motion = {
  id: 'down',
  label: 'ダウン',
  sublabel: 'DOWN',
  duration: 0.95,
  loop: false,
  keys: [
    k(0, BASE, 'easeOutCubic'),
    k(0.1, DOWN_STAGGER, 'easeInQuad'),
    k(0.26, DOWN_AIR, 'easeInQuad'),
    k(0.46, DOWN_LIE, 'easeOutCubic'),
    k(0.95, DOWN_LIE),
  ],
};

export const ENEMY_MOTIONS: Motion[] = [ENEMY_IDLE, ENEMY_WALK, ENEMY_ATTACK, ENEMY_HURT, ENEMY_DOWN];
