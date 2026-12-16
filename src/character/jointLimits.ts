import type { JointName, Vec3 } from './poses';

/**
 * Anatomical joint limits in radians, applied per euler axis (XYZ order,
 * matching joint.rotation). Ranges sit just outside the widest angles used
 * by the authored motions so current animation is untouched, while impossible
 * bends (knee hyperextension, elbow backward, neck spins) are clamped.
 * Measured envelope: docs/notes — see tests/jointLimits coverage via applyPose.
 */
export const JOINT_LIMITS: Record<JointName, { min: Vec3; max: Vec3 }> = {
  hips: { min: [-1.75, -0.7, -0.7], max: [1.75, 1.6, 0.7] },
  spine: { min: [-0.45, -0.35, -0.45], max: [0.45, 0.35, 0.45] },
  chest: { min: [-0.45, -0.45, -0.45], max: [0.45, 0.45, 0.45] },
  neck: { min: [-0.45, -0.8, -0.3], max: [0.45, 0.8, 0.3] },
  head: { min: [-0.45, -0.9, -0.35], max: [0.45, 0.9, 0.35] },
  // Shoulders: large swing plus the guard stance's asymmetric carry.
  armR: { min: [-1.95, -0.6, -1.7], max: [0.9, 0.6, 0.8] },
  armL: { min: [-1.95, -0.3, -0.2], max: [0.8, 0.6, 1.7] },
  // Elbows are hinges: flex toward -X, never bend backward past a few degrees.
  forearmR: { min: [-2.4, -0.3, -0.3], max: [0.25, 0.3, 0.3] },
  forearmL: { min: [-2.4, -0.3, -0.3], max: [0.25, 0.3, 0.3] },
  handR: { min: [-0.55, -1.0, -0.45], max: [1.95, 0.3, 0.45] },
  handL: { min: [-0.55, -0.55, -0.45], max: [1.95, 0.3, 0.45] },
  // Hips: deep flexion for kicks/kneels, limited extension and abduction.
  legR: { min: [-2.65, -0.35, -1.5], max: [0.9, 0.35, 0.3] },
  legL: { min: [-1.8, -0.35, -0.2], max: [0.55, 0.55, 0.35] },
  // Knees: flex up to ~145deg, never hyperextend backward (x < -15deg).
  shinR: { min: [-0.26, -0.2, -0.2], max: [2.55, 0.2, 0.2] },
  shinL: { min: [-0.26, -0.2, -0.2], max: [2.3, 0.2, 0.2] },
  // Ankles: moderate dorsiflexion/plantarflexion.
  footR: { min: [-1.35, -0.3, -0.3], max: [1.6, 0.3, 0.3] },
  footL: { min: [-1.0, -0.3, -0.3], max: [1.0, 0.3, 0.3] },
};

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Clamp one joint's euler angles into JOINT_LIMITS. */
export function clampJoint(name: JointName, angles: Vec3): Vec3 {
  const { min, max } = JOINT_LIMITS[name];
  return [clamp(angles[0], min[0], max[0]), clamp(angles[1], min[1], max[1]), clamp(angles[2], min[2], max[2])];
}
