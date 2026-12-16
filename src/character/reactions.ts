import type { EasingName, Keyframe, Motion } from './animation';
import { guardPose, stance } from './motions';
import { d, type Pose } from './poses';

function k(time: number, pose: Pose, easing?: EasingName): Keyframe {
  return easing ? { time, pose, easing } : { time, pose };
}

// ------------------------------------------------------------------ hurt (took a hit, recoils backwards, 0.42s)
// Head snaps back -> the torso absorbs the blow while the knees give -> small forward rebound -> guard.
const HURT_SNAP = stance(
  [-0.03, -0.075, -0.05],
  {
    hips: d(0, -8, 0),
    spine: d(-8, -5, 3),
    chest: d(-12, -7, 6),
    neck: d(-5, 8, 2),
    head: d(-11, 20, 4),
    armL: d(-52, 10, 26),
    forearmL: d(-88, 0, 4),
    armR: d(6, -8, -16),
    forearmR: d(-48, 0, 6),
  },
  -18,
);

const HURT_ABSORB = stance(
  [-0.04, -0.085, -0.066],
  {
    hips: d(0, -8, 0),
    spine: d(-4, -5, 2),
    chest: d(-7, -7, 4),
    neck: d(-4, 8, 1),
    head: d(-8, 20, 3),
    armL: d(-44, 10, 24),
    forearmL: d(-78, 0, 4),
    armR: d(10, -8, -14),
    forearmR: d(-52, 0, 6),
  },
  -18,
);

const HURT_REBOUND = stance(
  [-0.012, -0.066, -0.036],
  {
    hips: d(0, -10, 0),
    spine: d(-1, -5, 1),
    chest: d(-1, -7, 2),
    neck: d(0, 8, 1),
    head: d(-5, 19, 2),
    armL: d(-27, 8, 16),
    forearmL: d(-84, 0, 4),
    armR: d(12, -5, -10),
    forearmR: d(-74, 0, 6),
  },
  -19,
);

// Recovery overshoots slightly forward/deep before easing back into the guard.
const HURT_SETTLE = stance(
  [0.012, -0.066, 0.002],
  {
    spine: d(4, -6, 0),
    chest: d(6, -8, 0),
    neck: d(2, 9, 0),
    head: d(-1, 17, 1),
    armL: d(-26, 8, 7),
    forearmL: d(-103, 0, 4),
    armR: d(18, -4, -8),
    forearmR: d(-89, 0, 6),
  },
  -20,
);

export const HURT: Motion = {
  id: 'hurt',
  label: '被弾',
  sublabel: 'HURT',
  duration: 0.42,
  loop: false,
  keys: [
    k(0, guardPose(), 'easeOutQuad'),
    k(0.07, HURT_SNAP, 'easeInOutSine'),
    k(0.15, HURT_ABSORB, 'easeInOutSine'),
    k(0.24, HURT_REBOUND, 'easeInOutSine'),
    k(0.33, HURT_SETTLE, 'easeInOutSine'),
    k(0.42, guardPose()),
  ],
};

// ------------------------------------------------------------------ down (knocked out, falls onto the back, 0.95s)
// Knees buckle while the feet are still under the hips -> the hips drop back and the legs
// fold -> the butt lands and the legs kick up -> the body tips flat onto the back, bounces
// once and the legs settle to the floor.
const DOWN_STAGGER = guardPose(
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
  [-0.03, -0.075, -0.05],
);

const DOWN_SIT = guardPose(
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

const DOWN_GROUND = guardPose(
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

const DOWN_KICK = guardPose(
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

const DOWN_AIR = guardPose(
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
const DOWN_LIE = guardPose(
  {
    hips: d(-86, -5, 0),
    spine: d(2, -4, 0),
    chest: d(2, -6, 0),
    neck: d(-8, 6, 0),
    head: d(-14, 14, 0),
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

// Legs sprawl out loosely once the bounce settles.
const DOWN_REST: Pose = {
  joints: {
    ...DOWN_LIE.joints,
    armL: d(-6, 24, 66),
    armR: d(-4, -22, -60),
    legL: d(-30, 0, 12),
    shinL: d(82, 0, 0),
    footL: d(20, 0, 0),
    legR: d(-14, 0, -14),
    shinR: d(40, 0, 0),
    footR: d(48, 0, 0),
  },
  hipsPos: [0, -0.7, -0.12],
};

export const DOWN: Motion = {
  id: 'down',
  label: 'ダウン',
  sublabel: 'DOWN',
  duration: 0.95,
  loop: false,
  keys: [
    k(0, guardPose(), 'easeInOutSine'),
    k(0.10, DOWN_STAGGER, 'easeInQuad'),
    k(0.22, DOWN_SIT, 'easeInQuad'),
    k(0.32, DOWN_GROUND, 'easeInOutSine'),
    k(0.40, DOWN_KICK, 'easeInOutSine'),
    k(0.50, DOWN_AIR, 'easeInOutSine'),
    k(0.59, DOWN_LIE, 'easeOutQuad'),
    k(0.66, DOWN_BOUNCE, 'easeInOutSine'),
    k(0.75, DOWN_REST, 'easeInOutSine'),
    k(0.95, DOWN_REST),
  ],
};

// ------------------------------------------------------------------ getup (back to feet, 0.7s)
// Lying -> roll onto the side -> hands plant and push -> crouch -> guard.
const GETUP_ROLL = guardPose(
  {
    hips: d(-62, -5, 32),
    spine: d(6, -4, 10),
    chest: d(8, -6, 12),
    neck: d(-6, 6, 6),
    head: d(-10, 14, 8),
    armL: d(-46, 15, 30),
    forearmL: d(-18, 0, 0),
    armR: d(-20, -10, -32),
    forearmR: d(-12, 0, 0),
    handL: d(52, 0, 0),
    handR: d(52, 0, 0),
    legL: d(-62, 0, 14),
    shinL: d(112, 0, 0),
    footL: d(10, 0, 0),
    legR: d(-35, 0, -14),
    shinR: d(88, 0, 0),
    footR: d(30, 0, 0),
  },
  [0, -0.6, -0.1],
);

const GETUP_PUSH = guardPose(
  {
    hips: d(-28, -6, 6),
    spine: d(8, -4, 2),
    chest: d(10, -6, 2),
    neck: d(-4, 8, 0),
    head: d(-8, 16, 0),
    armL: d(-48, 14, 18),
    forearmL: d(-6, 0, 0),
    armR: d(-22, -8, -26),
    forearmR: d(-8, 0, 0),
    handL: d(58, 0, 0),
    handR: d(58, 0, 0),
    legL: d(-78, 0, 10),
    shinL: d(98, 0, 0),
    footL: d(-14, 0, 0),
    legR: d(-28, 0, -14),
    shinR: d(108, 0, 0),
    footR: d(-30, 0, 0),
  },
  [0.01, -0.4, -0.05],
);

const GETUP_CROUCH = guardPose(
  {
    hips: d(-4, -10, 0),
    spine: d(12, -6, 0),
    chest: d(10, -8, 0),
    neck: d(-4, 10, 0),
    head: d(-6, 18, 1),
    armL: d(-32, 8, 10),
    forearmL: d(-55, 0, 4),
    armR: d(-8, -4, -12),
    forearmR: d(-72, 0, 6),
    legL: d(-68, 0, 8),
    shinL: d(82, 0, 0),
    footL: d(-14, 0, 0),
    legR: d(8, 0, -12),
    shinR: d(86, 0, 0),
    footR: d(-44, 0, 0),
  },
  [0.01, -0.32, -0.02],
);

export const GETUP: Motion = {
  id: 'getup',
  label: '起き上がり',
  sublabel: 'GETUP',
  duration: 0.7,
  loop: false,
  keys: [
    k(0, DOWN_REST, 'easeInOutSine'),
    k(0.18, GETUP_ROLL, 'easeInOutSine'),
    k(0.38, GETUP_PUSH, 'easeInOutSine'),
    k(0.54, GETUP_CROUCH, 'easeInOutSine'),
    k(0.7, guardPose()),
  ],
};

export const REACTIONS: Motion[] = [HURT, DOWN, GETUP];
