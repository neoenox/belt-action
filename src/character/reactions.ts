import type { EasingName, Keyframe, Motion } from './animation';
import { guardPose } from './motions';
import { d, type Pose } from './poses';

function k(time: number, pose: Pose, easing?: EasingName): Keyframe {
  return easing ? { time, pose, easing } : { time, pose };
}

// ------------------------------------------------------------------ hurt (took a hit, recoils backwards)
// Head snap -> stagger step with knee buckle -> shaken settle with a tremble.
const HURT_SNAP = guardPose(
  {
    spine: d(-10, -6, 3),
    chest: d(-16, -8, 6),
    neck: d(-8, 6, 2),
    head: d(-16, 26, 8),
    armL: d(-52, 5, 30),
    forearmL: d(-48, 0, 0),
    armR: d(-24, 5, -22),
    forearmR: d(-52, 0, -12),
    legL: d(-16, 0, 9),
    shinL: d(44, 0, 0),
    footL: d(-20, 0, 0),
    legR: d(30, 0, -13),
    shinR: d(20, 0, 0),
    footR: d(-12, 0, 0),
  },
  [0, -0.08, -0.06],
);

const HURT_STAGGER = guardPose(
  {
    spine: d(-4, -6, 2),
    chest: d(-8, -10, 4),
    neck: d(-4, 6, 1),
    head: d(-10, 24, 4),
    armL: d(-30, 5, 22),
    forearmL: d(-64, 0, 0),
    armR: d(-6, 5, -6),
    forearmR: d(-66, 0, -8),
    legL: d(-20, 0, 9),
    shinL: d(58, 0, 0),
    footL: d(-30, 0, 0),
    legR: d(18, 0, -12),
    shinR: d(16, 0, 0),
    footR: d(-8, 0, 0),
  },
  [0, -0.1, -0.075],
);

const HURT_SETTLE = guardPose(
  {
    spine: d(0, -6, 1),
    chest: d(-2, -10, 2),
    head: d(-6, 22, 2),
    armL: d(-40, 5, 16),
    forearmL: d(-70, 0, 0),
    armR: d(16, 5, 12),
    forearmR: d(-68, 0, -8),
  },
  [0, -0.082, -0.015],
);

const HURT_TREMBLE = guardPose(
  {
    spine: d(3, -6, 0),
    chest: d(3, -10, 1),
    neck: d(3, 6, 0),
    head: d(2, 21, -2),
    armL: d(-37, 5, 11),
    forearmL: d(-74, 0, 0),
    armR: d(19, 5, 7),
    forearmR: d(-71, 0, -8),
  },
  [0, -0.086, -0.004],
);

export const HURT: Motion = {
  id: 'hurt',
  label: '被弾',
  sublabel: 'HURT',
  duration: 0.42,
  loop: false,
  keys: [
    k(0, guardPose(), 'easeOutCubic'),
    k(0.05, HURT_SNAP, 'easeOutCubic'),
    k(0.14, HURT_STAGGER, 'easeInOutCubic'),
    k(0.26, HURT_SETTLE, 'easeInOutQuad'),
    k(0.34, HURT_TREMBLE, 'easeInOutQuad'),
    k(0.42, guardPose()),
  ],
};

// ------------------------------------------------------------------ down (knocked out, falls onto the back)
// Windmill stagger -> airborne tilt-back -> land on the back -> small bounce -> still.
const DOWN_STAGGER = guardPose(
  {
    hips: d(-24, -6, 0),
    spine: d(-8, -4, 0),
    chest: d(-10, -8, 0),
    neck: d(-4, 6, 0),
    head: d(-14, 20, 0),
    armL: d(-58, 10, 44),
    forearmL: d(-40, 0, 0),
    armR: d(-38, -10, -40),
    forearmR: d(-36, 0, 0),
    legL: d(-34, 0, 9),
    shinL: d(62, 0, 0),
    footL: d(-10, 0, 0),
    legR: d(14, 0, -13),
    shinR: d(34, 0, 0),
    footR: d(-18, 0, 0),
  },
  [0, -0.02, -0.04],
);

const DOWN_AIR = guardPose(
  {
    hips: d(-48, -5, 0),
    spine: d(-2, -4, 0),
    chest: d(-2, -6, 0),
    neck: d(-2, 6, 0),
    head: d(-8, 16, 0),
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

/**
 * Lying on the back: hips rotated -86deg so the torso extends behind and the legs reach forward.
 * The wide skirt and the back of the torso clip a little into the floor, which reads as resting on it.
 */
const DOWN_LIE = guardPose(
  {
    hips: d(-86, -5, 0),
    spine: d(2, -4, 0),
    chest: d(2, -6, 0),
    neck: d(-8, 6, 0),
    head: d(-14, 16, 0),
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

/** Small rebound right after landing, arms splayed a touch wider. */
const DOWN_BOUNCE: Pose = {
  joints: {
    ...DOWN_LIE.joints,
    armL: d(-12, 24, 84),
    armR: d(-10, -22, -76),
    legL: d(-46, 0, 12),
    shinL: d(98, 0, 0),
  },
  hipsPos: [0, -0.688, -0.12],
};

export const DOWN: Motion = {
  id: 'down',
  label: 'ダウン',
  sublabel: 'DOWN',
  duration: 0.95,
  loop: false,
  keys: [
    k(0, guardPose(), 'easeOutCubic'),
    k(0.1, DOWN_STAGGER, 'easeInQuad'),
    k(0.26, DOWN_AIR, 'easeInQuad'),
    k(0.46, DOWN_LIE, 'easeOutCubic'),
    k(0.54, DOWN_BOUNCE, 'easeInOutQuad'),
    k(0.95, DOWN_LIE),
  ],
};

export const REACTIONS: Motion[] = [HURT, DOWN];