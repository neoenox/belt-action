import type { EasingName, Keyframe, Motion } from './animation';
import { guardPose } from './motions';
import { d, type Pose } from './poses';

function k(time: number, pose: Pose, easing?: EasingName): Keyframe {
  return easing ? { time, pose, easing } : { time, pose };
}

// ------------------------------------------------------------------ hurt (took a hit, recoils backwards)
const HURT_RECOIL = guardPose(
  {
    spine: d(-9, -6, 3),
    chest: d(-13, -10, 6),
    neck: d(-6, 6, 2),
    head: d(-12, 22, 6),
    armL: d(-48, 5, 26),
    forearmL: d(-58, 0, 0),
    armR: d(14, 5, 22),
    forearmR: d(-58, 0, -12),
    legL: d(-20, 0, 9),
    shinL: d(46, 0, 0),
    footL: d(-26, 0, 0),
    legR: d(24, 0, -13),
    shinR: d(12, 0, 0),
    footR: d(-4, 0, 0),
  },
  [0, -0.078, -0.045],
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

export const HURT: Motion = {
  id: 'hurt',
  label: '被弾',
  sublabel: 'HURT',
  duration: 0.42,
  loop: false,
  keys: [
    k(0, guardPose(), 'easeOutCubic'),
    k(0.08, HURT_RECOIL, 'easeOutCubic'),
    k(0.24, HURT_SETTLE, 'easeInOutCubic'),
    k(0.42, guardPose()),
  ],
};

// ------------------------------------------------------------------ down (knocked out, falls onto the back)
// The pelvis tilts back while the feet stay close to the floor, then the whole body drops onto its back.
const DOWN_STAGGER = guardPose(
  {
    hips: d(-18, -6, 0),
    spine: d(-6, -4, 0),
    chest: d(-8, -8, 0),
    neck: d(-4, 6, 0),
    head: d(-12, 20, 0),
    armL: d(-46, 0, 30),
    forearmL: d(-50, 0, 0),
    armR: d(-26, 0, -30),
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

const DOWN_AIR = guardPose(
  {
    hips: d(-45, -5, 0),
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
    k(0.95, DOWN_LIE),
  ],
};

export const REACTIONS: Motion[] = [HURT, DOWN];
