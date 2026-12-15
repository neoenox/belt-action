import { JOINT_NAMES, type Pose } from './poses';
import { REST_HIPS_Y, type Rig } from './rig';

export interface ApplyPoseOptions {
  /** Elapsed time in seconds, used for the ponytail sway. */
  time?: number;
  /** Multiplier for secondary sway (0 freezes it, useful for debug stills). */
  sway?: number;
}

interface SecondaryState {
  lastTime: number;
  prevHipsPos: [number, number, number];
  prevHipsYaw: number;
  ponyPitch: [number, number, number];
  ponyRoll: [number, number, number];
  skirtPitch: number;
  skirtRoll: number;
  skirtYaw: number;
}

const secondaryStates = new WeakMap<Rig, SecondaryState>();

function getSecondaryState(rig: Rig): SecondaryState {
  let state = secondaryStates.get(rig);
  if (!state) {
    state = {
      lastTime: Number.NaN,
      prevHipsPos: [0, 0, 0],
      prevHipsYaw: 0,
      ponyPitch: [0, 0, 0],
      ponyRoll: [0, 0, 0],
      skirtPitch: 0,
      skirtRoll: 0,
      skirtYaw: 0,
    };
    secondaryStates.set(rig, state);
  }
  return state;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function damp(current: number, target: number, speed: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-dt * speed));
}

/**
 * Write a pose onto the rig's joint rotations and hips offset.
 * The ponytail and skirt get velocity-lagged secondary sway: springs driven
 * by the hips' linear/yaw velocity, cascading further toward the tips.
 */
export function applyPose(rig: Rig, pose: Pose, options: ApplyPoseOptions = {}): void {
  for (const name of JOINT_NAMES) {
    const rot = pose.joints[name] ?? [0, 0, 0];
    rig.joints[name].rotation.set(rot[0], rot[1], rot[2]);
  }
  const offset = pose.hipsPos ?? [0, 0, 0];
  rig.joints.hips.position.set(offset[0], REST_HIPS_Y + offset[1], offset[2]);

  const t = options.time ?? 0;
  const sway = options.sway ?? 1;
  const state = getSecondaryState(rig);

  let dt = 0;
  if (Number.isFinite(state.lastTime) && t > state.lastTime) {
    dt = Math.min(0.05, t - state.lastTime);
  }
  if (dt > 0 && sway > 0) {
    const vx = clamp((offset[0] - state.prevHipsPos[0]) / dt, -3, 3);
    const vy = clamp((offset[1] - state.prevHipsPos[1]) / dt, -3, 3);
    const vz = clamp((offset[2] - state.prevHipsPos[2]) / dt, -3, 3);
    const hipsYaw = pose.joints.hips?.[1] ?? 0;
    const yawVel = clamp((hipsYaw - state.prevHipsYaw) / dt, -8, 8);

    const pitchTarget = clamp(vz * 0.45 - vy * 0.25, -0.55, 0.65);
    const rollTarget = clamp(-vx * 0.4, -0.5, 0.5);
    const ponySpeeds = [14, 10, 7] as const;
    for (let i = 0; i < 3; i++) {
      state.ponyPitch[i] = damp(state.ponyPitch[i] ?? 0, pitchTarget, ponySpeeds[i] ?? 10, dt);
      state.ponyRoll[i] = damp(state.ponyRoll[i] ?? 0, rollTarget, ponySpeeds[i] ?? 10, dt);
    }
    state.skirtPitch = damp(state.skirtPitch, clamp(vz * 0.22 - vy * 0.12, -0.3, 0.35), 12, dt);
    state.skirtRoll = damp(state.skirtRoll, clamp(-vx * 0.2, -0.28, 0.28), 12, dt);
    state.skirtYaw = damp(state.skirtYaw, clamp(-yawVel * 0.1, -0.35, 0.35), 8, dt);
  }
  state.prevHipsPos = [offset[0], offset[1], offset[2]];
  state.prevHipsYaw = pose.joints.hips?.[1] ?? 0;
  state.lastTime = t;

  const [pony1, pony2, pony3] = rig.pony;
  const ponyRestX = [0.38, -0.12, -0.14];
  const ponyGain = [0.5, 0.8, 1.1];
  const ponies = [pony1, pony2, pony3];
  for (let i = 0; i < 3; i++) {
    const segment = ponies[i]!;
    const restX = ponyRestX[i] ?? 0;
    const gain = ponyGain[i] ?? 1;
    segment.rotation.set(
      restX + Math.sin(t * 2.1 - i * 0.7) * 0.035 * sway + (state.ponyPitch[i] ?? 0) * gain * sway,
      0,
      Math.sin(t * 1.6 - i * 0.7) * 0.04 * sway + (state.ponyRoll[i] ?? 0) * gain * sway,
    );
  }

  const skirt = rig.joints.hips.children.find((child) => child.name === 'skirt');
  if (skirt) {
    skirt.rotation.set(state.skirtPitch * sway, state.skirtYaw * sway, state.skirtRoll * sway);
  }
}