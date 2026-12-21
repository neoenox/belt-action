import { defineMotion, type EasingName, type Keyframe, type Motion } from './animation';
import { d, type JointName, type Pose, type Vec3 } from './poses';

export type JointOverrides = Partial<Record<JointName, Vec3>>;

/**
 * Karate guard (kamae): left foot forward, right fist chambered at the hip,
 * left fist up in front of the chest, torso bladed to the right.
 *
 * Conventions — rig faces +Z, character's left is +X, Euler order XYZ:
 *  - limbs hang along -Y: negative X swings a limb forward (+Z).
 *  - torso/neck/head point along +Y: positive X leans forward, positive Y yaws
 *    toward the character's left (+X), negative Z leans left.
 *  - flat foot: leg.x + shin.x + foot.x = 0. Positive sum = toe-down (heel raised).
 */

// Hip-to-sole distance calibration: a flat-planted leg has
// 0.41*cos(thigh) + 0.39*cos(absShin) = hipsPos.y + 0.80 (sole on the floor).
const FLAT_DROP = 0.8;

/** Lead (left) leg planted flat, with the thigh `thigh` degrees forward (negative = forward). */
function frontLeg(y: number, thigh: number, z = 5): JointOverrides {
  const drop = y + FLAT_DROP;
  const cosAbs = (drop - 0.41 * Math.cos((thigh * Math.PI) / 180)) / 0.39;
  const absShin = (Math.acos(Math.min(1, Math.max(-1, cosAbs))) * 180) / Math.PI;
  return {
    legL: d(thigh, 0, z),
    shinL: d(absShin - thigh, 0, 0),
    footL: d(-absShin, 0, 0),
  };
}

/** Rear (right) leg planted flat behind with a natural knee bend (shin flexes
 *  backward from the thigh). The thigh angle is solved so the sole stays on the
 *  floor at hip height `y`: 0.41*cos(T) + 0.39*cos(T+flex) = y + FLAT_DROP. */
function rearLeg(y: number, z = -10): JointOverrides {
  const drop = y + FLAT_DROP;
  const flex = 14;
  let bestT = 0;
  let bestErr = Infinity;
  for (let t = 40; t >= 0; t -= 0.25) {
    const vert = 0.41 * Math.cos((t * Math.PI) / 180) + 0.39 * Math.cos(((t + flex) * Math.PI) / 180);
    const err = Math.abs(vert - drop);
    if (err < bestErr) {
      bestErr = err;
      bestT = t;
    }
  }
  return {
    legR: d(bestT, 0, z),
    shinR: d(flex, 0, 0),
    footR: d(-(bestT + flex), 0, 0),
  };
}

const GUARD_BODY: JointOverrides = {
  hips: d(0, -8, 0),
  spine: d(3, -6, 0),
  chest: d(5, -8, 0),
  neck: d(2, 10, 0),
  head: d(-8, 17, 1),
  armL: d(-24, 8, 8),
  forearmL: d(-100, 0, 4),
  handL: d(0, 0, 0),
  armR: d(16, -4, -8),
  forearmR: d(-86, 0, 6),
  handR: d(0, 0, 0),
};

/** Stance pose: guard body + overrides, lead leg planted flat and rear toe grounded for hip height y. */
export function stance(pos: Vec3, overrides: JointOverrides = {}, thigh = -38, rearZ = -10): Pose {
  const y = pos[1];
  return {
    joints: {
      ...GUARD_BODY,
      ...frontLeg(y, thigh),
      ...rearLeg(y, rearZ),
      ...overrides,
    },
    hipsPos: pos,
  };
}

const GUARD: Pose = stance([0.008, -0.088, 0.01]);

/** A stance (guard) based pose with a few joints overridden. */
export function guardPose(overrides: JointOverrides = {}, hipsPos?: Vec3): Pose {
  return { joints: { ...GUARD.joints, ...overrides }, hipsPos: hipsPos ?? GUARD.hipsPos };
}
function k(time: number, value: Pose, easing?: EasingName): Keyframe {
  return easing ? { time, pose: value, easing } : { time, pose: value };
}

// ------------------------------------------------------------------ idle (natural standing, 3.2s loop)
// Relaxed upright stance: feet together under the body, arms hanging loose.
// Relaxed -> inhale (chest lifts a touch) -> relaxed -> exhale sink -> small
// weight shift onto one foot -> relaxed. Fighting poses (attacks/hurt) still
// start from GUARD.
const RELAXED_JOINTS: JointOverrides = {
  hips: d(0, -2, 0),
  spine: d(1, -2, 0),
  chest: d(2, -3, 0),
  neck: d(0, 3, 0),
  head: d(-1, 4, 0),
  armL: d(-4, 2, 10),
  forearmL: d(-20, 0, 2),
  handL: d(0, 0, 0),
  armR: d(-2, -2, -10),
  forearmR: d(-18, 0, -2),
  handR: d(0, 0, 0),
  legL: d(-3, 0, 6),
  shinL: d(4, 0, 0),
  footL: d(-1, 0, 0),
  legR: d(3, 0, -6),
  shinR: d(1, 0, 0),
  footR: d(-4, 0, 0),
};

function relaxed(overrides: JointOverrides = {}, hipsPos: Vec3 = [0, 0, 0]): Pose {
  return { joints: { ...RELAXED_JOINTS, ...overrides }, hipsPos };
}

const RELAXED = relaxed();

const IDLE_INHALE = relaxed(
  {
    spine: d(0, -2, 0),
    chest: d(1, -3, 0),
    neck: d(-1, 3, 0),
    head: d(-2, 4, 0),
    armL: d(-6, 2, 12),
    armR: d(-4, -2, -12),
  },
  [0, 0.004, 0],
);

// Exhale: the chest drops and the knees soften a touch.
const IDLE_EXHALE = relaxed(
  {
    spine: d(2.5, -2, 0),
    chest: d(4, -3, 0),
    neck: d(1, 3, 0),
    head: d(0, 4, 0),
    armL: d(-2, 2, 9),
    armR: d(0, -2, -9),
  },
  [0, -0.004, 0],
);


const IDLE = defineMotion({
  id: 'idle',
  label: '待機',
  sublabel: 'IDLE',
  duration: 3.2,
  loop: true,
  keys: [
    k(0, RELAXED, 'easeInOutSine'),
    k(0.8, IDLE_INHALE, 'easeInOutSine'),
    k(1.6, RELAXED, 'easeInOutSine'),
    k(2.0, IDLE_EXHALE, 'easeInOutSine'),
    k(2.8, RELAXED, 'easeInOutSine'),
    k(3.2, RELAXED),
  ],
});
// ------------------------------------------------------------------ walk (feminine walk in place, 0.72s loop)
// Cycle 0.72s, stance foot travels 0.68m in 0.36s -> natural ground speed 1.9 m/s.
// The pelvis shifts over the supporting foot with a soft lateral sway and pelvic
// tilt, the torso counter-rotates against it, knees stay softly flexed, steps
// are a touch narrower and arms swing close to the body with bent elbows.
const WALK_CONTACT_L = stance([0.012, -0.05, 0], {
  hips: d(0, -5, -2),
  spine: d(3, 3.5, 1.2),
  chest: d(4, 5.3, 1.8),
  neck: d(1, -2, -1),
  head: d(-4, -2.5, 0),
  armL: d(26, 4, 17),
  forearmL: d(-38, 0, 0),
  armR: d(-34, -2, -18),
  forearmR: d(-30, 0, 4),
  legL: d(-26, 0, 2),
  shinL: d(24, 0, 0),
  footL: d(-2, 0, 0),
  legR: d(13, 0, -3),
  shinR: d(30, 0, 0),
  footR: d(0, 0, 0),
});

// Heel lowers onto the floor; weight starts moving over the lead leg.
const WALK_DOWN_L = stance([0.032, -0.046, 0.001], {
  hips: d(0, -3, -2.2),
  spine: d(4, 2.2, 1.2),
  chest: d(5, 4.0, 2),
  neck: d(1, -0.7, 0.4),
  head: d(-4.5, -1, 0.3),
  armL: d(22, 4, 17),
  forearmL: d(-40, 0, 0),
  armR: d(-29, -2, -18),
  forearmR: d(-32, 0, 4),
  legL: d(-23, 0, 2),
  shinL: d(30, 0, 0),
  footL: d(-1, 0, 0),
  legR: d(0, 0, -3),
  shinR: d(60, 0, 0),
  footR: d(-40, 0, 0),
});

// Weight is fully over the left leg; the lead knee flexes a little.
const WALK_LOAD_L = stance([0.044, -0.05, 0.002], {
  hips: d(0, -2, -2.5),
  spine: d(4.5, 1, 1.4),
  chest: d(6, 1.9, 2.2),
  neck: d(1, -0.3, 0.7),
  head: d(-5, -0.5, 0.2),
  armL: d(18, 4, 17),
  forearmL: d(-42, 0, 0),
  armR: d(-24, -2, -18),
  forearmR: d(-34, 0, 4),
  legL: d(-23, 0, 2),
  shinL: d(48, 0, 0),
  footL: d(-12, 0, 0),
  legR: d(-7, 0, -3),
  shinR: d(60, 0, 0),
  footR: d(-38, 0, 0),
});

// Mid-stance over the left foot: the pelvis is highest and stays over the foot.
const WALK_PASS_L = stance([0.046, -0.024, 0.004], {
  hips: d(0, 0, -2.5),
  spine: d(5, 0, 1.5),
  chest: d(7, 0, 2.5),
  neck: d(1, 0, -0.8),
  head: d(-5.5, 0, 0),
  armL: d(-2, 4, 17),
  forearmL: d(-45, 0, 0),
  armR: d(-2, -2, -18),
  forearmR: d(-45, 0, 4),
  legL: d(-6, 0, 2),
  shinL: d(36, 0, 0),
  footL: d(-18, 0, 0),
  legR: d(-19, 0, -3),
  shinR: d(55, 0, 0),
  footR: d(-26, 0, 0),
});

// The left heel peels off behind while the right leg reaches forward.
const WALK_REACH_L = stance([0.034, 0.0, 0.002], {
  hips: d(0, 2, -1.2),
  spine: d(4, -1.7, 0.6),
  chest: d(6, -3.1, 1.1),
  neck: d(1, 0.5, 0.3),
  head: d(-5, 0.7, -0.2),
  armL: d(-30, 3, 17),
  forearmL: d(-34, 0, -2),
  armR: d(22, -3, -18),
  forearmR: d(-40, 0, 2),
  legL: d(6, 0, 2),
  shinL: d(20, 0, 0),
  footL: d(-2, 0, 0),
  legR: d(-27, 0, -3),
  shinR: d(36, 0, 0),
  footR: d(-10, 0, 0),
});

const WALK_CONTACT_R = stance([-0.012, -0.05, 0], {
  hips: d(0, 5, 2),
  spine: d(3, -3.5, -1.2),
  chest: d(4, -5.3, -1.8),
  neck: d(1, 2, 1),
  head: d(-4, 2.5, 0),
  armL: d(-34, 2, 18),
  forearmL: d(-30, 0, -4),
  armR: d(26, -4, -17),
  forearmR: d(-38, 0, 0),
  legL: d(13, 0, 3),
  shinL: d(30, 0, 0),
  footL: d(0, 0, 0),
  legR: d(-26, 0, -2),
  shinR: d(24, 0, 0),
  footR: d(-2, 0, 0),
});

const WALK_DOWN_R = stance([-0.032, -0.046, 0.001], {
  hips: d(0, 3, 2.2),
  spine: d(4, -2.2, -1.2),
  chest: d(5, -4.0, -2),
  neck: d(1, 0.7, -0.4),
  head: d(-4.5, 1, -0.3),
  armL: d(-29, 2, 18),
  forearmL: d(-32, 0, -4),
  armR: d(22, -4, -17),
  forearmR: d(-40, 0, 0),
  legL: d(0, 0, 3),
  shinL: d(60, 0, 0),
  footL: d(-40, 0, 0),
  legR: d(-23, 0, -2),
  shinR: d(30, 0, 0),
  footR: d(-1, 0, 0),
});

const WALK_LOAD_R = stance([-0.044, -0.05, 0.002], {
  hips: d(0, 2, 2.5),
  spine: d(4.5, -1, -1.4),
  chest: d(6, -1.9, -2.2),
  neck: d(1, 0.3, -0.7),
  head: d(-5, 0.5, -0.2),
  armL: d(-24, 2, 18),
  forearmL: d(-34, 0, -4),
  armR: d(18, -4, -17),
  forearmR: d(-42, 0, 0),
  legL: d(-7, 0, 3),
  shinL: d(60, 0, 0),
  footL: d(-38, 0, 0),
  legR: d(-23, 0, -2),
  shinR: d(48, 0, 0),
  footR: d(-12, 0, 0),
});

const WALK_PASS_R = stance([-0.046, -0.024, 0.004], {
  hips: d(0, 0, 2.5),
  spine: d(5, 0, -1.5),
  chest: d(7, 0, -2.5),
  neck: d(1, 0, 0.8),
  head: d(-5.5, 0, 0),
  armL: d(-2, 2, 18),
  forearmL: d(-45, 0, -4),
  armR: d(-2, -4, -17),
  forearmR: d(-45, 0, 0),
  legL: d(-19, 0, 3),
  shinL: d(55, 0, 0),
  footL: d(-26, 0, 0),
  legR: d(-6, 0, -2),
  shinR: d(36, 0, 0),
  footR: d(-18, 0, 0),
});

const WALK_REACH_R = stance([-0.034, 0.0, 0.002], {
  hips: d(0, -2, 1.2),
  spine: d(4, 1.7, -0.6),
  chest: d(6, 3.1, -1.1),
  neck: d(1, -0.5, -0.3),
  head: d(-5, -0.7, 0.2),
  armL: d(22, 3, 18),
  forearmL: d(-40, 0, -2),
  armR: d(-30, -3, -17),
  forearmR: d(-34, 0, 2),
  legL: d(-27, 0, 3),
  shinL: d(36, 0, 0),
  footL: d(-10, 0, 0),
  legR: d(6, 0, -2),
  shinR: d(20, 0, 0),
  footR: d(-2, 0, 0),
});

export const WALK_GROUND_SPEED = 1.9;

const WALK = defineMotion({
  id: 'walk',
  label: '歩き',
  sublabel: 'WALK',
  duration: 0.72,
  loop: true,
  keys: [
    k(0, WALK_CONTACT_L, 'easeInOutSine'),
    k(0.048, WALK_DOWN_L, 'easeInOutSine'),
    k(0.096, WALK_LOAD_L, 'easeInOutSine'),
    k(0.18, WALK_PASS_L, 'easeInOutSine'),
    k(0.27, WALK_REACH_L, 'easeInOutSine'),
    k(0.36, WALK_CONTACT_R, 'easeInOutSine'),
    k(0.408, WALK_DOWN_R, 'easeInOutSine'),
    k(0.456, WALK_LOAD_R, 'easeInOutSine'),
    k(0.54, WALK_PASS_R, 'easeInOutSine'),
    k(0.63, WALK_REACH_R, 'easeInOutSine'),
    k(0.72, WALK_CONTACT_L),
  ],
});
// ------------------------------------------------------------------ gyaku-zuki (right reverse punch, 0.62s, impact 0.22-0.34)
// Coil -> load -> hips drive the punch -> full extension (impact) -> hold ->
// recoil elbow-first -> settle back into guard.
const PUNCH_COIL = stance(
  [-0.028, -0.068, -0.028],
  {
    hips: d(0, -16, 0),
    spine: d(2, -8, 1.5),
    chest: d(3, -11, 2),
    neck: d(2, 13, 0),
    head: d(-3, 21, 1),
    armR: d(22, -4, -8),
    forearmR: d(-96, 0, 6),
    armL: d(-26, 8, 8),
    forearmL: d(-96, 0, 4),
  },
  -21,
);

const PUNCH_LOAD = stance(
  [-0.04, -0.075, -0.042],
  {
    hips: d(0, -20, 0),
    spine: d(2, -10, 2),
    chest: d(3, -14, 2.5),
    neck: d(2, 16, 0),
    head: d(-3, 26, 1),
    armR: d(26, -4, -8),
    forearmR: d(-100, 0, 6),
    armL: d(-28, 8, 8),
    forearmL: d(-92, 0, 4),
  },
  -22,
);

const PUNCH_DRIVE = stance(
  [0.012, -0.07, 0.03],
  {
    hips: d(0, 4, 0),
    spine: d(3, 2, 0),
    chest: d(4, -4, 0),
    neck: d(1, 2, 0),
    head: d(-3, 6, 0),
    armR: d(-14, -2, -18),
    forearmR: d(-78, 0, 4),
    armL: d(-22, 6, 10),
    forearmL: d(-96, 0, 4),
    legR: d(30, 0, -8),
    shinR: d(8, 0, 0),
    footR: d(-4, 0, 0),
  },
  -22,
);

const PUNCH_IMPACT = stance(
  [0.04, -0.064, 0.072],
  {
    hips: d(0, 24, 0),
    spine: d(4, 10, 0),
    chest: d(8, 13, 0),
    neck: d(0, -14, 0),
    head: d(-3, -26, 0),
    armR: d(-86, 2, -36),
    forearmR: d(-4, 0, 0),
    handR: d(0, -35, 0),
    armL: d(26, 4, 8),
    forearmL: d(-88, 0, 4),
    legL: d(-26, 18, 5),
    legR: d(32, 0, -8),
    shinR: d(0, 0, 0),
    footR: d(0, 0, 0),
  },
  -26,
);

// Follow-through: the shoulder pushes a touch further and the torso keeps turning.
const PUNCH_FOLLOW = stance(
  [0.048, -0.062, 0.086],
  {
    hips: d(0, 27, 0),
    spine: d(5, 11, 0),
    chest: d(9, 14, 0),
    neck: d(0, -15, 0),
    head: d(-3, -28, 0),
    armR: d(-90, 2, -37),
    forearmR: d(-1, 0, 0),
    handR: d(0, -40, 0),
    armL: d(29, 4, 8),
    forearmL: d(-85, 0, 4),
    legL: d(-27, 22, 5),
    legR: d(33, 0, -8),
    shinR: d(2, 0, 0),
    footR: d(-1, 0, 0),
  },
  -27,
);

const PUNCH_HOLD: Pose = {
  joints: {
    ...PUNCH_FOLLOW.joints,
    hips: d(0, 26, 0),
    chest: d(9, 14, 0),
    armR: d(-89, 2, -37),
    forearmR: d(-2, 0, 0),
  },
  hipsPos: [0.046, -0.064, 0.082],
};

// Recoil: the elbow retracts first while the torso is still open.
const PUNCH_RECOIL = stance(
  [0.022, -0.068, 0.045],
  {
    hips: d(0, 12, 0),
    spine: d(3, 4, 0),
    chest: d(5, 3, 0),
    neck: d(1, 0, 0),
    head: d(-3, 0, 0),
    armR: d(-52, 2, -22),
    forearmR: d(-78, 0, 4),
    armL: d(0, 6, 10),
    forearmL: d(-106, 0, 4),
    legR: d(30, 0, -10),
    shinR: d(4, 0, 0),
    footR: d(2, 0, 0),
  },
  -24,
);

// Unwind overshoots slightly past the guard before settling.
const PUNCH_UNWIND = stance(
  [-0.01, -0.065, 0],
  {
    hips: d(0, -14, 0),
    spine: d(2, -7, 0),
    chest: d(4, -9, 0),
    neck: d(2, 9, 0),
    head: d(-3, 19, 1),
    armR: d(22, -4, -8),
    forearmR: d(-92, 0, 6),
    armL: d(-27, 8, 8),
    forearmL: d(-98, 0, 4),
  },
  -20,
);

const PUNCH_SETTLE = stance(
  [0.004, -0.062, 0.004],
  {
    spine: d(2, -4, 0),
    chest: d(4, -6, 0),
    neck: d(2, 8, 0),
    head: d(-3, 14, 1),
    armR: d(10, -4, -8),
    forearmR: d(-78, 0, 6),
    armL: d(-22, 8, 8),
    forearmL: d(-102, 0, 4),
  },
  -20,
);

const GYAKU_ZUKI = defineMotion({
  id: 'gyaku-zuki',
  label: '正拳',
  sublabel: 'GYAKU-ZUKI',
  duration: 0.62,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.07, PUNCH_COIL, 'easeInOutSine'),
    k(0.12, PUNCH_LOAD, 'easeInOutSine'),
    k(0.17, PUNCH_DRIVE, 'easeInOutSine'),
    k(0.25, PUNCH_IMPACT, 'easeInOutSine'),
    k(0.30, PUNCH_FOLLOW, 'easeInOutSine'),
    k(0.34, PUNCH_HOLD, 'easeInOutSine'),
    k(0.42, PUNCH_RECOIL, 'easeInOutSine'),
    k(0.50, PUNCH_UNWIND, 'easeInOutSine'),
    k(0.56, PUNCH_SETTLE, 'easeInOutSine'),
    k(0.62, GUARD),
  ],
});

// ------------------------------------------------------------------ mae-geri (right front kick, 0.76s, impact 0.26-0.36)
// Shift weight to the left leg -> rear foot lifts -> knee chambers high ->
// knee drives out and the shin snaps straight (impact) -> hold -> fold back ->
// knee lowers -> foot plants -> settle.
const FRONT_SHIFT = stance(
  [0.04, -0.05, -0.008],
  {
    hips: d(0, -6, 0),
    spine: d(2, -4, -1.5),
    chest: d(3, -6, -2),
    neck: d(2, 8, 0),
    head: d(-2, 13, 1),
    armL: d(-26, 8, 8),
    forearmL: d(-98, 0, 4),
    armR: d(16, -4, -8),
    forearmR: d(-86, 0, 6),
    legR: d(20, 0, -8),
    shinR: d(26, 0, 0),
    footR: d(-34, 0, 0),
  },
  -18,
);

// Rear foot peels off: heel first, knee folds, toes clear the floor.
const FRONT_LIFT = stance(
  [0.05, -0.03, -0.01],
  {
    hips: d(0, 2, 0),
    spine: d(0, -2, 0),
    chest: d(0, -4, 0),
    neck: d(2, 5, 0),
    head: d(0, 9, 1),
    armL: d(-28, 8, 10),
    forearmL: d(-94, 0, 4),
    armR: d(18, -4, -10),
    forearmR: d(-84, 0, 6),
    legR: d(-10, 0, -6),
    shinR: d(64, 0, 0),
    footR: d(-28, 0, 0),
  },
  -12,
);

const FRONT_CHAMBER = stance(
  [0.056, 0.045, -0.012],
  {
    hips: d(0, 6, 0),
    spine: d(-3, -2, -2),
    chest: d(-4, -4, -3),
    neck: d(2, 2, 0),
    head: d(1, 2, 0),
    armL: d(-34, 8, 14),
    forearmL: d(-88, 0, 4),
    armR: d(22, -4, -12),
    forearmR: d(-80, 0, 6),
    legR: d(-82, 0, -4),
    shinR: d(108, 0, 0),
    footR: d(14, 0, 0),
    footL: d(22, 0, 0),
  },
  -3,
);

const FRONT_DRIVE = stance(
  [0.06, 0.05, 0.002],
  {
    hips: d(0, 8, 0),
    spine: d(-5, -2, 0),
    chest: d(-5, -4, 0),
    neck: d(2, 0, 0),
    head: d(2, 0, 0),
    armL: d(-35, 8, 15),
    forearmL: d(-86, 0, 4),
    armR: d(24, -4, -13),
    forearmR: d(-78, 0, 6),
    legR: d(-92, 0, -2),
    shinR: d(62, 0, 0),
    footR: d(34, 0, 0),
    footL: d(24, 0, 0),
  },
  0,
);

const FRONT_SNAP = stance(
  [0.06, 0.05, 0.016],
  {
    hips: d(0, 10, 0),
    spine: d(-7, -3, -1.5),
    chest: d(-6, -5, -2),
    neck: d(3, 0, 0),
    head: d(3, 2, 0),
    armL: d(-36, 8, 16),
    forearmL: d(-84, 0, 4),
    armR: d(26, -4, -14),
    forearmR: d(-76, 0, 6),
    legR: d(-112, 0, 0),
    shinR: d(3, 0, 0),
    footR: d(72, 0, 0),
    footL: d(24, 0, 0),
  },
  0,
);

// Follow-through: the kick reaches slightly further and the torso leans away.
const FRONT_HOLD: Pose = {
  joints: {
    ...FRONT_SNAP.joints,
    spine: d(-8, -3, 0),
    chest: d(-7, -5, 0),
    armL: d(-37, 8, 17),
    forearmL: d(-82, 0, 4),
    armR: d(27, -4, -15),
    forearmR: d(-74, 0, 6),
    legR: d(-116, 0, 0),
    shinR: d(0, 0, 0),
    footR: d(70, 0, 0),
  },
  hipsPos: [0.06, 0.046, 0.022],
};

const FRONT_RETRACT = stance(
  [0.052, 0.03, 0.006],
  {
    hips: d(0, 8, 0),
    spine: d(-3, -2, 0),
    chest: d(-2, -4, 0),
    neck: d(2, 2, 0),
    head: d(2, 4, 0),
    armL: d(-32, 8, 12),
    forearmL: d(-88, 0, 4),
    armR: d(22, -4, -12),
    forearmR: d(-80, 0, 6),
    legR: d(-84, 0, -2),
    shinR: d(86, 0, 0),
    footR: d(28, 0, 0),
    footL: d(16, 0, 0),
  },
  0,
);

const FRONT_DESCEND = stance(
  [0.032, -0.04, -0.004],
  {
    hips: d(0, 4, 0),
    spine: d(0, -4, 0),
    chest: d(2, -6, 0),
    neck: d(2, 5, 0),
    head: d(0, 10, 1),
    armL: d(-29, 8, 10),
    forearmL: d(-93, 0, 4),
    armR: d(19, -4, -9),
    forearmR: d(-83, 0, 6),
    legR: d(-24, 0, -6),
    shinR: d(48, 0, 0),
    footR: d(-20, 0, 0),
  },
  -14,
);

// The foot plants and the knees compress under the landing weight.
const FRONT_PLANT = stance(
  [0.008, -0.074, 0],
  {
    hips: d(0, -2, 0),
    spine: d(3, -5, 0),
    chest: d(5, -7, 0),
    neck: d(2, 8, 0),
    head: d(-2, 14, 1),
    armL: d(-27, 8, 8),
    forearmL: d(-94, 0, 4),
    armR: d(12, -4, -8),
    forearmR: d(-80, 0, 6),
    legR: d(18, 0, -9),
    shinR: d(30, 0, 0),
    footR: d(-22, 0, 0),
  },
  -22,
);

// The landing rebounds a little before settling into the guard.
const FRONT_SETTLE = stance(
  [0.0, -0.055, 0],
  {
    spine: d(2, -6, 0),
    chest: d(4, -8, 0),
    neck: d(2, 10, 0),
    head: d(-3, 16, 1),
    armL: d(-25, 8, 8),
    forearmL: d(-99, 0, 4),
    armR: d(17, -4, -8),
    forearmR: d(-85, 0, 6),
  },
  -19,
);

const MAE_GERI = defineMotion({
  id: 'mae-geri',
  label: '前蹴り',
  sublabel: 'MAE-GERI',
  duration: 0.76,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.07, FRONT_SHIFT, 'easeInOutSine'),
    k(0.12, FRONT_LIFT, 'easeInOutSine'),
    k(0.20, FRONT_CHAMBER, 'easeInOutSine'),
    k(0.26, FRONT_DRIVE, 'easeInQuad'),
    k(0.34, FRONT_SNAP, 'easeInOutSine'),
    k(0.40, FRONT_HOLD, 'easeInOutSine'),
    k(0.49, FRONT_RETRACT, 'easeInOutSine'),
    k(0.58, FRONT_DESCEND, 'easeInOutSine'),
    k(0.65, FRONT_PLANT, 'easeInOutSine'),
    k(0.71, FRONT_SETTLE, 'easeInOutSine'),
    k(0.76, GUARD),
  ],
});

// ------------------------------------------------------------------ mawashi-geri (right high roundhouse, 0.98s, impact 0.34-0.48)
// Coil -> rise onto the pivot leg -> knee chambers out -> hips whip through ->
// leg sweeps across at head height (impact) -> follow through -> fold back ->
// lower -> plant -> settle.
const ROUND_COIL = stance(
  [0.04, -0.078, -0.022],
  {
    hips: d(0, -16, 0),
    spine: d(2, -9, -1.5),
    chest: d(3, -12, -2),
    neck: d(2, 13, 0),
    head: d(-3, 22, 1),
    armL: d(-30, 8, 10),
    forearmL: d(-96, 0, 4),
    armR: d(22, -4, -8),
    forearmR: d(-92, 0, 6),
  },
  -22,
);

const ROUND_RISE = stance(
  [0.052, -0.04, -0.012],
  {
    hips: d(0, -8, 0),
    spine: d(1, -5, -2),
    chest: d(2, -7, -3),
    neck: d(1, 8, 1),
    head: d(-1, 12, 2),
    armL: d(-34, 8, 14),
    forearmL: d(-92, 0, 4),
    armR: d(20, -6, -10),
    forearmR: d(-86, 0, 6),
    legR: d(18, 0, -10),
    shinR: d(32, 0, 0),
    footR: d(-24, 0, 0),
  },
  -16,
);

const ROUND_CHAMBER = stance(
  [0.062, 0.045, -0.004],
  {
    hips: d(0, 14, 0),
    spine: d(0, 4, -6),
    chest: d(0, 5, -8),
    neck: d(0, -8, 3),
    head: d(0, -14, 5),
    armL: d(-22, 4, 30),
    forearmL: d(-68, 0, 4),
    armR: d(14, -2, -12),
    forearmR: d(-60, 0, 4),
    legR: d(-55, 0, -72),
    shinR: d(102, 0, 0),
    footR: d(10, 0, 0),
    footL: d(22, 0, 0),
  },
  1,
);

const ROUND_TURN = stance(
  [0.064, 0.055, 0.008],
  {
    hips: d(0, 44, 0),
    spine: d(0, 8, -9),
    chest: d(0, 7, -11),
    neck: d(0, -12, 6),
    head: d(0, -22, 10),
    armL: d(-14, 0, 42),
    forearmL: d(-56, 0, 4),
    armR: d(24, 0, -16),
    forearmR: d(-46, 0, 4),
    legR: d(-100, 0, -40),
    shinR: d(40, 0, 0),
    footR: d(30, 0, 0),
    footL: d(26, 0, 0),
  },
  1,
);

const ROUND_IMPACT = stance(
  [0.066, 0.06, 0.016],
  {
    hips: d(0, 66, 0),
    spine: d(-1, 10, -13),
    chest: d(-1, 9, -14),
    neck: d(0, -16, 8),
    head: d(0, -28, 14),
    armL: d(8, 0, 52),
    forearmL: d(-42, 0, 4),
    armR: d(34, 0, -20),
    forearmR: d(-48, 0, 4),
    legR: d(-135, 0, -22),
    shinR: d(3, 0, 0),
    footR: d(80, 0, 0),
    footL: d(28, 0, 0),
  },
  2,
);

// Follow-through: the leg keeps sweeping across and the torso keeps turning.
const ROUND_FOLLOW = stance(
  [0.07, 0.055, 0.02],
  {
    hips: d(0, 78, 0),
    spine: d(-1, 10, -14),
    chest: d(0, 9, -15),
    neck: d(0, -18, 8),
    head: d(0, -30, 15),
    armL: d(16, 0, 46),
    forearmL: d(-46, 0, 4),
    armR: d(38, 0, -24),
    forearmR: d(-52, 0, 4),
    legR: d(-122, 0, 8),
    shinR: d(20, 0, 0),
    footR: d(46, 0, 0),
    footL: d(26, 0, 0),
  },
  2,
);

// After the sweep: the body is still turned while the leg starts folding back.
const ROUND_AFTER = stance(
  [0.062, 0.04, 0.014],
  {
    hips: d(0, 58, 0),
    spine: d(-1, 8, -10),
    chest: d(0, 7, -11),
    neck: d(0, -14, 6),
    head: d(0, -22, 10),
    armL: d(2, 2, 40),
    forearmL: d(-52, 0, 4),
    armR: d(28, 0, -16),
    forearmR: d(-52, 0, 4),
    legR: d(-92, 0, -8),
    shinR: d(52, 0, 0),
    footR: d(30, 0, 0),
    footL: d(20, 0, 0),
  },
  -2,
);

const ROUND_RETRACT = stance(
  [0.048, 0.03, 0.006],
  {
    hips: d(0, 30, 0),
    spine: d(1, 6, -6),
    chest: d(2, 6, -7),
    neck: d(0, -10, 3),
    head: d(0, -16, 6),
    armL: d(-20, 2, 34),
    forearmL: d(-58, 0, 4),
    armR: d(22, 0, -12),
    forearmR: d(-52, 0, 4),
    legR: d(-76, 0, -26),
    shinR: d(92, 0, 0),
    footR: d(12, 0, 0),
  },
  -4,
);

const ROUND_DESCEND = stance(
  [0.03, -0.052, 0],
  {
    hips: d(0, 8, 0),
    spine: d(2, -3, -2),
    chest: d(4, -5, -3),
    neck: d(2, 2, 1),
    head: d(-1, 8, 2),
    armL: d(-30, 6, 16),
    forearmL: d(-78, 0, 4),
    armR: d(18, 2, -8),
    forearmR: d(-78, 0, 6),
    legR: d(-20, 0, -8),
    shinR: d(46, 0, 0),
    footR: d(-26, 0, 0),
  },
  -16,
);

// The pivoting foot plants and the body compresses into the landing.
const ROUND_PLANT = stance(
  [0.008, -0.072, 0],
  {
    hips: d(0, -2, 0),
    spine: d(3, -5, 0),
    chest: d(5, -7, 0),
    neck: d(2, 8, 0),
    head: d(-2, 14, 1),
    armL: d(-27, 8, 8),
    forearmL: d(-94, 0, 4),
    armR: d(12, -4, -8),
    forearmR: d(-80, 0, 6),
    legR: d(18, 0, -10),
    shinR: d(30, 0, 0),
    footR: d(-22, 0, 0),
  },
  -22,
);

// Small rebound up into the guard.
const ROUND_SETTLE = stance(
  [-0.004, -0.056, 0],
  {
    spine: d(2, -6, 0),
    chest: d(4, -8, 0),
    neck: d(2, 10, 0),
    head: d(-3, 16, 1),
    armL: d(-25, 8, 8),
    forearmL: d(-99, 0, 4),
    armR: d(17, -4, -8),
    forearmR: d(-85, 0, 6),
  },
  -19,
);

const MAWASHI_GERI = defineMotion({
  id: 'mawashi-geri',
  label: '回し蹴り',
  sublabel: 'MAWASHI-GERI',
  duration: 0.98,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.08, ROUND_COIL, 'easeInOutSine'),
    k(0.14, ROUND_RISE, 'easeInOutSine'),
    k(0.24, ROUND_CHAMBER, 'easeInOutSine'),
    k(0.33, ROUND_TURN, 'easeInOutSine'),
    k(0.40, ROUND_IMPACT, 'easeInQuad'),
    k(0.47, ROUND_FOLLOW, 'easeInOutSine'),
    k(0.54, ROUND_AFTER, 'easeInOutSine'),
    k(0.64, ROUND_RETRACT, 'easeInOutSine'),
    k(0.76, ROUND_DESCEND, 'easeInOutSine'),
    k(0.85, ROUND_PLANT, 'easeInOutSine'),
    k(0.92, ROUND_SETTLE, 'easeInOutSine'),
    k(0.98, GUARD),
  ],
});


// ------------------------------------------------------------------ low-kick (right low kick, 0.68s, impact 0.20-0.32)
// Weight drops onto the lead leg -> rear shin folds low -> knee drives out and
// the shin snaps through at shin height -> short follow -> fold -> plant.
const LOW_COIL = stance(
  [0.03, -0.08, -0.008],
  {
    hips: d(0, -8, 0),
    spine: d(5, -4, -1),
    chest: d(7, -6, -2),
    neck: d(2, 8, 0),
    head: d(-4, 14, 1),
    armL: d(-30, 8, 8),
    forearmL: d(-96, 0, 4),
    armR: d(14, -4, -8),
    forearmR: d(-84, 0, 6),
  },
  -28,
);

const LOW_LIFT = stance(
  [0.042, -0.05, -0.01],
  {
    hips: d(0, 0, 0),
    spine: d(3, -3, -1),
    chest: d(4, -5, -2),
    neck: d(2, 6, 0),
    head: d(-1, 10, 1),
    armL: d(-33, 8, 10),
    forearmL: d(-92, 0, 4),
    armR: d(18, -4, -10),
    forearmR: d(-82, 0, 6),
    legR: d(-8, 0, -8),
    shinR: d(52, 0, 0),
    footR: d(-30, 0, 0),
  },
  -20,
);

const LOW_CHAMBER = stance(
  [0.05, -0.012, -0.012],
  {
    hips: d(2, 8, 0),
    spine: d(5, -2, -2),
    chest: d(7, -4, -3),
    neck: d(0, 2, 0),
    head: d(-2, 4, 0),
    armL: d(-36, 8, 14),
    forearmL: d(-84, 0, 4),
    armR: d(22, -4, -12),
    forearmR: d(-76, 0, 6),
    legR: d(-48, 0, -12),
    shinR: d(118, 0, 0),
    footR: d(20, 0, 0),
    footL: d(16, 0, 0),
  },
  -10,
);

const LOW_DRIVE = stance(
  [0.052, 0.004, 0.010],
  {
    hips: d(3, 8, 0),
    spine: d(8, -3, -3),
    chest: d(9, -4, -4),
    neck: d(0, 0, 1),
    head: d(-3, 4, 1),
    armL: d(-32, 7, 18),
    forearmL: d(-80, 0, 4),
    armR: d(24, -4, -14),
    forearmR: d(-70, 0, 6),
    legR: d(-68, 0, -6),
    shinR: d(56, 0, 0),
    footR: d(30, 0, 0),
    footL: d(18, 0, 0),
  },
  -8,
);

const LOW_SNAP = stance(
  [0.055, 0.015, 0.020],
  {
    hips: d(4, 10, 0),
    spine: d(10, -3, -4),
    chest: d(11, -4, -5),
    neck: d(-2, 0, 2),
    head: d(-5, 4, 2),
    armL: d(-28, 6, 22),
    forearmL: d(-74, 0, 4),
    armR: d(26, -4, -16),
    forearmR: d(-64, 0, 6),
    legR: d(-84, 0, -4),
    shinR: d(6, 0, 0),
    footR: d(44, 0, 0),
    footL: d(20, 0, 0),
  },
  -6,
);

const LOW_FOLLOW = stance(
  [0.056, 0.02, 0.026],
  {
    hips: d(4, 12, 0),
    spine: d(11, -3, -4),
    chest: d(12, -4, -5),
    neck: d(-2, -2, 2),
    head: d(-5, 2, 2),
    armL: d(-27, 6, 24),
    forearmL: d(-72, 0, 4),
    armR: d(28, -4, -18),
    forearmR: d(-60, 0, 6),
    legR: d(-90, 0, -4),
    shinR: d(2, 0, 0),
    footR: d(40, 0, 0),
    footL: d(20, 0, 0),
  },
  -6,
);

const LOW_RETRACT = stance(
  [0.05, 0.006, 0.008],
  {
    hips: d(2, 6, 0),
    spine: d(6, -2, 0),
    chest: d(6, -4, -1),
    neck: d(0, 2, 0),
    head: d(-2, 6, 0),
    armL: d(-32, 8, 12),
    forearmL: d(-86, 0, 4),
    armR: d(22, -4, -12),
    forearmR: d(-78, 0, 6),
    legR: d(-56, 0, -8),
    shinR: d(100, 0, 0),
    footR: d(22, 0, 0),
    footL: d(14, 0, 0),
  },
  -12,
);

const LOW_DESCEND = stance(
  [0.03, -0.05, -0.004],
  {
    hips: d(0, 2, 0),
    spine: d(3, -4, 0),
    chest: d(4, -6, 0),
    neck: d(2, 5, 0),
    head: d(0, 10, 1),
    armL: d(-29, 8, 10),
    forearmL: d(-93, 0, 4),
    armR: d(18, -4, -9),
    forearmR: d(-83, 0, 6),
    legR: d(-22, 0, -6),
    shinR: d(46, 0, 0),
    footR: d(-18, 0, 0),
  },
  -16,
);

const LOW_PLANT = stance(
  [0.008, -0.074, 0],
  {
    hips: d(0, -2, 0),
    spine: d(3, -5, 0),
    chest: d(5, -7, 0),
    neck: d(2, 8, 0),
    head: d(-2, 14, 1),
    armL: d(-27, 8, 8),
    forearmL: d(-94, 0, 4),
    armR: d(12, -4, -8),
    forearmR: d(-80, 0, 6),
    legR: d(18, 0, -9),
    shinR: d(30, 0, 0),
    footR: d(-22, 0, 0),
  },
  -22,
);

const LOW_SETTLE = stance(
  [0.0, -0.055, 0],
  {
    spine: d(2, -6, 0),
    chest: d(4, -8, 0),
    neck: d(2, 10, 0),
    head: d(-3, 16, 1),
    armL: d(-25, 8, 8),
    forearmL: d(-99, 0, 4),
    armR: d(17, -4, -8),
    forearmR: d(-85, 0, 6),
  },
  -19,
);

const LOW_KICK = defineMotion({
  id: 'low-kick',
  label: '下段蹴り',
  sublabel: 'LOW KICK',
  duration: 0.68,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.06, LOW_COIL, 'easeInOutSine'),
    k(0.11, LOW_LIFT, 'easeInOutSine'),
    k(0.16, LOW_CHAMBER, 'easeInOutSine'),
    k(0.20, LOW_DRIVE, 'easeInQuad'),
    k(0.25, LOW_SNAP, 'easeInOutSine'),
    k(0.31, LOW_FOLLOW, 'easeInOutSine'),
    k(0.40, LOW_RETRACT, 'easeInOutSine'),
    k(0.49, LOW_DESCEND, 'easeInOutSine'),
    k(0.57, LOW_PLANT, 'easeInOutSine'),
    k(0.63, LOW_SETTLE, 'easeInOutSine'),
    k(0.68, GUARD),
  ],
});

// ------------------------------------------------------------------ upper-cut (right rising uppercut, 0.60s, impact 0.17-0.28)
// Crouch and drop the right fist below the hip -> drive up through the legs,
// elbow leading -> fist punches upward as the hips rise -> follow -> fold back.
const UPPER_COIL = stance(
  [0.02, -0.078, -0.02],
  {
    hips: d(0, -16, 0),
    spine: d(6, -8, -2),
    chest: d(8, -12, -3),
    neck: d(2, 12, 0),
    head: d(-6, 20, 1),
    armL: d(-30, 8, 10),
    forearmL: d(-94, 0, 4),
    armR: d(32, -6, -12),
    forearmR: d(-40, 0, 4),
  },
  -28,
);

const UPPER_LOAD = stance(
  [0.025, -0.092, -0.024],
  {
    hips: d(0, -20, 0),
    spine: d(8, -10, -2),
    chest: d(10, -14, -3),
    neck: d(2, 14, 0),
    head: d(-8, 22, 1),
    armL: d(-28, 8, 10),
    forearmL: d(-92, 0, 4),
    armR: d(38, -8, -14),
    forearmR: d(-28, 0, 4),
  },
  -30,
);

const UPPER_DRIVE = stance(
  [0.035, -0.035, 0.0],
  {
    hips: d(0, 0, 0),
    spine: d(2, -4, 0),
    chest: d(2, -6, 0),
    neck: d(2, 4, 0),
    head: d(0, 6, 0),
    armL: d(-32, 8, 12),
    forearmL: d(-90, 0, 4),
    armR: d(-52, -6, -8),
    forearmR: d(-96, 0, 4),
    legR: d(10, 0, -8),
    shinR: d(22, 0, 0),
    footR: d(-32, 0, 0),
  },
  -18,
);

const UPPER_IMPACT = stance(
  [0.045, 0.0, 0.028],
  {
    hips: d(0, 14, 0),
    spine: d(-8, 4, 2),
    chest: d(-10, 6, 2),
    neck: d(0, -4, 0),
    head: d(4, -8, -1),
    armL: d(-26, 6, 10),
    forearmL: d(-96, 0, 4),
    armR: d(-104, -4, -2),
    forearmR: d(-6, 0, 2),
    legR: d(9, 0, -8),
    shinR: d(15, 0, 0),
    footR: d(-24, 0, 0),
  },
  -18,
);

const UPPER_FOLLOW = stance(
  [0.05, 0.008, 0.03],
  {
    hips: d(0, 16, 0),
    spine: d(-9, 4, 2),
    chest: d(-11, 6, 2),
    neck: d(-2, -4, 0),
    head: d(6, -10, -1),
    armL: d(-25, 6, 10),
    forearmL: d(-97, 0, 4),
    armR: d(-110, -4, -2),
    forearmR: d(-2, 0, 2),
    legR: d(10, 0, -8),
    shinR: d(12, 0, 0),
    footR: d(-22, 0, 0),
  },
  -16,
);

const UPPER_RETRACT = stance(
  [0.035, 0.004, 0.006],
  {
    hips: d(0, 4, 0),
    spine: d(2, 0, 0),
    chest: d(2, -2, 0),
    neck: d(2, 2, 0),
    head: d(0, 6, 0),
    armL: d(-32, 8, 10),
    forearmL: d(-92, 0, 4),
    armR: d(-46, -4, -6),
    forearmR: d(-82, 0, 4),
    legR: d(-16, 0, -8),
    shinR: d(40, 0, 0),
    footR: d(-12, 0, 0),
  },
  -18,
);

const UPPER_DROP = stance(
  [0.02, -0.04, 0.0],
  {
    hips: d(0, 0, 0),
    spine: d(2, -3, 0),
    chest: d(3, -5, 0),
    neck: d(2, 5, 0),
    head: d(-1, 10, 1),
    armL: d(-29, 8, 9),
    forearmL: d(-95, 0, 4),
    armR: d(6, -4, -8),
    forearmR: d(-84, 0, 6),
    legR: d(14, 0, -8),
    shinR: d(34, 0, 0),
    footR: d(-42, 0, 0),
  },
  -20,
);

const UPPER_PLANT = stance(
  [0.008, -0.072, 0],
  {
    hips: d(0, -2, 0),
    spine: d(3, -5, 0),
    chest: d(5, -7, 0),
    neck: d(2, 8, 0),
    head: d(-2, 14, 1),
    armL: d(-27, 8, 8),
    forearmL: d(-94, 0, 4),
    armR: d(12, -4, -8),
    forearmR: d(-80, 0, 6),
    legR: d(18, 0, -10),
    shinR: d(30, 0, 0),
    footR: d(-22, 0, 0),
  },
  -22,
);

const UPPER_SETTLE = stance(
  [0.0, -0.054, 0],
  {
    spine: d(2, -6, 0),
    chest: d(4, -8, 0),
    neck: d(2, 10, 0),
    head: d(-3, 16, 1),
    armL: d(-25, 8, 8),
    forearmL: d(-99, 0, 4),
    armR: d(17, -4, -8),
    forearmR: d(-85, 0, 6),
  },
  -19,
);

const UPPER_CUT = defineMotion({
  id: 'upper-cut',
  label: 'アッパーカット',
  sublabel: 'UPPER-CUT',
  duration: 0.6,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.06, UPPER_COIL, 'easeInOutSine'),
    k(0.11, UPPER_LOAD, 'easeInOutSine'),
    k(0.16, UPPER_DRIVE, 'easeInQuad'),
    k(0.21, UPPER_IMPACT, 'easeInQuad'),
    k(0.27, UPPER_FOLLOW, 'easeInOutSine'),
    k(0.36, UPPER_RETRACT, 'easeInOutSine'),
    k(0.45, UPPER_DROP, 'easeInOutSine'),
    k(0.51, UPPER_PLANT, 'easeInOutSine'),
    k(0.57, UPPER_SETTLE, 'easeInOutSine'),
    k(0.60, GUARD),
  ],
});

// ------------------------------------------------------------------ rush-punch (lunging straight punch, 0.72s, impact 0.22-0.34)
// Coil back on the rear leg -> drive forward low into a deep lunge while the
// right fist fires straight ahead -> hold -> recover upright and settle.
const RUSH_COIL = stance(
  [0.02, -0.1, -0.024],
  {
    hips: d(0, -18, 0),
    spine: d(4, -10, -2),
    chest: d(5, -14, -2),
    neck: d(2, 12, 0),
    head: d(-4, 20, 1),
    armL: d(-28, 8, 10),
    forearmL: d(-96, 0, 4),
    armR: d(20, -4, -8),
    forearmR: d(-50, 0, 4),
  },
  -30,
);

const RUSH_LOAD = stance(
  [0.018, -0.112, -0.03],
  {
    hips: d(0, -22, 0),
    spine: d(6, -11, -2),
    chest: d(6, -15, -2),
    neck: d(2, 14, 0),
    head: d(-5, 22, 1),
    armL: d(-26, 8, 10),
    forearmL: d(-98, 0, 4),
    armR: d(24, -4, -8),
    forearmR: d(-44, 0, 4),
  },
  -34,
);

const RUSH_DRIVE = stance(
  [0.05, -0.098, 0.03],
  {
    hips: d(2, -6, 0),
    spine: d(10, -4, 0),
    chest: d(10, -6, 0),
    neck: d(-2, 4, 0),
    head: d(-4, 8, 0),
    armL: d(-30, 8, 10),
    forearmL: d(-92, 0, 4),
    armR: d(-56, -2, -4),
    forearmR: d(-26, 0, 4),
    legR: d(22, 0, -8),
    shinR: d(26, 0, 0),
    footR: d(-32, 0, 0),
  },
  -40,
);

const RUSH_IMPACT = stance(
  [0.045, -0.126, 0.05],
  {
    hips: d(6, 16, 0),
    spine: d(8, 6, 0),
    chest: d(10, 8, 0),
    neck: d(-4, -6, 0),
    head: d(-8, -10, 0),
    armL: d(6, 8, 10),
    forearmL: d(-88, 0, 4),
    armR: d(-92, -2, 0),
    forearmR: d(-4, 0, 2),
    legR: d(24, 0, -8),
    shinR: d(16, 0, 0),
    footR: d(-30, 0, 0),
  },
  -46,
);

const RUSH_HOLD = stance(
  [0.048, -0.134, 0.056],
  {
    hips: d(6, 18, 0),
    spine: d(9, 6, 0),
    chest: d(11, 8, 0),
    neck: d(-4, -6, 0),
    head: d(-9, -10, 0),
    armL: d(10, 8, 10),
    forearmL: d(-86, 0, 4),
    armR: d(-96, -2, 0),
    forearmR: d(-2, 0, 2),
    legR: d(26, 0, -8),
    shinR: d(12, 0, 0),
    footR: d(-30, 0, 0),
  },
  -48,
);

const RUSH_RECOVER = stance(
  [0.035, -0.078, 0.026],
  {
    hips: d(0, 4, 0),
    spine: d(4, 0, 0),
    chest: d(5, -2, 0),
    neck: d(2, 2, 0),
    head: d(-2, 6, 0),
    armL: d(-24, 8, 8),
    forearmL: d(-96, 0, 4),
    armR: d(-30, -4, -6),
    forearmR: d(-80, 0, 4),
    legR: d(10, 0, -8),
    shinR: d(24, 0, 0),
    footR: d(-26, 0, 0),
  },
  -30,
);

const RUSH_PLANT = stance(
  [0.008, -0.072, 0],
  {
    hips: d(0, -2, 0),
    spine: d(3, -5, 0),
    chest: d(5, -7, 0),
    neck: d(2, 8, 0),
    head: d(-2, 14, 1),
    armL: d(-27, 8, 8),
    forearmL: d(-94, 0, 4),
    armR: d(12, -4, -8),
    forearmR: d(-80, 0, 6),
    legR: d(20, 0, -10),
    shinR: d(28, 0, 0),
    footR: d(-34, 0, 0),
  },
  -22,
);

const RUSH_SETTLE = stance(
  [0.0, -0.055, 0],
  {
    spine: d(2, -6, 0),
    chest: d(4, -8, 0),
    neck: d(2, 10, 0),
    head: d(-3, 16, 1),
    armL: d(-25, 8, 8),
    forearmL: d(-99, 0, 4),
    armR: d(17, -4, -8),
    forearmR: d(-85, 0, 6),
  },
  -19,
);

const RUSH_PUNCH = defineMotion({
  id: 'rush-punch',
  label: '踏み込み正拳',
  sublabel: 'DASH PUNCH',
  duration: 0.72,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.07, RUSH_COIL, 'easeInOutSine'),
    k(0.13, RUSH_LOAD, 'easeInOutSine'),
    k(0.19, RUSH_DRIVE, 'easeInQuad'),
    k(0.25, RUSH_IMPACT, 'easeInQuad'),
    k(0.32, RUSH_HOLD, 'easeInOutSine'),
    k(0.44, RUSH_RECOVER, 'easeInOutSine'),
    k(0.54, RUSH_PLANT, 'easeInOutSine'),
    k(0.64, RUSH_SETTLE, 'easeInOutSine'),
    k(0.72, GUARD),
  ],
});


// ------------------------------------------------------------------ elbow-strike (right horizontal elbow, 0.50s, impact 0.14-0.24)
// Coil the torso to the right with the elbow folded -> hips whip through ->
// the elbow leads a tight arc at close range -> follow -> fold back.
const ELBOW_COIL = stance(
  [0.01, -0.085, -0.015],
  {
    hips: d(0, -24, 0),
    spine: d(4, -12, -2),
    chest: d(5, -16, -3),
    neck: d(2, 16, 0),
    head: d(-4, 26, 1),
    armR: d(-58, -10, -10),
    forearmR: d(-122, 0, 6),
    armL: d(-30, 8, 10),
    forearmL: d(-92, 0, 4),
  },
  -28,
);

const ELBOW_DRIVE = stance(
  [0.02, -0.07, 0.0],
  {
    hips: d(0, 4, 0),
    spine: d(4, 4, 0),
    chest: d(5, 7, 0),
    neck: d(0, -6, 0),
    head: d(-2, -12, 0),
    armR: d(-78, -4, -24),
    forearmR: d(-130, 0, 4),
    armL: d(-24, 6, 10),
    forearmL: d(-96, 0, 4),
  },
  -24,
);

const ELBOW_IMPACT = stance(
  [0.03, -0.066, 0.02],
  {
    hips: d(4, 38, 0),
    spine: d(8, 13, -2),
    chest: d(10, 18, -3),
    neck: d(-2, -14, 0),
    head: d(-6, -24, 2),
    armR: d(-86, 0, -40),
    forearmR: d(-134, 0, 2),
    armL: d(10, 6, 10),
    forearmL: d(-80, 0, 4),
    legR: d(8, 0, -8),
    shinR: d(16, 0, 0),
    footR: d(-24, 0, 0),
  },
  -20,
);

const ELBOW_FOLLOW = stance(
  [0.035, -0.068, 0.026],
  {
    hips: d(4, 40, 0),
    spine: d(9, 13, -2),
    chest: d(11, 19, -3),
    neck: d(-2, -14, 0),
    head: d(-6, -24, 2),
    armR: d(-88, 0, -46),
    forearmR: d(-132, 0, 2),
    armL: d(14, 6, 10),
    forearmL: d(-78, 0, 4),
    legR: d(8, 0, -8),
    shinR: d(18, 0, 0),
    footR: d(-26, 0, 0),
  },
  -20,
);

const ELBOW_RETRACT = stance(
  [0.02, -0.078, 0.008],
  {
    hips: d(0, 16, 0),
    spine: d(4, 6, 0),
    chest: d(5, 8, 0),
    neck: d(0, -6, 0),
    head: d(-3, -10, 0),
    armR: d(-46, -6, -12),
    forearmR: d(-116, 0, 4),
    armL: d(-22, 8, 8),
    forearmL: d(-96, 0, 4),
  },
  -24,
);

const ELBOW_SETTLE = stance(
  [0.004, -0.082, 0],
  {
    hips: d(0, -4, 0),
    spine: d(2, -5, 0),
    chest: d(4, -7, 0),
    neck: d(2, 9, 0),
    head: d(-3, 15, 1),
    armL: d(-24, 8, 8),
    forearmL: d(-98, 0, 4),
    armR: d(12, -4, -8),
    forearmR: d(-88, 0, 6),
  },
  -24,
);

const ELBOW_STRIKE = defineMotion({
  id: 'elbow-strike',
  label: '肘打ち',
  sublabel: 'ELBOW STRIKE',
  duration: 0.5,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.06, ELBOW_COIL, 'easeInOutSine'),
    k(0.12, ELBOW_DRIVE, 'easeInQuad'),
    k(0.16, ELBOW_IMPACT, 'easeInQuad'),
    k(0.23, ELBOW_FOLLOW, 'easeInOutSine'),
    k(0.31, ELBOW_RETRACT, 'easeInOutSine'),
    k(0.40, ELBOW_SETTLE, 'easeInOutSine'),
    k(0.50, GUARD),
  ],
});

// ------------------------------------------------------------------ knee-strike (right knee thrust, 0.56s, impact 0.15-0.25)
// Crouch and reach for the collar -> pull down while the right knee lifts ->
// knee drives up into the target -> hold -> lower -> plant -> settle.
const KNEE_COIL = stance(
  [0.02, -0.085, -0.008],
  {
    hips: d(0, -6, 0),
    spine: d(5, 2, 0),
    chest: d(6, 3, 0),
    neck: d(2, 0, 0),
    head: d(0, -2, 0),
    armR: d(-52, -4, -8),
    forearmR: d(-66, 0, 4),
    armL: d(-50, 4, 8),
    forearmL: d(-68, 0, 4),
    legR: d(40, 0, -8),
    shinR: d(70, 0, 0),
    footR: d(-60, 0, 0),
  },
  -30,
);

const KNEE_LIFT = stance(
  [0.03, -0.03, 0.005],
  {
    hips: d(0, 4, 0),
    spine: d(6, 2, 0),
    chest: d(8, 4, 0),
    neck: d(0, -2, 0),
    head: d(2, -4, 0),
    armR: d(-30, -4, -6),
    forearmR: d(-56, 0, 4),
    armL: d(-28, 4, 6),
    forearmL: d(-58, 0, 4),
    legR: d(-48, 0, -6),
    shinR: d(110, 0, 0),
    footR: d(16, 0, 0),
    footL: d(18, 0, 0),
  },
  -14,
);

const KNEE_IMPACT = stance(
  [0.035, 0.0, 0.025],
  {
    hips: d(0, 8, 0),
    spine: d(10, 2, 0),
    chest: d(12, 4, 0),
    neck: d(2, -4, 0),
    head: d(6, -6, 0),
    armR: d(-6, -4, -4),
    forearmR: d(-48, 0, 4),
    armL: d(-6, 4, 4),
    forearmL: d(-50, 0, 4),
    legR: d(-112, 0, -4),
    shinR: d(122, 0, 0),
    footR: d(30, 0, 0),
  },
  -8,
);

const KNEE_FOLLOW = stance(
  [0.038, 0.008, 0.028],
  {
    hips: d(0, 9, 0),
    spine: d(11, 2, 0),
    chest: d(13, 4, 0),
    neck: d(2, -4, 0),
    head: d(7, -6, 0),
    armR: d(-2, -4, -4),
    forearmR: d(-46, 0, 4),
    armL: d(-2, 4, 4),
    forearmL: d(-48, 0, 4),
    legR: d(-116, 0, -4),
    shinR: d(116, 0, 0),
    footR: d(26, 0, 0),
  },
  -6,
);

const KNEE_DROP = stance(
  [0.025, -0.04, 0.008],
  {
    hips: d(0, 4, 0),
    spine: d(5, 0, 0),
    chest: d(6, 0, 0),
    neck: d(2, 0, 0),
    head: d(0, 0, 0),
    armR: d(-30, -4, -6),
    forearmR: d(-72, 0, 4),
    armL: d(-30, 4, 6),
    forearmL: d(-74, 0, 4),
    legR: d(-30, 0, -6),
    shinR: d(72, 0, 0),
    footR: d(-14, 0, 0),
  },
  -18,
);

const KNEE_PLANT = stance(
  [0.01, -0.078, 0],
  {
    hips: d(0, -2, 0),
    spine: d(3, -5, 0),
    chest: d(5, -7, 0),
    neck: d(2, 8, 0),
    head: d(-2, 14, 1),
    armL: d(-27, 8, 8),
    forearmL: d(-94, 0, 4),
    armR: d(12, -4, -8),
    forearmR: d(-80, 0, 6),
    legR: d(16, 0, -9),
    shinR: d(30, 0, 0),
    footR: d(-22, 0, 0),
  },
  -22,
);

const KNEE_SETTLE = stance(
  [0.0, -0.058, 0],
  {
    spine: d(2, -6, 0),
    chest: d(4, -8, 0),
    neck: d(2, 10, 0),
    head: d(-3, 16, 1),
    armL: d(-25, 8, 8),
    forearmL: d(-99, 0, 4),
    armR: d(17, -4, -8),
    forearmR: d(-85, 0, 6),
  },
  -19,
);

const KNEE_STRIKE = defineMotion({
  id: 'knee-strike',
  label: '膝蹴り',
  sublabel: 'KNEE STRIKE',
  duration: 0.56,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.05, KNEE_COIL, 'easeInOutSine'),
    k(0.09, KNEE_LIFT, 'easeInOutSine'),
    k(0.15, KNEE_IMPACT, 'easeInQuad'),
    k(0.22, KNEE_FOLLOW, 'easeInOutSine'),
    k(0.30, KNEE_DROP, 'easeInOutSine'),
    k(0.38, KNEE_PLANT, 'easeInOutSine'),
    k(0.46, KNEE_SETTLE, 'easeInOutSine'),
    k(0.56, GUARD),
  ],
});

// ------------------------------------------------------------------ axe-kick (right heel drop, 0.72s, impact 0.30-0.40)
// Shift onto the left leg -> lift the right knee high over the head -> hold ->
// snap the heel straight down -> follow through low -> fold back -> plant.
const AXE_COIL = stance(
  [0.02, -0.08, -0.01],
  {
    hips: d(0, -6, 0),
    spine: d(3, -2, 0),
    chest: d(4, -3, 0),
    neck: d(2, 4, 0),
    head: d(-2, 8, 0),
    armL: d(-34, 8, 10),
    forearmL: d(-88, 0, 4),
    armR: d(18, -4, -8),
    forearmR: d(-80, 0, 6),
    legR: d(22, 0, -8),
    shinR: d(36, 0, 0),
    footR: d(-58, 0, 0),
  },
  -26,
);

const AXE_LIFT = stance(
  [0.03, -0.02, -0.002],
  {
    hips: d(0, 4, 0),
    spine: d(-2, 2, 0),
    chest: d(-3, 3, 0),
    neck: d(2, -2, 0),
    head: d(-2, -4, 0),
    armL: d(-28, 8, 16),
    forearmL: d(-84, 0, 4),
    armR: d(22, -4, -10),
    forearmR: d(-74, 0, 6),
    legR: d(-82, 0, -8),
    shinR: d(96, 0, 0),
    footR: d(8, 0, 0),
  },
  -6,
);

const AXE_RAISE = stance(
  [0.03, 0.01, 0.0],
  {
    hips: d(-4, 2, 0),
    spine: d(-8, 0, 0),
    chest: d(-10, 2, 0),
    neck: d(2, 0, 0),
    head: d(4, 0, 0),
    armL: d(-24, 8, 20),
    forearmL: d(-80, 0, 4),
    armR: d(18, -2, -12),
    forearmR: d(-72, 0, 6),
    legR: d(-122, 0, -4),
    shinR: d(10, 0, 0),
    footR: d(26, 0, 0),
  },
  0,
);

const AXE_HOLD = stance(
  [0.03, 0.004, 0.004],
  {
    hips: d(-3, 2, 0),
    spine: d(-6, 0, 0),
    chest: d(-8, 2, 0),
    neck: d(2, 0, 0),
    head: d(3, 0, 0),
    armL: d(-25, 8, 18),
    forearmL: d(-82, 0, 4),
    armR: d(18, -2, -12),
    forearmR: d(-72, 0, 6),
    legR: d(-120, 0, -4),
    shinR: d(8, 0, 0),
    footR: d(30, 0, 0),
  },
  0,
);

const AXE_IMPACT = stance(
  [0.04, -0.045, 0.02],
  {
    hips: d(4, 6, 0),
    spine: d(10, 2, 0),
    chest: d(12, 4, 0),
    neck: d(-2, -2, 0),
    head: d(-4, -4, 0),
    armL: d(-30, 8, 14),
    forearmL: d(-86, 0, 4),
    armR: d(20, -4, -10),
    forearmR: d(-74, 0, 6),
    legR: d(-52, 0, -4),
    shinR: d(6, 0, 0),
    footR: d(52, 0, 0),
  },
  -18,
);

const AXE_FOLLOW = stance(
  [0.045, -0.06, 0.028],
  {
    hips: d(6, 8, 0),
    spine: d(12, 2, 0),
    chest: d(14, 4, 0),
    neck: d(-2, -2, 0),
    head: d(-5, -4, 0),
    armL: d(-30, 8, 14),
    forearmL: d(-84, 0, 4),
    armR: d(22, -4, -12),
    forearmR: d(-72, 0, 6),
    legR: d(-34, 0, -4),
    shinR: d(8, 0, 0),
    footR: d(48, 0, 0),
  },
  -20,
);

const AXE_RETRACT = stance(
  [0.03, -0.05, 0.008],
  {
    hips: d(2, 2, 0),
    spine: d(5, 0, 0),
    chest: d(6, -2, 0),
    neck: d(2, 2, 0),
    head: d(0, 4, 0),
    armL: d(-30, 8, 10),
    forearmL: d(-90, 0, 4),
    armR: d(18, -4, -9),
    forearmR: d(-80, 0, 6),
    legR: d(-26, 0, -6),
    shinR: d(54, 0, 0),
    footR: d(-4, 0, 0),
  },
  -16,
);

const AXE_DESCEND = stance(
  [0.02, -0.068, 0.002],
  {
    hips: d(0, 0, 0),
    spine: d(3, -3, 0),
    chest: d(4, -5, 0),
    neck: d(2, 5, 0),
    head: d(-1, 10, 1),
    armL: d(-28, 8, 9),
    forearmL: d(-92, 0, 4),
    armR: d(16, -4, -8),
    forearmR: d(-82, 0, 6),
    legR: d(-14, 0, -7),
    shinR: d(36, 0, 0),
    footR: d(-14, 0, 0),
  },
  -20,
);

const AXE_PLANT = stance(
  [0.008, -0.076, 0],
  {
    hips: d(0, -2, 0),
    spine: d(3, -5, 0),
    chest: d(5, -7, 0),
    neck: d(2, 8, 0),
    head: d(-2, 14, 1),
    armL: d(-27, 8, 8),
    forearmL: d(-94, 0, 4),
    armR: d(12, -4, -8),
    forearmR: d(-80, 0, 6),
    legR: d(18, 0, -9),
    shinR: d(32, 0, 0),
    footR: d(-24, 0, 0),
  },
  -22,
);

const AXE_SETTLE = stance(
  [0.0, -0.056, 0],
  {
    spine: d(2, -6, 0),
    chest: d(4, -8, 0),
    neck: d(2, 10, 0),
    head: d(-3, 16, 1),
    armL: d(-25, 8, 8),
    forearmL: d(-99, 0, 4),
    armR: d(17, -4, -8),
    forearmR: d(-85, 0, 6),
  },
  -19,
);

const AXE_KICK = defineMotion({
  id: 'axe-kick',
  label: '踵落とし',
  sublabel: 'AXE KICK',
  duration: 0.72,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.06, AXE_COIL, 'easeInOutSine'),
    k(0.12, AXE_LIFT, 'easeInOutSine'),
    k(0.20, AXE_RAISE, 'easeInOutSine'),
    k(0.27, AXE_HOLD, 'easeInOutSine'),
    k(0.33, AXE_IMPACT, 'easeInQuad'),
    k(0.40, AXE_FOLLOW, 'easeInOutSine'),
    k(0.48, AXE_RETRACT, 'easeInOutSine'),
    k(0.56, AXE_DESCEND, 'easeInOutSine'),
    k(0.61, AXE_PLANT, 'easeInOutSine'),
    k(0.67, AXE_SETTLE, 'easeInOutSine'),
    k(0.72, GUARD),
  ],
});


// ------------------------------------------------------------------ special-kick (special art: rising phoenix kick, 1.10s, impact 0.40-0.52)
// Deep charge coil -> spring up on the lead leg -> rear leg whips upward in a
// rising arc (impact) -> hangs at the apex -> folds down -> lands and settles.
const SP_CHARGE = stance(
  [0.01, -0.1, -0.02],
  {
    hips: d(0, -20, 0),
    spine: d(8, -8, -2),
    chest: d(10, -12, -3),
    neck: d(2, 14, 0),
    head: d(-4, 24, 1),
    armR: d(30, -6, -12),
    forearmR: d(-70, 0, 4),
    armL: d(-50, 8, 16),
    forearmL: d(-60, 0, 4),
  },
  -32,
);

const SP_SPRING = stance(
  [0.03, -0.03, 0.01],
  {
    hips: d(-4, 10, 0),
    spine: d(-4, 4, -2),
    chest: d(-6, 6, -3),
    neck: d(0, -6, 0),
    head: d(2, -10, 0),
    armR: d(-40, -8, -14),
    forearmR: d(-96, 0, 4),
    armL: d(-20, 8, 20),
    forearmL: d(-70, 0, 4),
    legR: d(-72, 0, -8),
    shinR: d(104, 0, 0),
    footR: d(10, 0, 0),
  },
  -10,
);

const SP_RISE = stance(
  [0.04, -0.005, 0.02],
  {
    hips: d(-6, 16, 0),
    spine: d(-8, 6, -2),
    chest: d(-10, 8, -3),
    neck: d(0, -8, 0),
    head: d(4, -14, 0),
    armR: d(-58, -8, -12),
    forearmR: d(-70, 0, 4),
    armL: d(14, 8, 22),
    forearmL: d(-58, 0, 4),
    legR: d(-104, 0, -6),
    shinR: d(62, 0, 0),
    footR: d(28, 0, 0),
  },
  -6,
);

const SP_IMPACT = stance(
  [0.045, 0.015, 0.03],
  {
    hips: d(-8, 22, 0),
    spine: d(-10, 8, -2),
    chest: d(-12, 10, -3),
    neck: d(0, -10, 0),
    head: d(6, -18, 0),
    armR: d(-66, -8, -12),
    forearmR: d(-64, 0, 4),
    armL: d(20, 8, 24),
    forearmL: d(-54, 0, 4),
    legR: d(-124, 0, -4),
    shinR: d(8, 0, 0),
    footR: d(40, 0, 0),
  },
  -4,
);

const SP_HOLD = stance(
  [0.045, 0.02, 0.032],
  {
    hips: d(-9, 24, 0),
    spine: d(-10, 8, -2),
    chest: d(-12, 10, -3),
    neck: d(0, -10, 0),
    head: d(6, -18, 0),
    armR: d(-68, -8, -12),
    forearmR: d(-62, 0, 4),
    armL: d(22, 8, 24),
    forearmL: d(-52, 0, 4),
    legR: d(-128, 0, -4),
    shinR: d(4, 0, 0),
    footR: d(42, 0, 0),
  },
  -4,
);

const SP_DESCEND = stance(
  [0.035, -0.04, 0.015],
  {
    hips: d(0, 6, 0),
    spine: d(2, -2, 0),
    chest: d(3, -3, 0),
    neck: d(2, 4, 0),
    head: d(-1, 8, 0),
    armR: d(-20, -4, -8),
    forearmR: d(-80, 0, 6),
    armL: d(-24, 8, 12),
    forearmL: d(-78, 0, 4),
    legR: d(-44, 0, -8),
    shinR: d(78, 0, 0),
    footR: d(-8, 0, 0),
  },
  -18,
);

const SP_PLANT = stance(
  [0.01, -0.085, 0.005],
  {
    hips: d(0, -2, 0),
    spine: d(5, -4, 0),
    chest: d(7, -6, 0),
    neck: d(2, 8, 0),
    head: d(-2, 14, 1),
    armL: d(-30, 8, 10),
    forearmL: d(-90, 0, 4),
    armR: d(14, -4, -8),
    forearmR: d(-80, 0, 6),
    legR: d(20, 0, -10),
    shinR: d(32, 0, 0),
    footR: d(-28, 0, 0),
  },
  -26,
);

const SP_SETTLE = stance(
  [0.0, -0.062, 0],
  {
    spine: d(2, -6, 0),
    chest: d(4, -8, 0),
    neck: d(2, 10, 0),
    head: d(-3, 16, 1),
    armL: d(-25, 8, 8),
    forearmL: d(-99, 0, 4),
    armR: d(17, -4, -8),
    forearmR: d(-85, 0, 6),
  },
  -19,
);

const SPECIAL_KICK = defineMotion({
  id: 'special-kick',
  label: '必殺・昇龍脚',
  sublabel: 'SPECIAL',
  duration: 1.1,
  loop: false,
  keys: [
    k(0, GUARD, 'easeInOutSine'),
    k(0.14, SP_CHARGE, 'easeInOutSine'),
    k(0.28, SP_SPRING, 'easeInOutSine'),
    k(0.38, SP_RISE, 'easeInOutSine'),
    k(0.44, SP_IMPACT, 'easeInQuad'),
    k(0.52, SP_HOLD, 'easeInOutSine'),
    k(0.68, SP_DESCEND, 'easeInOutSine'),
    k(0.82, SP_PLANT, 'easeInOutSine'),
    k(0.96, SP_SETTLE, 'easeInOutSine'),
    k(1.1, GUARD),
  ],
});

export const MOTIONS = [IDLE, WALK, GYAKU_ZUKI, MAE_GERI, MAWASHI_GERI, LOW_KICK, UPPER_CUT, RUSH_PUNCH, ELBOW_STRIKE, KNEE_STRIKE, AXE_KICK, SPECIAL_KICK] satisfies Motion[];

/** Every player motion id, derived from the authored motions. */
export type PlayerMotionId = (typeof MOTIONS)[number]['id'];