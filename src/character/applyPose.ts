import { clampJoint } from './jointLimits';
import { JOINT_NAMES, type Pose } from './poses';
import { REST_HIPS_Y, type Rig } from './rig';

/** Write a pose onto the rig's joint rotations and hips offset.
 * Joint angles are clamped to anatomical limits (JOINT_LIMITS). */
export function applyPose(rig: Rig, pose: Pose): void {
  for (const name of JOINT_NAMES) {
    const angles = pose.joints[name];
    if (angles) {
      const c = clampJoint(name, angles);
      rig.joints[name].rotation.set(c[0], c[1], c[2]);
    }
  }
  const offset = pose.hipsPos ?? [0, 0, 0];
  rig.joints.hips.position.set(offset[0], REST_HIPS_Y + offset[1], offset[2]);
}
