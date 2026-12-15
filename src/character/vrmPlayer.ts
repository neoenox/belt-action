import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRMHumanBoneName } from '@pixiv/three-vrm';
import type { Pose } from './poses';
import type { Rig } from './rig';
import { createRig } from './rig';

export interface VrmPlayer {
  /** Outer group: position/rotation it like the built-in rig root. */
  group: THREE.Group;
  /** Scaled model height in metres (matched to the built-in character). */
  height: number;
  /** Copy the pose currently written on the given rig onto the VRM skeleton. */
  retarget(rig: Rig, pose: Pose, dt: number): void;
  /** Normalized bone nodes (debug/inspection). */
  bones: Map<string, THREE.Object3D>;
  update(dt: number): void;
}

const MAPPING: Array<[string, VRMHumanBoneName]> = [
  ['hips', 'hips'],
  ['spine', 'spine'],
  ['chest', 'chest'],
  ['neck', 'neck'],
  ['head', 'head'],
  ['armR', 'rightUpperArm'],
  ['forearmR', 'rightLowerArm'],
  ['handR', 'rightHand'],
  ['armL', 'leftUpperArm'],
  ['forearmL', 'leftLowerArm'],
  ['handL', 'leftHand'],
  ['legR', 'rightUpperLeg'],
  ['shinR', 'rightLowerLeg'],
  ['footR', 'rightFoot'],
  ['legL', 'leftUpperLeg'],
  ['shinL', 'leftLowerLeg'],
  ['footL', 'leftFoot'],
];

/** Rest limb direction in the built-in rig's joint-local space. */
const OUR_REST_DIR: Record<string, THREE.Vector3> = {
  hips: new THREE.Vector3(0, 1, 0),
  spine: new THREE.Vector3(0, 1, 0),
  chest: new THREE.Vector3(0, 1, 0),
  neck: new THREE.Vector3(0, 1, 0),
  head: new THREE.Vector3(0, 1, 0),
  armR: new THREE.Vector3(0, -1, 0),
  forearmR: new THREE.Vector3(0, -1, 0),
  handR: new THREE.Vector3(0, -1, 0),
  armL: new THREE.Vector3(0, -1, 0),
  forearmL: new THREE.Vector3(0, -1, 0),
  handL: new THREE.Vector3(0, -1, 0),
  legR: new THREE.Vector3(0, -1, 0),
  shinR: new THREE.Vector3(0, -1, 0),
  footR: new THREE.Vector3(0, 0, 1),
  legL: new THREE.Vector3(0, -1, 0),
  shinL: new THREE.Vector3(0, -1, 0),
  footL: new THREE.Vector3(0, 0, 1),
};

const VRM_CHILD: Partial<Record<string, VRMHumanBoneName>> = {
  hips: 'spine',
  spine: 'chest',
  chest: 'neck',
  neck: 'head',
  rightUpperArm: 'rightLowerArm',
  rightLowerArm: 'rightHand',
  leftUpperArm: 'leftLowerArm',
  leftLowerArm: 'leftHand',
  rightUpperLeg: 'rightLowerLeg',
  rightLowerLeg: 'rightFoot',
  leftUpperLeg: 'leftLowerLeg',
  leftLowerLeg: 'leftFoot',
};

const TARGET_HEIGHT = 1.58;
/** Yaw that turns the model's baked facing (+X in this file) to our +Z front. */
const FACING_Y = -Math.PI / 2;

type VrmLike = {
  scene: THREE.Group;
  humanoid: {
    getNormalizedBoneNode(n: VRMHumanBoneName): THREE.Object3D | null;
    getRawBoneNode(n: VRMHumanBoneName): THREE.Object3D | null;
  };
  update(dt: number): void;
};

/**
 * Load a VRM file (local, author-owned, personal use only) and retarget the
 * built-in rig's poses onto its humanoid skeleton.
 *
 * three-vrm v3 drives the rendered skeleton from a normalized humanoid rig,
 * so poses are written to the normalized bones and vrm.update() propagates
 * them. Rest-pose mismatch (T-pose arms vs arms-down) is handled with a
 * per-bone shortest-arc calibration from the normalized rest limb direction
 * to the built-in rig's rest limb direction.
 */
export async function loadVrmPlayer(url: string): Promise<VrmPlayer> {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.loadAsync(url);
  const vrm = gltf.userData.vrm as VrmLike | undefined;
  if (!vrm) throw new Error('Not a VRM file: ' + url);

  VRMUtils.removeUnnecessaryJoints(gltf.scene);

  const group = new THREE.Group();
  group.name = 'vrm-player';
  const inner = new THREE.Group();
  inner.rotation.y = FACING_Y;
  inner.add(gltf.scene);
  group.add(inner);
  group.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(gltf.scene);
  const rawHeight = Math.max(0.1, box.max.y - box.min.y);
  const scale = TARGET_HEIGHT / rawHeight;
  inner.scale.setScalar(scale);
  inner.position.y = -box.min.y * scale;
  group.updateMatrixWorld(true);

  // Normalized bone nodes + calibrated reference world orientations.
  const nodes = new Map<string, THREE.Object3D>();
  const refWorld = new Map<string, THREE.Quaternion>();
  const probe = createRig();
  probe.root.updateMatrixWorld(true);
  const rigRestWorld = new Map<string, THREE.Quaternion>();
  for (const [jointName] of MAPPING) {
    const joint = probe.joints[jointName as keyof Rig['joints']];
    rigRestWorld.set(jointName, joint.getWorldQuaternion(new THREE.Quaternion()));
  }

  const tmpQ = new THREE.Quaternion();
  for (const [jointName, boneName] of MAPPING) {
    const node = vrm.humanoid.getNormalizedBoneNode(boneName);
    if (!node) continue;
    nodes.set(boneName, node);
    let root: THREE.Object3D = node;
    while (root.parent) root = root.parent;
    root.updateMatrixWorld(true);
    const restWorld = node.getWorldQuaternion(new THREE.Quaternion());

    const ourDir = (OUR_REST_DIR[jointName] ?? new THREE.Vector3(0, 1, 0)).clone();
    const restOur = rigRestWorld.get(jointName);
    if (restOur) ourDir.applyQuaternion(restOur);

    let vrmDir: THREE.Vector3 | null = null;
    const childName = VRM_CHILD[boneName];
    const childNode = childName ? vrm.humanoid.getNormalizedBoneNode(childName) : null;
    if (childNode) {
      const a = node.getWorldPosition(new THREE.Vector3());
      const b = childNode.getWorldPosition(new THREE.Vector3());
      const d = b.sub(a);
      if (d.lengthSq() > 1e-8) vrmDir = d.normalize();
    }
    if (!vrmDir) {
      node.getWorldQuaternion(tmpQ);
      vrmDir = new THREE.Vector3(0, 1, 0).applyQuaternion(tmpQ).normalize();
    }

    // Arm calibration must rotate about the forward (+Z) axis so the T-pose
    // arms lower to the sides without twisting the forward direction sideways
    // (a shortest-arc rotation would send punches/kicks sideways).
    const ourN = ourDir.clone().normalize();
    const calib = new THREE.Quaternion();
    const isArmBone =
      boneName === 'rightUpperArm' || boneName === 'rightLowerArm' || boneName === 'leftUpperArm' || boneName === 'leftLowerArm';
    if (isArmBone) {
      // Normalized space front is -X (arms rest along +/-Z). Rotate about the
      // front axis so T-pose arms lower without twisting forward sideways.
      const axis = new THREE.Vector3(-1, 0, 0);
      const cross = new THREE.Vector3().crossVectors(vrmDir, ourN);
      const angle = Math.atan2(axis.dot(cross), vrmDir.dot(ourN));
      calib.setFromAxisAngle(axis, angle);
    }
    refWorld.set(boneName, calib.multiply(restWorld));
  }

  const hipsNode = nodes.get('hips');
  const hipsRestPos = hipsNode ? hipsNode.position.clone() : new THREE.Vector3();

  const SPACE_A = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
  const SPACE_A_INV = SPACE_A.clone().invert();
  const qOurWorld = new THREE.Quaternion();
  const qRootInv = new THREE.Quaternion();
  const qOurRel = new THREE.Quaternion();
  const qRestOurInv = new THREE.Quaternion();
  const qDelta = new THREE.Quaternion();
  const qDesired = new THREE.Quaternion();
  const qParent = new THREE.Quaternion();

  return {
    group,
    height: TARGET_HEIGHT,
    bones: nodes,
    retarget(rig: Rig, pose: Pose, dt: number): void {
      rig.root.getWorldQuaternion(qRootInv).invert();
      rig.root.updateMatrixWorld(true);
      for (const [jointName, boneName] of MAPPING) {
        const node = nodes.get(boneName);
        const ref = refWorld.get(boneName);
        const restOur = rigRestWorld.get(jointName);
        const joint = rig.joints[jointName as keyof Rig['joints']];
        if (!node || !ref || !restOur || !joint || !node.parent) continue;
        joint.getWorldQuaternion(qOurWorld);
        qOurRel.copy(qRootInv).multiply(qOurWorld);
        qRestOurInv.copy(restOur).invert();
        qDelta.copy(qOurRel).multiply(qRestOurInv);
        // Conjugate the delta into normalized space: A * delta * A^-1.
        qDelta.multiply(SPACE_A_INV).premultiply(SPACE_A);
        qDesired.copy(qDelta).multiply(ref);
        node.parent.getWorldQuaternion(qParent);
        node.quaternion.copy(qParent.invert().multiply(qDesired));
        node.updateWorldMatrix(true, true);
      }
      if (hipsNode) {
        const offset = pose.hipsPos ?? [0, 0, 0];
        // Our axes (front +Z, left +X) -> normalized axes (front -X, left +Z):
        // (x, y, z) -> (-z, y, x).
        hipsNode.position.set(
          hipsRestPos.x - offset[2] / scale,
          hipsRestPos.y + offset[1] / scale,
          hipsRestPos.z + offset[0] / scale,
        );
      }
      vrm.update(Math.max(0, dt));
    },
    update(dt: number): void {
      vrm.update(Math.max(0, dt));
    },
  };
}