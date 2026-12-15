import { JOINT_NAMES, type Pose } from './poses';
import { REST_HIPS_Y, type Rig } from './rig';

export interface ApplyPoseOptions {
  /** Elapsed time in seconds, used for the ponytail sway. */
  time?: number;
  /** Multiplier for the ponytail sway (0 freezes it, useful for debug stills). */
  sway?: number;
}

/** Write a pose onto the rig's joint rotations and hips offset. */
export function applyPose(rig: Rig, pose: Pose, options: ApplyPoseOptions = {}): void {
  for (const name of JOINT_NAMES) {
    const rot = pose.joints[name] ?? [0, 0, 0];
    rig.joints[name].rotation.set(rot[0], rot[1], rot[2]);
  }
  const offset = pose.hipsPos ?? [0, 0, 0];
  rig.joints.hips.position.set(offset[0], REST_HIPS_Y + offset[1], offset[2]);

  const t = options.time ?? 0;
  const sway = options.sway ?? 1;
  const [pony1, pony2, pony3] = rig.pony;
  // Resting arc of the high ponytail: sweeps back from the crown, then hangs down.
  pony1.rotation.set(0.38 + Math.sin(t * 2.1) * 0.035 * sway, 0, Math.sin(t * 1.6) * 0.04 * sway);
  pony2.rotation.set(-0.12 + Math.sin(t * 2.1 - 0.7) * 0.07 * sway, 0, Math.sin(t * 1.6 - 0.7) * 0.05 * sway);
  pony3.rotation.set(-0.14 + Math.sin(t * 2.1 - 1.4) * 0.09 * sway, 0, Math.sin(t * 1.6 - 1.4) * 0.06 * sway);
}
