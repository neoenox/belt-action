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
  /** Copy the pose currently written on the given rig onto the VRM skeleton.
   * fistAmount 0..1 curls the fingers into a fist (karate hands are mostly fists). */
  retarget(rig: Rig, pose: Pose, dt: number, fistAmount?: number): void;
  /** Normalized bone nodes (debug/inspection). */
  bones: Map<string, THREE.Object3D>;
  /** Raw (rendered) bone nodes (debug/inspection). */
  rawBones: Map<string, THREE.Object3D>;
  /** Normalized rest world quaternions measured at load. */
  restWorld: Map<string, THREE.Quaternion>;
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

const FINGER_BONES: Array<[string, number]> = [];
for (const side of ['left', 'right'] as const) {
  FINGER_BONES.push([side + 'ThumbProximal', 0.7], [side + 'ThumbDistal', 0.5]);
  for (const finger of ['Index', 'Middle', 'Ring', 'Little'] as const) {
    FINGER_BONES.push(
      [side + finger + 'Proximal', 0.9],
      [side + finger + 'Intermediate', 1.0],
      [side + finger + 'Distal', 0.6],
    );
  }
}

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
  const rawNodes = new Map<string, THREE.Object3D>();
  for (const [, boneName] of MAPPING) {
    const raw = vrm.humanoid.getRawBoneNode(boneName);
    if (raw) rawNodes.set(boneName, raw);
  }
  const restWorldMap = new Map<string, THREE.Quaternion>();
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
    restWorldMap.set(boneName, restWorld.clone());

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

  // Finger bones (normalized), with their rest local rotations.
  const fingerNodes = new Map<string, THREE.Object3D>();
  const fingerRestLocal = new Map<string, THREE.Quaternion>();
  for (const [boneName] of FINGER_BONES) {
    const node = vrm.humanoid.getNormalizedBoneNode(boneName as VRMHumanBoneName);
    if (!node) continue;
    fingerNodes.set(boneName, node);
    fingerRestLocal.set(boneName, node.quaternion.clone());
  }

  const hipsNode = nodes.get('hips');
  const hipsRestPos = hipsNode ? hipsNode.position.clone() : new THREE.Vector3();

  // Per-bone local retarget data. Every normalized bone shares the same rest
  // world orientation (Ry(-90deg) measured at load), while built-in joints are
  // identity at rest, so the basis change per bone is B = inverse(restWorld).
  // Reference locals come from the calibrated reference world chain (through
  // unmapped intermediates such as the shoulder bones).
  const boneNameByNode = new Map<THREE.Object3D, string>();
  for (const [name, node] of nodes) boneNameByNode.set(node, name);
  const restWorldOfNode = new Map<THREE.Object3D, THREE.Quaternion>();
  const worldQuatOf = (node: THREE.Object3D): THREE.Quaternion => {
    let q = restWorldOfNode.get(node);
    if (!q) {
      q = node.getWorldQuaternion(new THREE.Quaternion());
      restWorldOfNode.set(node, q);
    }
    return q;
  };
  const refWorldOfNode = new Map<THREE.Object3D, THREE.Quaternion>();
  const refWorldOf = (node: THREE.Object3D): THREE.Quaternion => {
    const cached = refWorldOfNode.get(node);
    if (cached) return cached;
    const boneName = boneNameByNode.get(node);
    let result: THREE.Quaternion;
    if (boneName && refWorld.has(boneName)) {
      result = refWorld.get(boneName)!.clone();
    } else if (node.parent) {
      const parentRef = refWorldOf(node.parent);
      const parentRestInv = worldQuatOf(node.parent).clone().invert();
      result = parentRef.clone().multiply(parentRestInv).multiply(worldQuatOf(node));
    } else {
      result = worldQuatOf(node).clone();
    }
    refWorldOfNode.set(node, result);
    return result;
  };
  const refLocal = new Map<string, THREE.Quaternion>();
  const basisB = new Map<string, THREE.Quaternion>();
  const basisBInv = new Map<string, THREE.Quaternion>();
  for (const [, boneName] of MAPPING) {
    const node = nodes.get(boneName);
    const ref = refWorld.get(boneName);
    const rest = restWorldMap.get(boneName);
    if (!node || !ref || !rest || !node.parent) continue;
    const parentRef = refWorldOf(node.parent);
    refLocal.set(boneName, parentRef.clone().invert().multiply(ref));
    basisB.set(boneName, rest.clone().invert());
    basisBInv.set(boneName, rest.clone());
  }

  const qDelta = new THREE.Quaternion();
  const qCurl = new THREE.Quaternion();
  const FLEX_AXIS = new THREE.Vector3(0, 0, -1);
  const THUMB_AXIS = new THREE.Vector3(0, -1, 0);

  return {
    group,
    height: TARGET_HEIGHT,
    bones: nodes,
    rawBones: rawNodes,
    restWorld: restWorldMap,
    retarget(rig: Rig, pose: Pose, dt: number, fistAmount = 1): void {
      // Per-bone local transfer: q_new = q_ref_local * (B * delta_local * B^-1),
      // where delta_local is the built-in joint's local rotation (identity at rest)
      // and B maps built-in local axes onto normalized local axes for this bone.
      for (const [jointName, boneName] of MAPPING) {
        const node = nodes.get(boneName);
        const qRef = refLocal.get(boneName);
        const b = basisB.get(boneName);
        const bInv = basisBInv.get(boneName);
        const joint = rig.joints[jointName as keyof Rig['joints']];
        if (!node || !qRef || !b || !bInv || !joint) continue;
        qDelta.copy(b).multiply(joint.quaternion).multiply(bInv);
        node.quaternion.copy(qRef).multiply(qDelta);
      }
      // Curl fingers into a fist. Flexion axis in normalized finger-local
      // space is -Z for the fingers; the thumb opposes about +Y instead.
      const fist = Math.min(1, Math.max(0, fistAmount));
      for (const [boneName, curl] of FINGER_BONES) {
        const node = fingerNodes.get(boneName);
        const rest = fingerRestLocal.get(boneName);
        if (!node || !rest) continue;
        const axis = boneName.includes('Thumb') ? THUMB_AXIS : FLEX_AXIS;
        qCurl.setFromAxisAngle(axis, curl * fist);
        node.quaternion.copy(rest).multiply(qCurl);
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