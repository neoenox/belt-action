import * as THREE from 'three';
import { JOINT_NAMES, type JointName } from './poses';

/** World height of the hips joint when standing at rest (before hipsPos offsets). */
export const REST_HIPS_Y = 0.89;

type ParentName = JointName | 'root';

/** Joint hierarchy. Character faces +Z; its right side is at -X. */
const JOINT_PARENTS: Record<JointName, ParentName> = {
  hips: 'root',
  spine: 'hips',
  chest: 'spine',
  neck: 'chest',
  head: 'neck',
  armR: 'chest',
  forearmR: 'armR',
  handR: 'forearmR',
  armL: 'chest',
  forearmL: 'armL',
  handL: 'forearmL',
  legR: 'hips',
  shinR: 'legR',
  footR: 'shinR',
  legL: 'hips',
  shinL: 'legL',
  footL: 'shinL',
};

const REST_POSITIONS: Record<JointName, readonly [number, number, number]> = {
  hips: [0, REST_HIPS_Y, 0],
  spine: [0, 0.07, 0],
  chest: [0, 0.11, 0],
  neck: [0, 0.19, 0],
  head: [0, 0.04, 0],
  armR: [-0.15, 0.2, 0],
  forearmR: [0, -0.255, 0],
  handR: [0, -0.235, 0],
  armL: [0.15, 0.2, 0],
  forearmL: [0, -0.255, 0],
  handL: [0, -0.235, 0],
  legR: [-0.085, -0.02, 0],
  shinR: [0, -0.41, 0],
  footR: [0, -0.39, 0],
  legL: [0.085, -0.02, 0],
  shinL: [0, -0.41, 0],
  footL: [0, -0.39, 0],
};

export interface Rig {
  root: THREE.Group;
  joints: Record<JointName, THREE.Object3D>;
}

export function createRig(): Rig {
  const root = new THREE.Group();
  root.name = 'player';

  const joints = {} as Record<JointName, THREE.Object3D>;
  for (const name of JOINT_NAMES) {
    const joint = new THREE.Object3D();
    joint.name = name;
    joints[name] = joint;
  }
  for (const name of JOINT_NAMES) {
    const parentName = JOINT_PARENTS[name];
    const parent = parentName === 'root' ? root : joints[parentName];
    const rest = REST_POSITIONS[name];
    joints[name].position.set(rest[0], rest[1], rest[2]);
    parent.add(joints[name]);
  }
  return { root, joints };
}
