import type { EasingName, Keyframe, Motion } from './animation';
import { d, pose, type JointName, type Pose, type Vec3 } from './poses';

export type JointOverrides = Partial<Record<JointName, Vec3>>;

/**
 * Karate guard (kamae): left foot forward, right fist chambered at the hip,
 * left hand forward, hips dropped. Angles are [x, y, z] in degrees.
 *
 * Conventions (rig faces +Z, right side at -X, Euler order XYZ):
 * - Limbs hang along -Y: negative X rotation swings them forward.
 * - Torso/neck/head point along +Y: positive X rotation leans forward.
 * - Positive Y yaw turns the body to the character's left (+X); for the right
 *   punch the hips and chest rotate POSITIVE so the right shoulder comes forward.
 * - Torso side lean: negative Z leans to the character's left (+X).
 *
 * Ground contact rule of thumb: ankle height = 0.87 - drop(hipsPos.y) - (0.41*cos(thigh) + 0.39*cos(shin)).
 * For a flat front foot: thigh.x + shin.x + foot.x = 0. For a raised rear heel,
 * thigh.x + shin.x + foot.x is the toe-down pitch (~35 degrees).
 */
const GUARD: Pose = pose(
  {
    hips: d(0, -6, 0),
    spine: d(2, -6, 0),
    chest: d(4, -10, 0),
    neck: d(2, 6, 0),
    head: d(-3, 22, 0),
    armR: d(18, 5, 8),
    forearmR: d(-72, 0, -8),
    handR: d(0, 0, 0),
    armL: d(-38, 5, 12),
    forearmL: d(-75, 0, 0),
    handL: d(0, 0, 0),
    legR: d(28, 0, -12),
    shinR: d(10, 0, 0),
    footR: d(-3, 0, 0),
    legL: d(-24, 0, 8),
    shinL: d(53, 0, 0),
    footL: d(-29, 0, 0),
  },
  [0, -0.085, 0],
);

/** A guard-based pose with a few joints overridden. */
export function guardPose(overrides: JointOverrides = {}, hipsPos?: Vec3): Pose {
  return { joints: { ...GUARD.joints, ...overrides }, hipsPos: hipsPos ?? GUARD.hipsPos };
}
const v = guardPose;

function k(time: number, value: Pose, easing?: EasingName): Keyframe {
  return easing ? { time, pose: value, easing } : { time, pose: value };
}

// ------------------------------------------------------------------ idle
// Breathing bounce: sink -> settle low -> rise onto the balls -> guard ->
// inhale/expand -> sway. Guard fists bob out of phase, gaze tracks the opponent.
const IDLE_SINK = v(
  {
    spine: d(3, -6, 0),
    chest: d(6, -10, 0),
    head: d(-1, 24, 0),
    armL: d(-36, 5, 13),
    forearmL: d(-72, 0, 0),
    armR: d(20, 5, 9),
    forearmR: d(-76, 0, -8),
    legL: d(-26, 0, 8),
    shinL: d(58, 0, 0),
    footL: d(-32, 0, 0),
    legR: d(30, 0, -12),
    shinR: d(16, 0, 0),
    footR: d(-8, 0, 0),
  },
  [0, -0.1, 0],
);

const IDLE_DOWN = v(
  {
    spine: d(3, -6, 0),
    chest: d(7, -10, 0),
    head: d(-1, 22, 0),
    armL: d(-40, 5, 12),
    forearmL: d(-77, 0, 0),
    armR: d(16, 5, 8),
    forearmR: d(-74, 0, -8),
    legL: d(-24, 0, 8),
    shinL: d(56, 0, 0),
    footL: d(-32, 0, 0),
    legR: d(28, 0, -12),
    shinR: d(13, 0, 0),
    footR: d(-6, 0, 0),
  },
  [0, -0.098, 0],
);

const IDLE_RISE = v(
  {
    spine: d(1, -6, 0),
    chest: d(2, -9, 0),
    neck: d(1, 6, 0),
    head: d(-5, 26, 0),
    armL: d(-42, 5, 12),
    forearmL: d(-74, 0, 0),
    armR: d(14, 5, 8),
    forearmR: d(-70, 0, -8),
    legL: d(-20, 0, 8),
    shinL: d(44, 0, 0),
    footL: d(-24, 0, 0),
    legR: d(24, 0, -12),
    shinR: d(14, 0, 0),
    footR: d(-16, 0, 0),
  },
  [0, -0.075, 0],
);

const IDLE_BREATHE = v(
  {
    spine: d(0, -6, 1),
    chest: d(1, -10, 1.5),
    neck: d(1, 6, 0),
    head: d(-4, 23, -1),
    armL: d(-36, 5, 13),
    forearmL: d(-73, 0, 0),
    armR: d(20, 5, 9),
    forearmR: d(-75, 0, -8),
    legL: d(-24, 0, 8),
    shinL: d(54, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(28, 0, -12),
    shinR: d(11, 0, 0),
    footR: d(-4, 0, 0),
  },
  [0, -0.088, 0],
);

const IDLE_SWAY = v(
  {
    spine: d(3, -6, 1.5),
    chest: d(6, -10, 1.5),
    head: d(-2, 24, -1.5),
    armL: d(-40, 5, 14),
    forearmL: d(-76, 0, 0),
    armR: d(16, 5, 9),
    forearmR: d(-73, 0, -8),
    legL: d(-24, 0, 8),
    shinL: d(55, 0, 0),
    footL: d(-31, 0, 0),
    legR: d(28, 0, -12),
    shinR: d(12, 0, 0),
    footR: d(-5, 0, 0),
  },
  [0, -0.094, 0],
);

const IDLE: Motion = {
  id: 'idle',
  label: '待機',
  sublabel: 'IDLE',
  duration: 3.6,
  loop: true,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.45, IDLE_SINK, 'easeInOutSine'),
    k(0.9, IDLE_DOWN, 'easeInOutSine'),
    k(1.35, IDLE_RISE, 'easeInOutSine'),
    k(1.8, GUARD, 'easeInOutSine'),
    k(2.25, IDLE_BREATHE, 'easeInOutSine'),
    k(2.7, IDLE_SWAY, 'easeInOutSine'),
    k(3.15, IDLE_SINK, 'easeInOutSine'),
    k(3.6, GUARD),
  ],
};

// ------------------------------------------------------------------ walk (march in place, guard kept up)
// Lift -> heel-strike contact -> mid-stance passing (hips rise, trailing toe-off)
// -> lift other side. Torso yaw counter-rotates against the hips; head stays on target.
const WALK_LIFT_L = v(
  {
    hips: d(0, -2, 0),
    spine: d(3, -6, 0),
    chest: d(6, -8, 0),
    neck: d(1, 6, 0),
    head: d(-2, 20, 0),
    legL: d(-52, 0, 5),
    shinL: d(66, 0, 0),
    footL: d(-14, 0, 0),
    legR: d(6, 0, -6),
    shinR: d(8, 0, 0),
    footR: d(-14, 0, 0),
    armL: d(-42, 5, 12),
    forearmL: d(-78, 0, 0),
    armR: d(22, 5, 8),
    forearmR: d(-75, 0, -8),
  },
  [0, -0.01, 0],
);

const WALK_PASS_L = v(
  {
    hips: d(0, -3, 0),
    spine: d(3, -6, 0),
    chest: d(5, -8, 0),
    neck: d(1, 6, 0),
    head: d(-3, 21, 0),
    legL: d(-14, 0, 7),
    shinL: d(26, 0, 0),
    footL: d(-12, 0, 0),
    legR: d(24, 0, -10),
    shinR: d(6, 0, 0),
    footR: d(6, 0, 0),
    armL: d(-36, 5, 12),
    forearmL: d(-72, 0, 0),
    armR: d(16, 5, 8),
    forearmR: d(-70, 0, -8),
  },
  [0.012, -0.004, 0],
);

const WALK_LIFT_R = v(
  {
    hips: d(0, -8, 0),
    spine: d(3, -6, 0),
    chest: d(6, -4, 0),
    neck: d(1, 6, 0),
    head: d(-2, 22, 0),
    legR: d(-52, 0, -5),
    shinR: d(66, 0, 0),
    footR: d(-14, 0, 0),
    legL: d(6, 0, 4),
    shinL: d(8, 0, 0),
    footL: d(-14, 0, 0),
    armL: d(-34, 5, 12),
    forearmL: d(-72, 0, 0),
    armR: d(14, 5, 8),
    forearmR: d(-70, 0, -8),
  },
  [0, -0.01, 0],
);

const WALK_PASS_R = v(
  {
    hips: d(0, -9, 0),
    spine: d(3, -6, 0),
    chest: d(5, -8, 0),
    neck: d(1, 6, 0),
    head: d(-3, 22, 0),
    legR: d(-14, 0, -7),
    shinR: d(26, 0, 0),
    footR: d(-12, 0, 0),
    legL: d(24, 0, 10),
    shinL: d(6, 0, 0),
    footL: d(6, 0, 0),
    armL: d(-40, 5, 12),
    forearmL: d(-76, 0, 0),
    armR: d(20, 5, 8),
    forearmR: d(-74, 0, -8),
  },
  [-0.012, 0, 0],
);

const WALK_CONTACT_LEGS: JointOverrides = {
  legL: d(-18, 0, 6),
  shinL: d(32, 0, 0),
  footL: d(-14, 0, 0),
  legR: d(16, 0, -5),
  shinR: d(6, 0, 0),
  footR: d(-18, 0, 0),
};
const WALK_CONTACT_A = v({ ...WALK_CONTACT_LEGS, chest: d(5, -10, 0), armL: d(-40, 5, 12), forearmL: d(-76, 0, 0), armR: d(20, 5, 8), forearmR: d(-74, 0, -8) }, [0, -0.034, 0]);
const WALK_CONTACT_B = v({ ...WALK_CONTACT_LEGS, chest: d(5, -10, 0), head: d(-3, 21, 0), hips: d(0, -7, 0), armL: d(-38, 5, 12), forearmL: d(-74, 0, 0), armR: d(18, 5, 8), forearmR: d(-72, 0, -8) }, [0, -0.028, 0]);

const WALK: Motion = {
  id: 'walk',
  label: '歩き',
  sublabel: 'WALK',
  duration: 0.76,
  loop: true,
  keys: [
    k(0, WALK_LIFT_L, 'easeInOutSine'),
    k(0.15, WALK_CONTACT_A, 'easeInOutSine'),
    k(0.24, WALK_PASS_L, 'easeInOutSine'),
    k(0.38, WALK_LIFT_R, 'easeInOutSine'),
    k(0.53, WALK_CONTACT_B, 'easeInOutSine'),
    k(0.62, WALK_PASS_R, 'easeInOutSine'),
    k(0.76, WALK_LIFT_L),
  ],
};

// ------------------------------------------------------------------ gyaku-zuki (right reverse punch)
// Coil tight -> load the hips -> hips lead, chest lags -> whip extension ->
// hold -> fast recoil. Impact stays inside clip 0.22-0.34 (game hit window).
const PUNCH_COIL = v(
  {
    hips: d(0, -12, 0),
    spine: d(2, -10, 0),
    chest: d(3, -16, 0),
    neck: d(2, 14, 0),
    head: d(-2, 34, 0),
    armR: d(24, 5, 11),
    forearmR: d(-92, 0, -8),
    armL: d(-44, 5, 13),
    forearmL: d(-70, 0, 0),
    legL: d(-26, 0, 8),
    shinL: d(58, 0, 0),
    footL: d(-32, 0, 0),
    legR: d(30, 0, -12),
    shinR: d(14, 0, 0),
    footR: d(-6, 0, 0),
  },
  [0, -0.09, -0.02],
);

const PUNCH_LOAD = v(
  {
    hips: d(0, -16, 0),
    spine: d(2, -12, 0),
    chest: d(3, -20, 0),
    neck: d(2, 18, 0),
    head: d(-2, 38, 0),
    armR: d(28, 5, 12),
    forearmR: d(-96, 0, -8),
    armL: d(-46, 5, 12),
    forearmL: d(-68, 0, 0),
    legL: d(-27, 0, 8),
    shinL: d(60, 0, 0),
    footL: d(-33, 0, 0),
    legR: d(32, 0, -12),
    shinR: d(12, 0, 0),
    footR: d(-4, 0, 0),
  },
  [0, -0.098, -0.03],
);

const PUNCH_DRIVE = v(
  {
    hips: d(0, 14, 0),
    spine: d(3, 8, 0),
    chest: d(5, -2, 0),
    neck: d(1, -6, 0),
    head: d(-2, -16, 0),
    armR: d(-52, 2, -20),
    forearmR: d(-38, 0, 0),
    armL: d(-38, 5, 12),
    forearmL: d(-70, 0, 0),
    legL: d(-25, 0, 8),
    shinL: d(52, 0, 0),
    footL: d(-27, 0, 0),
    legR: d(34, 0, -8),
    shinR: d(8, 0, 0),
    footR: d(2, 0, 0),
  },
  [0, -0.085, 0.02],
);

const PUNCH_IMPACT = v(
  {
    hips: d(0, 30, 0),
    spine: d(4, 14, 0),
    chest: d(8, 16, 0),
    neck: d(0, -20, 0),
    head: d(-2, -38, 0),
    // z = -52 cancels the torso yaw so the fist drives straight along +Z.
    armR: d(-88, 0, -52),
    forearmR: d(-3, 0, 0),
    handR: d(0, 0, 0),
    armL: d(24, 0, 10),
    forearmL: d(-84, 0, 0),
    legL: d(-26, 0, 8),
    shinL: d(48, 0, 0),
    footL: d(-22, 0, 0),
    legR: d(32, 0, -6),
    shinR: d(6, 0, 0),
    footR: d(10, 0, 0),
  },
  [0, -0.075, 0.06],
);

const PUNCH_HOLD: Pose = {
  joints: {
    ...PUNCH_IMPACT.joints,
    chest: d(9, 18, 0),
    armR: d(-90, 0, -54),
    forearmR: d(-1, 0, 0),
  },
  hipsPos: [0, -0.078, 0.07],
};

const PUNCH_RECOIL = v(
  {
    hips: d(0, 12, 0),
    spine: d(3, 4, 0),
    chest: d(6, 2, 0),
    neck: d(1, -4, 0),
    head: d(-2, -10, 0),
    armR: d(-48, 3, -24),
    forearmR: d(-58, 0, -6),
    armL: d(-38, 5, 12),
    forearmL: d(-75, 0, 0),
    legL: d(-24, 0, 8),
    shinL: d(53, 0, 0),
    footL: d(-29, 0, 0),
    legR: d(28, 0, -12),
    shinR: d(10, 0, 0),
    footR: d(-3, 0, 0),
  },
  [0, -0.082, 0.02],
);

const GYAKU_ZUKI: Motion = {
  id: 'gyaku-zuki',
  label: '正拳',
  sublabel: 'GYAKU-ZUKI',
  duration: 0.62,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutQuad'),
    k(0.06, PUNCH_COIL, 'easeOutQuad'),
    k(0.13, PUNCH_LOAD, 'easeInCubic'),
    k(0.19, PUNCH_DRIVE, 'easeInQuad'),
    k(0.25, PUNCH_IMPACT, 'linear'),
    k(0.3, PUNCH_HOLD, 'easeOutCubic'),
    k(0.38, PUNCH_RECOIL, 'easeOutQuart'),
    k(0.48, GUARD, 'easeInOutCubic'),
    k(0.62, GUARD),
  ],
};

// ------------------------------------------------------------------ mae-geri (right front kick, chudan)
// Settle onto the support leg -> lift -> chamber (knee up, shin folded) ->
// knee drive -> snap extension -> hold -> fold back -> plant. Impact inside clip 0.26-0.36.
const FRONT_SETTLE = v(
  {
    hips: d(0, -2, 0),
    spine: d(1, -5, 0),
    chest: d(3, -12, 0),
    neck: d(2, 8, 0),
    head: d(-2, 26, 0),
    armL: d(-42, 5, 13),
    forearmL: d(-72, 0, 0),
    armR: d(22, 5, 10),
    forearmR: d(-78, 0, -8),
    legL: d(-24, 0, 6),
    shinL: d(48, 0, 0),
    footL: d(-24, 0, 0),
    legR: d(20, 0, -10),
    shinR: d(18, 0, 0),
    footR: d(-10, 0, 0),
  },
  [0.01, -0.07, -0.01],
);

const FRONT_LIFT = v(
  {
    hips: d(0, 6, 0),
    spine: d(1, -5, 0),
    chest: d(1, -9, 0),
    neck: d(2, 4, 0),
    head: d(0, 14, 0),
    armL: d(-36, 5, 16),
    forearmL: d(-72, 0, 0),
    armR: d(22, 4, 10),
    forearmR: d(-72, 0, -8),
    legL: d(-14, 0, 5),
    shinL: d(36, 0, 0),
    footL: d(-22, 0, 0),
    legR: d(-14, 0, -6),
    shinR: d(54, 0, 0),
    footR: d(-34, 0, 0),
  },
  [0.005, -0.045, -0.005],
);

const FRONT_CHAMBER = v(
  {
    hips: d(0, 18, 0),
    spine: d(-5, -4, 0),
    chest: d(-4, -8, 0),
    neck: d(2, 2, 0),
    head: d(4, 8, 0),
    armL: d(-34, 5, 20),
    forearmL: d(-68, 0, 0),
    armR: d(24, 4, 10),
    forearmR: d(-70, 0, -8),
    legL: d(0, 0, 4),
    shinL: d(10, 0, 0),
    footL: d(-10, 0, 0),
    legR: d(-86, 0, -2),
    shinR: d(88, 0, 0),
    footR: d(20, 0, 0),
  },
  [0.025, 0, -0.005],
);

const FRONT_PREP = v(
  {
    hips: d(0, 22, 0),
    spine: d(-7, -5, 0),
    chest: d(-6, -10, 0),
    neck: d(3, 0, 0),
    head: d(5, 4, 0),
    armL: d(-32, 5, 22),
    forearmL: d(-64, 0, 0),
    armR: d(28, 4, 12),
    forearmR: d(-68, 0, -8),
    legL: d(0, 0, 4),
    shinL: d(10, 0, 0),
    footL: d(-4, 0, 0),
    legR: d(-90, 0, -2),
    shinR: d(78, 0, 0),
    footR: d(30, 0, 0),
  },
  [0.03, 0.002, 0.01],
);

const FRONT_SNAP = v(
  {
    hips: d(0, 24, 0),
    spine: d(-9, -6, 0),
    chest: d(-7, -10, 0),
    neck: d(3, 0, 0),
    head: d(6, 4, 0),
    armL: d(-30, 5, 22),
    forearmL: d(-60, 0, 0),
    armR: d(34, 4, 14),
    forearmR: d(-64, 0, -8),
    legL: d(3, 0, 4),
    shinL: d(6, 0, 0),
    footL: d(2, 0, 0),
    legR: d(-95, 0, 2),
    shinR: d(5, 0, 0),
    footR: d(74, 0, 0),
  },
  [0.035, 0.005, 0.03],
);

const FRONT_HOLD: Pose = {
  joints: { ...FRONT_SNAP.joints, legR: d(-96, 0, 2), footR: d(75, 0, 0) },
  hipsPos: [0.04, 0.008, 0.035],
};

const FRONT_RETRACT = v(
  {
    hips: d(0, 20, 0),
    spine: d(-6, -5, 0),
    chest: d(-5, -9, 0),
    neck: d(2, 2, 0),
    head: d(5, 6, 0),
    armL: d(-32, 5, 21),
    forearmL: d(-64, 0, 0),
    armR: d(28, 4, 12),
    forearmR: d(-68, 0, -8),
    legL: d(1, 0, 4),
    shinL: d(8, 0, 0),
    footL: d(-6, 0, 0),
    legR: d(-88, 0, -1),
    shinR: d(58, 0, 0),
    footR: d(42, 0, 0),
  },
  [0.03, 0, 0.005],
);

const FRONT_PLANT = v(
  {
    hips: d(0, 6, 0),
    spine: d(2, -5, 0),
    chest: d(4, -8, 0),
    neck: d(2, 5, 0),
    head: d(-3, 19, 0),
    armL: d(-38, 5, 14),
    forearmL: d(-72, 0, 0),
    armR: d(20, 5, 10),
    forearmR: d(-74, 0, -8),
    legL: d(-16, 0, 6),
    shinL: d(34, 0, 0),
    footL: d(-18, 0, 0),
    legR: d(14, 0, -8),
    shinR: d(6, 0, 0),
    footR: d(-20, 0, 0),
  },
  [0.008, -0.035, 0],
);

const MAE_GERI: Motion = {
  id: 'mae-geri',
  label: '前蹴り',
  sublabel: 'MAE-GERI',
  duration: 0.76,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutQuad'),
    k(0.04, FRONT_SETTLE, 'easeOutQuad'),
    k(0.08, FRONT_LIFT, 'easeOutCubic'),
    k(0.18, FRONT_CHAMBER, 'easeOutCubic'),
    k(0.23, FRONT_PREP, 'easeInQuad'),
    k(0.29, FRONT_SNAP, 'linear'),
    k(0.35, FRONT_HOLD, 'easeInOutCubic'),
    k(0.42, FRONT_RETRACT, 'easeOutCubic'),
    k(0.5, FRONT_CHAMBER, 'easeOutCubic'),
    k(0.6, FRONT_PLANT, 'easeOutCubic'),
    k(0.76, GUARD),
  ],
};

// ------------------------------------------------------------------ mawashi-geri (right high roundhouse)
// Settle/coil opposite -> chamber across the body -> pivot turn (hips lead,
// chest lags) -> swing across the front -> follow through to the left ->
// re-chamber -> plant. Impact inside clip 0.34-0.48.
const ROUND_SETTLE = v(
  {
    hips: d(0, -20, 0),
    spine: d(1, -12, 0),
    chest: d(3, -18, 0),
    neck: d(2, 16, 0),
    head: d(-2, 34, 0),
    armL: d(-44, 5, 14),
    forearmL: d(-74, 0, 0),
    armR: d(26, 5, 12),
    forearmR: d(-80, 0, -8),
    legL: d(-24, 0, 6),
    shinL: d(48, 0, 0),
    footL: d(-24, -15, 0),
    legR: d(26, 0, -12),
    shinR: d(16, 0, 0),
    footR: d(-8, 0, 0),
  },
  [-0.01, -0.07, -0.02],
);

const ROUND_CHAMBER = v(
  {
    hips: d(0, 22, 0),
    spine: d(1, 6, -6),
    chest: d(2, 8, -8),
    neck: d(0, -12, 3),
    head: d(0, -18, 8),
    armL: d(-26, 0, 32),
    forearmL: d(-64, 0, 0),
    armR: d(20, 0, -14),
    forearmR: d(-50, 0, 0),
    legL: d(0, 0, 3),
    shinL: d(9, 0, 0),
    footL: d(-9, 0, 0),
    legR: d(-78, 0, -48),
    shinR: d(92, 0, 0),
    footR: d(12, 0, 0),
  },
  [0.03, 0, 0],
);

const ROUND_TURN = v(
  {
    hips: d(0, 28, 0),
    spine: d(1, 8, -9),
    chest: d(1, 2, -11),
    neck: d(0, -14, 6),
    head: d(0, -28, 12),
    armL: d(-48, 0, 38),
    forearmL: d(-78, 0, 0),
    armR: d(26, 0, -15),
    forearmR: d(-48, 0, 0),
    legL: d(1, 0, 3),
    shinL: d(7, 0, 0),
    footL: d(-9, -20, 14),
    legR: d(-92, 0, -22),
    shinR: d(95, 0, 0),
    footR: d(16, 0, 0),
  },
  [0.045, 0.002, 0.01],
);

const ROUND_IMPACT = v(
  {
    hips: d(0, 25, 0),
    spine: d(1, 8, -13),
    chest: d(0, 8, -15),
    neck: d(0, -12, 10),
    head: d(0, -28, 18),
    armL: d(18, 0, 55),
    forearmL: d(-35, 0, 0),
    armR: d(30, 0, -12),
    forearmR: d(-40, 0, 0),
    legL: d(2, 0, 3),
    shinL: d(9, 0, 0),
    footL: d(-11, 0, 0),
    legR: d(-118, 0, -16),
    shinR: d(4, 0, 0),
    footR: d(84, 0, 0),
  },
  [0.055, 0.005, 0.02],
);

const ROUND_FOLLOW = v(
  {
    hips: d(0, 48, 0),
    spine: d(1, 12, -12),
    chest: d(2, 10, -13),
    neck: d(0, -18, 10),
    head: d(0, -36, 16),
    armL: d(14, 0, 52),
    forearmL: d(-30, 0, 0),
    armR: d(38, 0, -18),
    forearmR: d(-48, 0, 0),
    legL: d(3, 0, 3),
    shinL: d(9, 0, 0),
    footL: d(-12, 0, 0),
    legR: d(-104, 0, 4),
    shinR: d(18, 0, 0),
    footR: d(62, 0, 0),
  },
  [0.06, 0, 0.025],
);

const ROUND_RETRACT = v(
  {
    hips: d(0, 26, 0),
    spine: d(1, 8, -7),
    chest: d(2, 8, -9),
    neck: d(0, -14, 4),
    head: d(0, -20, 9),
    armL: d(-24, 0, 34),
    forearmL: d(-60, 0, 0),
    armR: d(22, 0, -12),
    forearmR: d(-50, 0, 0),
    legL: d(0, 0, 3),
    shinL: d(9, 0, 0),
    footL: d(-9, 0, 0),
    legR: d(-82, 0, -44),
    shinR: d(90, 0, 0),
    footR: d(14, 0, 0),
  },
  [0.035, 0, 0],
);

const ROUND_PLANT = v(
  {
    hips: d(0, 8, 0),
    spine: d(2, -5, 0),
    chest: d(8, -8, 0),
    neck: d(2, 5, 0),
    head: d(-3, 18, 0),
    armL: d(-36, 5, 14),
    forearmL: d(-72, 0, 0),
    armR: d(20, 5, 10),
    forearmR: d(-74, 0, -8),
    legL: d(-16, 0, 6),
    shinL: d(34, 0, 0),
    footL: d(-18, 0, 0),
    legR: d(14, 0, -8),
    shinR: d(6, 0, 0),
    footR: d(-20, 0, 0),
  },
  [0.015, -0.04, 0],
);

const MAWASHI_GERI: Motion = {
  id: 'mawashi-geri',
  label: '回し蹴り',
  sublabel: 'MAWASHI-GERI',
  duration: 0.98,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutQuad'),
    k(0.07, ROUND_SETTLE, 'easeOutQuad'),
    k(0.2, ROUND_CHAMBER, 'easeOutCubic'),
    k(0.29, ROUND_TURN, 'easeInQuad'),
    k(0.38, ROUND_IMPACT, 'easeOutQuart'),
    k(0.5, ROUND_FOLLOW, 'easeInOutCubic'),
    k(0.66, ROUND_RETRACT, 'easeOutCubic'),
    k(0.82, ROUND_PLANT, 'easeOutCubic'),
    k(0.98, GUARD),
  ],
};

export const MOTIONS: Motion[] = [IDLE, WALK, GYAKU_ZUKI, MAE_GERI, MAWASHI_GERI];