import * as THREE from 'three';

/** Joint names of the player rig. Keys are also the Object3D names in rig.ts. */
export const JOINT_NAMES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'armR',
  'forearmR',
  'handR',
  'armL',
  'forearmL',
  'handL',
  'legR',
  'shinR',
  'footR',
  'legL',
  'shinL',
  'footL',
] as const;

export type JointName = (typeof JOINT_NAMES)[number];

/** [x, y, z] in radians. */
export type Vec3 = [number, number, number];

export interface Pose {
  readonly joints: Partial<Record<JointName, Vec3>>;
  /** Offset from the rest position of the hips, in metres. */
  readonly hipsPos?: Vec3;
}

const ZERO: Vec3 = [0, 0, 0];
const DEG = Math.PI / 180;

/** Convert [x, y, z] degrees to radians for readable pose tables. */
export function d(x: number, y: number, z: number): Vec3 {
  return [x * DEG, y * DEG, z * DEG];
}

export function pose(joints: Partial<Record<JointName, Vec3>>, hipsPos?: Vec3): Pose {
  return hipsPos ? { joints, hipsPos } : { joints };
}

const qA = new THREE.Quaternion();
const qB = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();

/**
 * Interpolate between poses. Joint rotations go through quaternion slerp
 * (shortest arc, no Euler gimbal winding on multi-axis keys); the hips
 * offset is plain linear interpolation.
 */
export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const joints: Partial<Record<JointName, Vec3>> = {};
  for (const name of JOINT_NAMES) {
    const av = a.joints[name];
    const bv = b.joints[name];
    if (!av && !bv) continue;
    const a0 = av ?? ZERO;
    const b0 = bv ?? ZERO;
    qA.setFromEuler(tmpEuler.set(a0[0], a0[1], a0[2], 'XYZ'));
    qB.setFromEuler(tmpEuler.set(b0[0], b0[1], b0[2], 'XYZ'));
    qA.slerp(qB, t);
    tmpEuler.setFromQuaternion(qA, 'XYZ');
    joints[name] = [tmpEuler.x, tmpEuler.y, tmpEuler.z];
  }
  const ap = a.hipsPos ?? ZERO;
  const bp = b.hipsPos ?? ZERO;
  const hipsPos: Vec3 | undefined =
    a.hipsPos || b.hipsPos
      ? [ap[0] + (bp[0] - ap[0]) * t, ap[1] + (bp[1] - ap[1]) * t, ap[2] + (bp[2] - ap[2]) * t]
      : undefined;
  return hipsPos ? { joints, hipsPos } : { joints };
}
