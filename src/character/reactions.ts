import { defineMotion, type EasingName, type Keyframe, type Motion } from './animation';
import { guardPose, stance } from './motions';
import { d, pose, type Pose } from './poses';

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

export const HURT = defineMotion({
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
});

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

export const DOWN = defineMotion({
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
});

// ------------------------------------------------------------------ getup (back to feet, 0.7s)
// Roll onto the side -> plant both palms on the floor -> push the torso up off
// the ground -> tuck a knee under -> stand. The arms act as struts: while the
// hands are planted the shoulders stay low enough (about 0.45m) for the arms
// to reach the floor, then the hands release as the body rises.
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

// Hands-and-knees: torso near horizontal, arms straight down from the
// shoulders so the palms land on the floor and carry the weight.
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

// The push: hips drive up a little while the palms stay planted; the arms
// straighten and the torso starts to lift off the floor.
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

const GETUP_CROUCH = guardPose(
  {
    hips: d(-8, -8, 0),
    spine: d(12, -4, 0),
    chest: d(10, -6, 0),
    neck: d(-4, 10, 0),
    head: d(-6, 18, 1),
    armR: d(-16, -6, -16),
    forearmR: d(-60, 0, 4),
    armL: d(-24, 8, 14),
    forearmL: d(-56, 0, 4),
    legR: d(12, 0, -12),
    shinR: d(84, 0, 0),
    footR: d(-48, 0, 0),
    legL: d(-66, 0, 8),
    shinL: d(80, 0, 0),
    footL: d(-14, 0, 0),
  },
  [0.01, -0.32, -0.02],
);

export const GETUP = defineMotion({
  id: 'getup',
  label: '起き上がり',
  sublabel: 'GETUP',
  duration: 0.7,
  loop: false,
  keys: [
    k(0, DOWN_REST, 'easeInOutSine'),
    k(0.14, GETUP_ROLL, 'easeInOutSine'),
    k(0.26, GETUP_PLANT, 'easeInOutSine'),
    k(0.4, GETUP_PUSH, 'easeInOutSine'),
    k(0.56, GETUP_CROUCH, 'easeInOutSine'),
    k(0.7, guardPose()),
  ],
});

// ------------------------------------------------------------------ held (victim of a hold, 1.3s loop)
// The head is clamped under the attacker's arm: the victim folds forward at
// the hips, one hand claws at the attacker's forearm and the other pushes at
// the biceps. The 1.3s tighten/sway cycle matches enemy-headlock-hold so both
// loops line up when started together; the anchor offset in rules.ts places
// the neck inside the arm crook on every frame.
const HELD_GRIP = {
  hips: d(0, 2, 0),
  spine: d(18, 0, 2),
  chest: d(14, -4, 2),
  neck: d(-6, -6, 0),
  head: d(-10, -16, 2),
  armL: d(-99, -17, -11),
  forearmL: d(-121, 0, -17),
  handL: d(0, 0, 0),
  armR: d(-55, 25, 39),
  forearmR: d(-132, 6, 11),
  handR: d(0, 0, 0),
};
const HELD_OPEN: Pose = stance([0, -0.16, 0.03], HELD_GRIP, -52, -10);
// Squeeze beat: the victim is pulled down a touch, the shoulders hunch and
// both hands dig in harder.
const HELD_SQUEEZE: Pose = stance(
  [0, -0.175, 0.036],
  {
    ...HELD_GRIP,
    hips: d(0, 3, 0),
    spine: d(20, 1, 3),
    chest: d(16, -6, 3),
    neck: d(-4, -5, 0),
    head: d(-7, -14, 3),
    armL: d(-102, -17, -10),
    forearmL: d(-124, 0, -17),
    armR: d(-58, 25, 40),
    forearmR: d(-135, 6, 11),
  },
  -52,
  -10,
);
// Twist beat: the victim wrenches to the side, hips lagging behind.
const HELD_TWIST: Pose = stance(
  [0, -0.158, 0.028],
  {
    ...HELD_GRIP,
    hips: d(0, -3, 0),
    spine: d(17, -3, 1),
    chest: d(13, -8, 1),
    neck: d(-6, -3, -1),
    head: d(-10, -10, 1),
    armL: d(-96, -16, -11),
    forearmL: d(-119, 0, -17),
    armR: d(-52, 24, 38),
    forearmR: d(-130, 6, 11),
  },
  -52,
  -10,
);

export const HELD = defineMotion({
  id: 'held',
  label: '拘束',
  sublabel: 'HELD',
  duration: 1.3,
  loop: true,
  keys: [
    k(0, HELD_OPEN, 'easeInOutSine'),
    k(0.34, HELD_SQUEEZE, 'easeInOutSine'),
    k(0.66, HELD_OPEN, 'easeInOutSine'),
    k(0.98, HELD_TWIST, 'easeInOutSine'),
    k(1.3, HELD_OPEN),
  ],
});

// ------------------------------------------------------------------ arm-held (wrist caught, 1.0s loop)
// The attacker pins the player's right wrist between them: she stays upright,
// leaning back with her captured arm held out, free hand prying at his grip.
const ARM_HELD_GRIP = {
  hips: d(0, -3, 0),
  spine: d(4, 2, 0),
  chest: d(5, 4, -2),
  neck: d(-2, -4, 0),
  head: d(-3, -8, 0),
  // Right wrist held in front of her chest by the grunt's left hand.
  armR: d(-20, -15, -15),
  forearmR: d(-100, 0, 0),
  handR: d(0, 0, 0),
  armL: d(-40, 12, 22),
  forearmL: d(-104, 0, 6),
  handL: d(0, 0, 0),
};
const ARM_HELD_OPEN: Pose = stance([0.01, -0.065, 0.005], ARM_HELD_GRIP, -32, -8);
const ARM_HELD_PULL: Pose = stance(
  [0.018, -0.072, -0.012],
  {
    ...ARM_HELD_GRIP,
    hips: d(0, -6, 0),
    spine: d(1, 0, 0),
    chest: d(2, 0, -4),
    head: d(-4, -5, 0),
    armR: d(-18, -15, -15),
    forearmR: d(-105, 0, 0),
    armL: d(-56, 14, 24),
    forearmL: d(-112, 0, 10),
  },
  -32,
  -8,
);
const ARM_HELD_PRY: Pose = stance(
  [0.006, -0.07, 0.012],
  {
    ...ARM_HELD_GRIP,
    hips: d(0, 2, 0),
    spine: d(6, 4, 0),
    chest: d(7, 8, -1),
    head: d(-2, -11, 2),
    armR: d(-24, -15, -15),
    forearmR: d(-96, 0, 0),
    armL: d(-34, 16, 26),
    forearmL: d(-96, 0, 0),
  },
  -32,
  -8,
);

export const ARM_HELD = defineMotion({
  id: 'arm-held',
  label: '腕拘束',
  sublabel: 'ARM HELD',
  duration: 1.0,
  loop: true,
  keys: [
    k(0, ARM_HELD_OPEN, 'easeInOutSine'),
    k(0.25, ARM_HELD_PULL, 'easeInOutSine'),
    k(0.5, ARM_HELD_OPEN, 'easeInOutSine'),
    k(0.75, ARM_HELD_PRY, 'easeInOutSine'),
    k(1.0, ARM_HELD_OPEN),
  ],
});

// ------------------------------------------------------------------ gut-down (knee to the belly, 0.95s)
// Starts on the exact impact pose at t=0 so the frame the knee lands, the
// player is already folded over it with both hands clutching the stomach.
// Then the knees buckle, she drops to a kneel, rolls back and ends in the
// shared DOWN_REST pose so GETUP continues without a pop.
// Impact launch: both feet leave the floor and the whole body snaps into a
// sharp "<" shape — hips punched back, torso folded over the knee, knees
// tucked forward, both hands clamping the stomach.
const GUT_LAUNCH = guardPose(
  {
    hips: d(16, 0, 0),
    spine: d(25, 0, 0),
    chest: d(25, 0, 0),
    neck: d(8, 0, 0),
    head: d(12, 0, 0),
    // Right arm is still caught by the grunt: stretched toward him.
    armR: d(-45, 0, -40),
    forearmR: d(-110, 0, 0),
    handR: d(0, 0, 0),
    // Free hand clamps the stomach.
    armL: d(-70, 14, 38),
    forearmL: d(-124, 0, 0),
    handL: d(-18, 0, 0),
    legL: d(-42, 0, 10),
    shinL: d(64, 0, 0),
    footL: d(-32, 0, 0),
    legR: d(-34, 0, -8),
    shinR: d(60, 0, 0),
    footR: d(-30, 0, 0),
  },
  [-0.004, 0.14, -0.055],
);
// Apex of the launch: she floats a little higher, legs trailing.
const GUT_APEX = guardPose(
  {
    hips: d(18, 0, 0),
    spine: d(25, 0, 0),
    chest: d(25, 0, 0),
    neck: d(8, 0, 0),
    head: d(12, 0, 0),
    armR: d(-45, 0, -40),
    forearmR: d(-110, 0, 0),
    handR: d(0, 0, 0),
    armL: d(-70, 14, 38),
    forearmL: d(-124, 0, 0),
    handL: d(-18, 0, 0),
    legL: d(-44, 0, 10),
    shinL: d(68, 0, 0),
    footL: d(-32, 0, 0),
    legR: d(-36, 0, -8),
    shinR: d(64, 0, 0),
    footR: d(-30, 0, 0),
  },
  [-0.004, 0.24, -0.065],
);
const GUT_FOLD = guardPose(
  {
    hips: d(12, 0, 0),
    spine: d(25, 0, 0),
    chest: d(25, 0, 0),
    neck: d(8, 0, 0),
    head: d(12, 0, 0),
    armR: d(-45, 0, -40),
    forearmR: d(-110, 0, 0),
    handR: d(0, 0, 0),
    armL: d(-72, 14, 40),
    forearmL: d(-126, 0, 0),
    handL: d(-20, 0, 0),
    legL: d(-32, 0, 10),
    shinL: d(46, 0, 0),
    footL: d(-28, 0, 0),
    legR: d(-24, 0, -8),
    shinR: d(42, 0, 0),
    footR: d(-26, 0, 0),
  },
  [-0.004, -0.04, -0.055],
);
// Blow-away poses for the final knee: she stays folded into a "<" while
// flying backwards, right arm still stretched toward the grunt's grip, then
// crashes onto her back and rolls out.
const GUT_LAUNCH_BIG = guardPose(
  {
    hips: d(20, 0, 0),
    spine: d(25, 0, 0),
    chest: d(25, 0, 0),
    neck: d(8, 0, 0),
    head: d(12, 0, 0),
    armR: d(-45, 0, -40),
    forearmR: d(-110, 0, 0),
    handR: d(0, 0, 0),
    armL: d(-46, 18, 54),
    forearmL: d(-92, 0, 0),
    handL: d(0, 0, 0),
    legL: d(-40, 0, 12),
    shinL: d(50, 0, 0),
    footL: d(4, 0, 0),
    legR: d(-32, 0, -12),
    shinR: d(46, 0, 0),
    footR: d(8, 0, 0),
  },
  [0, 0.16, -0.08],
);
const GUT_FLY_ARCH = guardPose(
  {
    hips: d(24, 0, 0),
    spine: d(22, 0, 0),
    chest: d(24, 0, 0),
    neck: d(4, 0, 0),
    head: d(8, 0, 0),
    armR: d(-45, 0, -40),
    forearmR: d(-110, 0, 0),
    handR: d(0, 0, 0),
    armL: d(-36, 18, 58),
    forearmL: d(-50, 0, 0),
    handL: d(0, 0, 0),
    legL: d(-58, 0, 12),
    shinL: d(70, 0, 0),
    footL: d(18, 0, 0),
    legR: d(-48, 0, -12),
    shinR: d(66, 0, 0),
    footR: d(22, 0, 0),
  },
  [0, 0.34, -0.17],
);
const GUT_FLY_FALL = guardPose(
  {
    hips: d(16, 0, 0),
    spine: d(18, 0, 0),
    chest: d(20, 0, 0),
    neck: d(2, 0, 0),
    head: d(4, 0, 0),
    armR: d(-45, 0, -40),
    forearmR: d(-110, 0, 0),
    handR: d(0, 0, 0),
    armL: d(-28, 16, 54),
    forearmL: d(-40, 0, 0),
    handL: d(0, 0, 0),
    legL: d(-50, 0, 12),
    shinL: d(58, 0, 0),
    footL: d(14, 0, 0),
    legR: d(-40, 0, -12),
    shinR: d(54, 0, 0),
    footR: d(18, 0, 0),
  },
  [0, 0.12, -0.14],
);
const GUT_CRASH = guardPose(
  {
    hips: d(-52, -6, 0),
    spine: d(-3, -4, 0),
    chest: d(-3, -5, 0),
    neck: d(-2, 6, 0),
    head: d(-6, 14, 0),
    armL: d(-12, 12, 62),
    forearmL: d(-28, 0, 0),
    handL: d(0, 0, 0),
    armR: d(-45, 0, -40),
    forearmR: d(-110, 0, 0),
    handR: d(0, 0, 0),
    legL: d(-24, 0, 12),
    shinL: d(96, 0, 0),
    footL: d(-34, 0, 0),
    legR: d(6, 0, -12),
    shinR: d(108, 0, 0),
    footR: d(-52, 0, 0),
  },
  [0, -0.4, -0.1],
);

// In-place recoil for each knee of a multi-hit rush: snap onto the folded
// impact pose and stay hunched, ready to be folded again by the next knee.
const GUT_HUNCH = guardPose(
  {
    hips: d(8, 0, 0),
    spine: d(20, 0, 0),
    chest: d(24, 0, 0),
    neck: d(6, 0, 0),
    head: d(10, 0, 0),
    armR: d(-45, 0, -40),
    forearmR: d(-110, 0, 0),
    handR: d(0, 0, 0),
    armL: d(-68, 14, 38),
    forearmL: d(-122, 0, 0),
    handL: d(-18, 0, 0),
    legL: d(-28, 0, 10),
    shinL: d(42, 0, 0),
    footL: d(-26, 0, 0),
    legR: d(-20, 0, -8),
    shinR: d(38, 0, 0),
    footR: d(-24, 0, 0),
  },
  [-0.004, -0.09, -0.05],
);
export const GUT_RECOIL = defineMotion({
  id: 'gut-recoil',
  label: '腹部被弾',
  sublabel: 'GUT HIT',
  duration: 0.78,
  loop: false,
  keys: [
    k(0, GUT_LAUNCH, 'easeOutQuad'),
    k(0.1, GUT_APEX, 'easeOutQuad'),
    k(0.28, GUT_FOLD, 'easeInQuad'),
    k(0.44, GUT_HUNCH, 'easeInOutSine'),
    k(0.78, GUT_HUNCH),
  ],
});

export const GUT_DOWN = defineMotion({
  id: 'gut-down',
  label: '腹部被弾ダウン',
  sublabel: 'GUT DOWN',
  duration: 0.95,
  loop: false,
  keys: [
    k(0, GUT_LAUNCH_BIG, 'easeOutQuad'),
    k(0.1, GUT_FLY_ARCH, 'easeOutQuad'),
    k(0.24, GUT_FLY_FALL, 'easeInQuad'),
    k(0.4, GUT_CRASH, 'easeInQuad'),
    k(0.52, DOWN_KICK, 'easeInOutSine'),
    k(0.64, DOWN_AIR, 'easeInOutSine'),
    k(0.76, DOWN_LIE, 'easeOutQuad'),
    k(0.86, DOWN_BOUNCE, 'easeInOutSine'),
    k(0.95, DOWN_REST),
  ],
});

export const REACTIONS = [HURT, DOWN, GETUP, HELD, ARM_HELD, GUT_RECOIL, GUT_DOWN] satisfies Motion[];

/** Every hit-reaction motion id, derived from the authored reactions. */
export type ReactionId = (typeof REACTIONS)[number]['id'];
