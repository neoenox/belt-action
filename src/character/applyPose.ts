import { JOINT_NAMES, type Pose } from './poses';
import { REST_HIPS_Y, type Rig } from './rig';

/** Write a pose onto the rig's joint rotations and hips offset. */
export function applyPose(rig: Rig, pose: Pose): void {
  for (const name of JOINT_NAMES) {
    const angles = pose.joints[name];
    if (angles) rig.joints[name].rotation.set(angles[0], angles[1], angles[2]);
  }
  const offset = pose.hipsPos ?? [0, 0, 0];
  rig.joints.hips.position.set(offset[0], REST_HIPS_Y + offset[1], offset[2]);
}
