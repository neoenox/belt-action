import type { EasingName, Keyframe, Motion } from './animation';
import { d, pose, type JointName, type Pose, type Vec3 } from './poses';

export type JointOverrides = Partial<Record<JointName, Vec3>>;

/**
 * Karate guard (kamae):
 * left foot forward, right fist chambered at the hip, left hand on guard.
 *
 * Conventions — rig faces +Z, right side is -X, Euler order XYZ:
 *  - limbs hang along -Y: negative X swings a limb forward (+Z).
 *  - torso/neck/head point along +Y: positive X leans forward, positive Y yaws
 *    the body toward the character's left (+X); negative Z leans left.
 *  - ground contact: ankle height = 0.87 + hipsPos.y - (0.41*cos(thigh) + 0.39*cos(shin)).
 *    Flat front foot: thigh.x + shin.x + foot.x = 0. Raised rear heel: that sum is the toe-down pitch (~32deg).
 */
const GUARD: Pose = pose(
  {
    hips: d(0, -8, 0),
    spine: d(2, -6, 0),
    chest: d(4, -8, 0),
    neck: d(2, 8, 0),
    head: d(-3, 22, 0),
    armR: d(16, 4, 10),
    forearmR: d(-78, 0, -6),
    handR: d(0, 0, 0),
    armL: d(-42, 6, 14),
    forearmL: d(-74, 0, 0),
    handL: d(0, 0, 0),
    legR: d(26, 0, -10),
    shinR: d(14, 0, 0),
    footR: d(-8, 0, 0),
    legL: d(-22, 0, 8),
    shinL: d(50, 0, 0),
    footL: d(-28, 0, 0),
  },
  [0, -0.085, 0],
);

/** A stance (guard) based pose with a few joints overridden. */
export function guardPose(overrides: JointOverrides = {}, hipsPos?: Vec3): Pose {
  return { joints: { ...GUARD.joints, ...overrides }, hipsPos: hipsPos ?? GUARD.hipsPos };
}
const v = guardPose;

function k(time: number, value: Pose, easing?: EasingName): Keyframe {
  return easing ? { time, pose: value, easing } : { time, pose: value };
}

// ------------------------------------------------------------------ idle (breathing, 3.2s loop)
// Guard -> exhale (sink, arms settle) -> guard -> inhale + small weight shift -> guard.
const IDLE_EXHALE = v(
  {
    spine: d(3, -6, 0),
    chest: d(6, -8, 0),
    neck: d(2, 8, 0),
    head: d(-1, 22, 0),
    armL: d(-40, 6, 14),
    forearmL: d(-77, 0, 0),
    armR: d(18, 4, 10),
    forearmR: d(-75, 0, -6),
    legL: d(-22, 0, 8),
    shinL: d(53, 0, 0),
    footL: d(-31, 0, 0),
    legR: d(26, 0, -10),
    shinR: d(17, 0, 0),
    footR: d(-11, 0, 0),
  },
  [0, -0.092, 0.004],
);

const IDLE_SWAY = v(
  {
    hips: d(0, -10, 0),
    spine: d(2, -6, 1.5),
    chest: d(4, -8, 2),
    neck: d(2, 8, -1),
    head: d(-3, 23, -2),
    armL: d(-40, 6, 15),
    forearmL: d(-75, 0, 0),
    armR: d(17, 4, 10),
    forearmR: d(-74, 0, -6),
    legL: d(-21, 0, 9),
    shinL: d(50, 0, 0),
    footL: d(-29, 0, 0),
    legR: d(25, 0, -11),
    shinR: d(13, 0, 0),
    footR: d(-7, 0, 0),
  },
  [0.006, -0.083, 0],
);

const IDLE: Motion = {
  id: 'idle',
  label: '待機',
  sublabel: 'IDLE',
  duration: 3.2,
  loop: true,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.8, IDLE_EXHALE, 'easeInOutSine'),
    k(1.6, GUARD, 'easeInOutSine'),
    k(2.4, IDLE_SWAY, 'easeInOutSine'),
    k(3.2, GUARD),
  ],
};

// ------------------------------------------------------------------ walk (suri-ashi shuffle in place, 0.38s loop)
// Low sliding steps that alternate the lead foot; feet barely leave the floor and the guard stays up.
const WALK_PASS_R = v(
  {
    legR: d(-20, 0, -8),
    shinR: d(62, 0, 0),
    footR: d(-34, 0, 0),
    legL: d(-22, 0, 8),
    shinL: d(50, 0, 0),
    footL: d(-28, 0, 0),
  },
  [0.012, -0.084, 0.002],
);
const WALK_PASS_L = v(
  {
    hips: d(0, -9, 0),
    legL: d(-20, 0, 8),
    shinL: d(62, 0, 0),
    footL: d(-34, 0, 0),
    legR: d(-22, 0, -8),
    shinR: d(50, 0, 0),
    footR: d(-28, 0, 0),
  },
  [-0.012, -0.084, 0.002],
);
// Mid-stance: the support leg passes under the body with the sole kept flat,
// so the foot does not roll onto its toe (and dip through the floor) too early.
const WALK_MID_A = v(
  {
    hips: d(0, -7, 0),
    legL: d(2, 0, 8),
    shinL: d(35, 0, 0),
    footL: d(-37, 0, 0),
    legR: d(-21, 0, -8),
    shinR: d(56, 0, 0),
    footR: d(-31, 0, 0),
  },
  [0.004, -0.084, 0.004],
);
const WALK_MID_B = v(
  {
    hips: d(0, -7, 0),
    legR: d(2, 0, -8),
    shinR: d(35, 0, 0),
    footR: d(-37, 0, 0),
    legL: d(-21, 0, 8),
    shinL: d(56, 0, 0),
    footL: d(-31, 0, 0),
  },
  [-0.004, -0.084, 0.004],
);
// Rear foot peels off (heel first, knee folds, sole stays flat to clear the floor).
const WALK_LIFT_L = v(
  {
    hips: d(0, -7, 0),
    legL: d(12, 0, 8),
    shinL: d(40, 0, 0),
    footL: d(-34, 0, 0),
    legR: d(-22, 0, -8),
    shinR: d(50, 0, 0),
    footR: d(-28, 0, 0),
  },
  [-0.008, -0.084, 0.004],
);
const WALK_LIFT_R = v(
  {
    hips: d(0, -7, 0),
    legR: d(12, 0, -8),
    shinR: d(40, 0, 0),
    footR: d(-34, 0, 0),
    legL: d(-22, 0, 8),
    shinL: d(50, 0, 0),
    footL: d(-28, 0, 0),
  },
  [0.006, -0.084, 0.004],
);
const WALK_STEP_L = v({ footR: d(-22, 0, 0) }, [0, -0.085, 0.006]);
const WALK_STEP_R = v(
  {
    hips: d(0, -6, 0),
    legR: d(-22, 0, -8),
    shinR: d(50, 0, 0),
    footR: d(-28, 0, 0),
    legL: d(26, 0, 10),
    shinL: d(14, 0, 0),
    footL: d(-22, 0, 0),
  },
  [-0.004, -0.085, 0.006],
);

const WALK: Motion = {
  id: 'walk',
  label: '歩き',
  sublabel: 'WALK',
  duration: 0.38,
  loop: true,
  keys: [
    k(0, WALK_STEP_L, 'easeInOutSine'),
    k(0.045, WALK_LIFT_R, 'easeInOutSine'),
    k(0.095, WALK_PASS_R, 'easeInOutSine'),
    k(0.145, WALK_MID_A, 'easeInOutSine'),
    k(0.19, WALK_STEP_R, 'easeInOutSine'),
    k(0.235, WALK_LIFT_L, 'easeInOutSine'),
    k(0.285, WALK_PASS_L, 'easeInOutSine'),
    k(0.333, WALK_MID_B, 'easeInOutSine'),
    k(0.38, WALK_STEP_L),
  ],
};

// ------------------------------------------------------------------ gyaku-zuki (right reverse punch, 0.62s)
// Coil -> load -> hips lead and chest follows (drive) -> full extension (impact 0.22-0.34) ->
// hold -> recoil with the elbow leading -> settle back into guard.
const PUNCH_COIL = v(
  {
    hips: d(0, -11, 0),
    spine: d(2, -8, 0),
    chest: d(3, -12, 0),
    neck: d(2, 11, 0),
    head: d(-2, 28, 0),
    armR: d(24, 4, 10),
    forearmR: d(-86, 0, -8),
    armL: d(-44, 6, 14),
    forearmL: d(-71, 0, 0),
    legL: d(-24, 0, 8),
    shinL: d(55, 0, 0),
    footL: d(-31, 0, 0),
    legR: d(29, 0, -10),
    shinR: d(14, 0, 0),
    footR: d(-8, 0, 0),
  },
  [0, -0.093, -0.014],
);

const PUNCH_LOAD = v(
  {
    hips: d(0, -15, 0),
    spine: d(2, -10, 0),
    chest: d(3, -15, 0),
    neck: d(2, 14, 0),
    head: d(-2, 32, 0),
    armR: d(28, 4, 11),
    forearmR: d(-92, 0, -8),
    armL: d(-46, 6, 13),
    forearmL: d(-69, 0, 0),
    legL: d(-25, 0, 8),
    shinL: d(58, 0, 0),
    footL: d(-33, 0, 0),
    legR: d(31, 0, -10),
    shinR: d(13, 0, 0),
    footR: d(-7, 0, 0),
  },
  [0, -0.098, -0.024],
);

const PUNCH_DRIVE = v(
  {
    hips: d(0, 6, 0),
    spine: d(3, 1, 0),
    chest: d(4, -6, 0),
    neck: d(2, 3, 0),
    head: d(-1, 6, 0),
    armR: d(-8, 3, -20),
    forearmR: d(-70, 0, -2),
    armL: d(-32, 5, 12),
    forearmL: d(-74, 0, 0),
    legL: d(-25, 0, 8),
    shinL: d(54, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(30, 0, -8),
    shinR: d(8, 0, 0),
    footR: d(2, 0, 0),
  },
  [0, -0.084, 0.014],
);

const PUNCH_IMPACT = v(
  {
    hips: d(0, 22, 0),
    spine: d(4, 10, 0),
    chest: d(8, 12, 0),
    neck: d(0, -14, 0),
    head: d(-2, -24, 0),
    armR: d(-86, 3, -38),
    forearmR: d(-4, 0, 0),
    handR: d(0, 0, 0),
    armL: d(22, 0, 10),
    forearmL: d(-82, 0, 0),
    legL: d(-25, 0, 8),
    shinL: d(50, 0, 0),
    footL: d(-25, 0, 0),
    legR: d(30, 0, -6),
    shinR: d(8, 0, 0),
    footR: d(10, 0, 0),
  },
  [0, -0.066, 0.06],
);

const PUNCH_HOLD: Pose = {
  joints: {
    ...PUNCH_IMPACT.joints,
    hips: d(0, 23, 0),
    chest: d(9, 13, 0),
    armR: d(-88, 3, -40),
    forearmR: d(-2, 0, 0),
  },
  hipsPos: [0, -0.068, 0.066],
};

const PUNCH_RECOIL = v(
  {
    hips: d(0, 8, 0),
    spine: d(3, 3, 0),
    chest: d(6, 0, 0),
    neck: d(1, -2, 0),
    head: d(-2, 0, 0),
    armR: d(-46, 4, -20),
    forearmR: d(-62, 0, -4),
    armL: d(-36, 5, 12),
    forearmL: d(-74, 0, 0),
    legL: d(-24, 0, 8),
    shinL: d(51, 0, 0),
    footL: d(-27, 0, 0),
    legR: d(28, 0, -11),
    shinR: d(9, 0, 0),
    footR: d(-1, 0, 0),
  },
  [0, -0.082, 0.026],
);

const PUNCH_SETTLE = v(
  {
    spine: d(2, -6, 0),
    chest: d(4, -9, 0),
    neck: d(2, 7, 0),
    head: d(-3, 21, 0),
    armR: d(14, 4, 10),
    forearmR: d(-74, 0, -7),
    armL: d(-40, 6, 14),
    forearmL: d(-74, 0, 0),
  },
  [0, -0.084, 0.006],
);

const GYAKU_ZUKI: Motion = {
  id: 'gyaku-zuki',
  label: '正拳',
  sublabel: 'GYAKU-ZUKI',
  duration: 0.62,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.07, PUNCH_COIL, 'easeInOutSine'),
    k(0.11, PUNCH_LOAD, 'easeInOutSine'),
    k(0.16, PUNCH_DRIVE, 'easeInOutSine'),
    k(0.24, PUNCH_IMPACT, 'easeInOutSine'),
    k(0.33, PUNCH_HOLD, 'easeInOutSine'),
    k(0.42, PUNCH_RECOIL, 'easeInOutSine'),
    k(0.51, PUNCH_SETTLE, 'easeInOutSine'),
    k(0.62, GUARD),
  ],
};

// ------------------------------------------------------------------ mae-geri (right front kick, 0.76s)
// Shift weight onto the left leg -> knee chambers to the chest -> drive -> snap extension (impact 0.26-0.36) ->
// hold -> fold back -> knee lowers -> foot plants -> settle.
const FRONT_SHIFT = v(
  {
    hips: d(0, 3, 0),
    spine: d(1, -5, 0),
    chest: d(2, -8, 0),
    neck: d(2, 6, 0),
    head: d(0, 17, 0),
    armL: d(-38, 6, 14),
    forearmL: d(-73, 0, 0),
    armR: d(20, 4, 10),
    forearmR: d(-73, 0, -8),
    legL: d(-18, 0, 7),
    shinL: d(40, 0, 0),
    footL: d(-22, 0, 0),
    legR: d(22, 0, -10),
    shinR: d(10, 0, 0),
    footR: d(-12, 0, 0),
  },
  [0.02, -0.057, -0.005],
);

// Rear foot peels off the floor: heel lifts first, knee folds, toes clear the ground.
const FRONT_LIFT = v(
  {
    hips: d(0, 5, 0),
    spine: d(0, -5, 0),
    chest: d(1, -8, 0),
    neck: d(2, 7, 0),
    head: d(1, 15, 0),
    armL: d(-39, 6, 14),
    forearmL: d(-72, 0, 0),
    armR: d(21, 4, 10),
    forearmR: d(-72, 0, -8),
    legL: d(-13, 0, 7),
    shinL: d(30, 0, 0),
    footL: d(-17, 0, 0),
    legR: d(-12, 0, -8),
    shinR: d(56, 0, 0),
    footR: d(-32, 0, 0),
  },
  [0.022, -0.04, -0.003],
);

const FRONT_CHAMBER = v(
  {
    hips: d(0, 10, 0),
    spine: d(-3, -2, 0),
    chest: d(-3, -6, 0),
    neck: d(2, 2, 0),
    head: d(2, 6, 0),
    armL: d(-36, 6, 16),
    forearmL: d(-68, 0, 0),
    armR: d(24, 4, 10),
    forearmR: d(-70, 0, -8),
    legL: d(-4, 0, 5),
    shinL: d(10, 0, 0),
    footL: d(-8, 0, 0),
    legR: d(-80, 0, -2),
    shinR: d(98, 0, 0),
    footR: d(18, 0, 0),
  },
  [0.03, -0.012, 0],
);

const FRONT_DRIVE = v(
  {
    hips: d(0, 13, 0),
    spine: d(-5, -3, 0),
    chest: d(-4, -7, 0),
    neck: d(2, 0, 0),
    head: d(3, 3, 0),
    armL: d(-33, 6, 19),
    forearmL: d(-63, 0, 0),
    armR: d(28, 4, 11),
    forearmR: d(-67, 0, -8),
    legL: d(0, 0, 5),
    shinL: d(8, 0, 0),
    footL: d(-8, 0, 0),
    legR: d(-93, 0, -1),
    shinR: d(56, 0, 0),
    footR: d(44, 0, 0),
  },
  [0.034, -0.006, 0.012],
);

const FRONT_SNAP = v(
  {
    hips: d(0, 15, 0),
    spine: d(-8, -4, 0),
    chest: d(-6, -8, 0),
    neck: d(3, 0, 0),
    head: d(5, 4, 0),
    armL: d(-29, 6, 23),
    forearmL: d(-56, 0, 0),
    armR: d(32, 4, 12),
    forearmR: d(-62, 0, -8),
    legL: d(2, 0, 5),
    shinL: d(6, 0, 0),
    footL: d(-8, 0, 0),
    legR: d(-95, 0, 2),
    shinR: d(4, 0, 0),
    footR: d(74, 0, 0),
  },
  [0.036, -0.004, 0.03],
);

const FRONT_HOLD: Pose = {
  joints: { ...FRONT_SNAP.joints, legR: d(-96, 0, 2), footR: d(75, 0, 0) },
  hipsPos: [0.038, 0, 0.034],
};

const FRONT_RETRACT = v(
  {
    hips: d(0, 12, 0),
    spine: d(-3, -2, 0),
    chest: d(-2, -6, 0),
    neck: d(2, 2, 0),
    head: d(2, 6, 0),
    armL: d(-33, 6, 17),
    forearmL: d(-65, 0, 0),
    armR: d(26, 4, 11),
    forearmR: d(-68, 0, -8),
    legL: d(0, 0, 5),
    shinL: d(8, 0, 0),
    footL: d(-8, 0, 0),
    legR: d(-86, 0, -2),
    shinR: d(72, 0, 0),
    footR: d(40, 0, 0),
  },
  [0.03, -0.01, 0.008],
);

const FRONT_DESCEND = v(
  {
    hips: d(0, 6, 0),
    spine: d(0, -4, 0),
    chest: d(2, -8, 0),
    neck: d(2, 3, 0),
    head: d(1, 14, 0),
    armL: d(-36, 6, 16),
    forearmL: d(-70, 0, 0),
    armR: d(22, 4, 10),
    forearmR: d(-72, 0, -8),
    legL: d(-14, 0, 6),
    shinL: d(28, 0, 0),
    footL: d(-14, 0, 0),
    legR: d(-20, 0, -6),
    shinR: d(48, 0, 0),
    footR: d(-20, 0, 0),
  },
  [0.02, -0.035, -0.004],
);

const FRONT_PLANT = v(
  {
    hips: d(0, 2, 0),
    spine: d(2, -5, 0),
    chest: d(4, -9, 0),
    neck: d(2, 5, 0),
    head: d(-2, 18, 0),
    armL: d(-38, 6, 14),
    forearmL: d(-73, 0, 0),
    armR: d(20, 5, 10),
    forearmR: d(-73, 0, -8),
    legL: d(-22, 0, 8),
    shinL: d(50, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(4, 0, -8),
    shinR: d(33, 0, 0),
    footR: d(-28, 0, 0),
  },
  [0.008, -0.078, 0],
);

const FRONT_SETTLE = v(
  {
    hips: d(0, -4, 0),
    spine: d(2, -6, 0),
    chest: d(4, -9, 0),
    neck: d(2, 7, 0),
    head: d(-3, 20, 0),
    armL: d(-40, 6, 14),
    forearmL: d(-74, 0, 0),
    armR: d(18, 5, 10),
    forearmR: d(-75, 0, -8),
    legL: d(-22, 0, 8),
    shinL: d(51, 0, 0),
    footL: d(-29, 0, 0),
    legR: d(18, 0, -10),
    shinR: d(20, 0, 0),
    footR: d(-14, 0, 0),
  },
  [0.002, -0.078, 0],
);

const MAE_GERI: Motion = {
  id: 'mae-geri',
  label: '前蹴り',
  sublabel: 'MAE-GERI',
  duration: 0.76,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.07, FRONT_SHIFT, 'easeInOutSine'),
    k(0.13, FRONT_LIFT, 'easeInOutSine'),
    k(0.20, FRONT_CHAMBER, 'easeInOutSine'),
    k(0.26, FRONT_DRIVE, 'easeInQuad'),
    k(0.33, FRONT_SNAP, 'easeInOutSine'),
    k(0.38, FRONT_HOLD, 'easeInOutSine'),
    k(0.47, FRONT_RETRACT, 'easeInOutSine'),
    k(0.57, FRONT_DESCEND, 'easeInOutSine'),
    k(0.64, FRONT_PLANT, 'easeInOutSine'),
    k(0.70, FRONT_SETTLE, 'easeInOutSine'),
    k(0.76, GUARD),
  ],
};

// ------------------------------------------------------------------ mawashi-geri (right high roundhouse, 0.98s)
// Coil (weight to the left foot) -> knee chambers out -> hips turn through -> leg whips across
// (impact 0.34-0.48) -> follow through to the left -> fold back -> lower -> plant -> settle.
const ROUND_COIL = v(
  {
    hips: d(0, -14, 0),
    spine: d(1, -8, 0),
    chest: d(2, -11, 0),
    neck: d(2, 11, 0),
    head: d(-2, 26, 0),
    armL: d(-43, 6, 14),
    forearmL: d(-73, 0, 0),
    armR: d(24, 5, 10),
    forearmR: d(-80, 0, -8),
    legL: d(-23, 0, 8),
    shinL: d(51, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(28, 0, -12),
    shinR: d(14, 0, 0),
    footR: d(-8, 0, 0),
  },
  [0.005, -0.088, -0.02],
);

// Rising onto the pivot leg: the left knee bends while the hips lift, so the planted
// sole stays on the floor instead of being dragged under it.
const ROUND_RISE = v(
  {
    hips: d(0, -8, 0),
    spine: d(1, -5, -2),
    chest: d(2, -6, -3),
    neck: d(1, 4, 1),
    head: d(-1, 14, 2),
    armR: d(22, 4, 4),
    forearmR: d(-74, 0, -6),
    armL: d(-39, 4, 20),
    forearmL: d(-70, 0, 0),
    legR: d(18, 0, -10),
    shinR: d(30, 0, 0),
    footR: d(-16, 0, 0),
    legL: d(-14, 0, 7),
    shinL: d(37, 0, 0),
    footL: d(-23, 0, 0),
  },
  [0.016, -0.042, -0.014],
);

const ROUND_CHAMBER = v(
  {
    hips: d(0, 18, 0),
    spine: d(1, 5, -5),
    chest: d(2, 6, -7),
    neck: d(0, -8, 2),
    head: d(0, -16, 6),
    armL: d(-27, 0, 30),
    forearmL: d(-62, 0, 0),
    armR: d(18, 0, -10),
    forearmR: d(-55, 0, 0),
    legL: d(-1, 0, 5),
    shinL: d(10, 0, 0),
    footL: d(-9, 0, 0),
    legR: d(-72, 0, -46),
    shinR: d(100, 0, 0),
    footR: d(10, 0, 0),
  },
  [0.04, -0.012, 0],
);

const ROUND_TURN = v(
  {
    hips: d(0, 36, 0),
    spine: d(1, 8, -8),
    chest: d(1, 7, -10),
    neck: d(0, -12, 5),
    head: d(0, -24, 10),
    armL: d(-22, 0, 38),
    forearmL: d(-54, 0, 0),
    armR: d(24, 0, -14),
    forearmR: d(-48, 0, 0),
    legL: d(1, 0, 4),
    shinL: d(8, 0, 0),
    footL: d(-9, 0, 0),
    legR: d(-96, 0, -18),
    shinR: d(36, 0, 0),
    footR: d(30, 0, 0),
  },
  [0.048, -0.006, 0.012],
);

const ROUND_IMPACT = v(
  {
    hips: d(0, 52, 0),
    spine: d(1, 10, -11),
    chest: d(0, 9, -12),
    neck: d(0, -14, 8),
    head: d(0, -30, 14),
    armL: d(8, 0, 48),
    forearmL: d(-36, 0, 0),
    armR: d(34, 0, -16),
    forearmR: d(-42, 0, 0),
    legL: d(2, 0, 4),
    shinL: d(8, 0, 0),
    footL: d(-10, 0, 0),
    legR: d(-106, 0, -34),
    shinR: d(3, 0, 0),
    footR: d(83, 0, 0),
  },
  [0.052, -0.008, 0.02],
);

const ROUND_FOLLOW = v(
  {
    hips: d(0, 60, 0),
    spine: d(1, 10, -11),
    chest: d(2, 9, -12),
    neck: d(0, -16, 8),
    head: d(0, -32, 14),
    armL: d(12, 0, 46),
    forearmL: d(-38, 0, 0),
    armR: d(36, 0, -18),
    forearmR: d(-44, 0, 0),
    legL: d(3, 0, 4),
    shinL: d(9, 0, 0),
    footL: d(-12, 0, 0),
    legR: d(-94, 0, -2),
    shinR: d(28, 0, 0),
    footR: d(41, 0, 0),
  },
  [0.055, -0.012, 0.024],
);

const ROUND_RETRACT = v(
  {
    hips: d(0, 30, 0),
    spine: d(1, 6, -7),
    chest: d(2, 6, -8),
    neck: d(0, -10, 4),
    head: d(0, -18, 8),
    armL: d(-20, 0, 34),
    forearmL: d(-58, 0, 0),
    armR: d(22, 0, -12),
    forearmR: d(-50, 0, 0),
    legL: d(0, 0, 4),
    shinL: d(20, 0, 0),
    footL: d(-20, 0, 0),
    legR: d(-80, 0, -30),
    shinR: d(90, 0, 0),
    footR: d(14, 0, 0),
  },
  [0.036, -0.022, 0.006],
);

const ROUND_DESCEND = v(
  {
    hips: d(0, 12, 0),
    spine: d(2, -3, -2),
    chest: d(4, -5, -3),
    neck: d(2, 2, 1),
    head: d(-1, 12, 2),
    armL: d(-32, 5, 18),
    forearmL: d(-68, 0, 0),
    armR: d(20, 5, 10),
    forearmR: d(-70, 0, -8),
    legL: d(-16, 0, 6),
    shinL: d(42, 0, 0),
    footL: d(-26, 0, 0),
    legR: d(-18, 0, -8),
    shinR: d(44, 0, 0),
    footR: d(-18, 0, 0),
  },
  [0.022, -0.055, 0],
);

const ROUND_PLANT = v(
  {
    hips: d(0, 2, 0),
    spine: d(2, -5, 0),
    chest: d(4, -8, 0),
    neck: d(2, 5, 0),
    head: d(-2, 18, 0),
    armL: d(-38, 5, 14),
    forearmL: d(-72, 0, 0),
    armR: d(20, 5, 10),
    forearmR: d(-73, 0, -8),
    legL: d(-22, 0, 8),
    shinL: d(50, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(8, 0, -8),
    shinR: d(27, 0, 0),
    footR: d(-35, 0, 0),
  },
  [0.008, -0.08, 0],
);

const ROUND_SETTLE = v(
  {
    hips: d(0, -4, 0),
    spine: d(2, -6, 0),
    chest: d(4, -9, 0),
    neck: d(2, 7, 0),
    head: d(-3, 20, 0),
    armL: d(-40, 6, 14),
    forearmL: d(-74, 0, 0),
    armR: d(18, 5, 10),
    forearmR: d(-75, 0, -8),
    legL: d(-22, 0, 8),
    shinL: d(51, 0, 0),
    footL: d(-29, 0, 0),
    legR: d(20, 0, -11),
    shinR: d(18, 0, 0),
    footR: d(-12, 0, 0),
  },
  [0.002, -0.082, 0],
);

const MAWASHI_GERI: Motion = {
  id: 'mawashi-geri',
  label: '回し蹴り',
  sublabel: 'MAWASHI-GERI',
  duration: 0.98,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.08, ROUND_COIL, 'easeInOutSine'),
    k(0.12, ROUND_RISE, 'easeInOutSine'),
    k(0.23, ROUND_CHAMBER, 'easeInOutSine'),
    k(0.33, ROUND_TURN, 'easeInOutSine'),
    k(0.40, ROUND_IMPACT, 'easeInQuad'),
    k(0.47, ROUND_FOLLOW, 'easeInOutSine'),
    k(0.61, ROUND_RETRACT, 'easeInOutSine'),
    k(0.75, ROUND_DESCEND, 'easeInOutSine'),
    k(0.86, ROUND_PLANT, 'easeInOutSine'),
    k(0.93, ROUND_SETTLE, 'easeInOutSine'),
    k(0.98, GUARD),
  ],
};

export const MOTIONS: Motion[] = [IDLE, WALK, GYAKU_ZUKI, MAE_GERI, MAWASHI_GERI];