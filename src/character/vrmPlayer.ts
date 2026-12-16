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
  retarget(rig: Rig, pose: Pose, dt: number, fistAmount?: number, expressions?: Record<string, number>): void;
  /** Expression (preset/custom) names available on this model. */
  expressionNames: string[];
  /** Set facial expression weights by name (others reset to 0). */
  setExpressions(values: Record<string, number>): void;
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
  FINGER_BONES.push([side + 'ThumbProximal', 0.5], [side + 'ThumbDistal', 0.6]);
  for (const finger of ['Index', 'Middle', 'Ring', 'Little'] as const) {
    FINGER_BONES.push(
      [side + finger + 'Proximal', 0.95],
      [side + finger + 'Intermediate', 1.05],
      [side + finger + 'Distal', 0.7],
    );
  }
}

// Local-space curl axes in the normalized finger bones (T-pose, palms down).
// Fingers of the right hand point -X and curl toward the palm (-Y) about +Z;
// the left hand mirrors that about -Z. The thumb swings across the palm about
// the palm normal (+/-Y).
const FINGER_FLEX_AXIS = {
  right: new THREE.Vector3(0, 0, 1),
  left: new THREE.Vector3(0, 0, -1),
};
const THUMB_FLEX_AXIS = {
  right: new THREE.Vector3(0, -1, 0),
  left: new THREE.Vector3(0, 1, 0),
};

const TARGET_HEIGHT = 1.58;

type VrmLike = {
  scene: THREE.Group;
  expressionManager?: {
    setValue(name: string, weight: number): void;
    resetValues(): void;
    expressions: Array<{ name: string }>;
  };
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

  const expressionManager = vrm.expressionManager;
  const expressionNames = expressionManager ? expressionManager.expressions.map((expr) => expr.name) : [];
  const applyExpressions = (values?: Record<string, number>): void => {
    if (!expressionManager) return;
    expressionManager.resetValues();
    if (values) {
      for (const [name, weight] of Object.entries(values)) expressionManager.setValue(name, weight);
    }
  };

  VRMUtils.removeUnnecessaryJoints(gltf.scene);

  const group = new THREE.Group();
  group.name = 'vrm-player';
  // The raw VRM and the built-in rig both face +Z, so no yaw correction is needed.
  const inner = new THREE.Group();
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
  const armCalib = new Map<string, THREE.Quaternion>();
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

    // Arm calibration lowers the T-pose arms to the sides (shortest arc from
    // the rest arm direction to our hanging-arm direction, i.e. a rotation
    // about the front-back axis). It is computed once from the upper arm and
    // reused for the lower arm and hand so the whole arm chain shares the same
    // reference frame.
    const ourN = ourDir.clone().normalize();
    const side = boneName.startsWith('right') ? 'right' : boneName.startsWith('left') ? 'left' : null;
    const isArmBone = side !== null && (boneName.endsWith('UpperArm') || boneName.endsWith('LowerArm') || boneName.endsWith('Hand'));
    let calib = side ? armCalib.get(side) : undefined;
    if (isArmBone && !calib) {
      calib = new THREE.Quaternion().setFromUnitVectors(vrmDir, ourN);
      if (side) armCalib.set(side, calib);
    }
    refWorld.set(boneName, isArmBone && calib ? calib.clone().multiply(restWorld) : restWorld.clone());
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
  const parentRefWorld = new Map<string, THREE.Quaternion>();
  const parentRefWorldInv = new Map<string, THREE.Quaternion>();
  for (const [, boneName] of MAPPING) {
    const node = nodes.get(boneName);
    const ref = refWorld.get(boneName);
    if (!node || !ref || !node.parent) continue;
    const parentRef = refWorldOf(node.parent);
    refLocal.set(boneName, parentRef.clone().invert().multiply(ref));
    parentRefWorld.set(boneName, parentRef.clone());
    parentRefWorldInv.set(boneName, parentRef.clone().invert());
  }

  // Normalized world deltas are rotated +90deg about Y relative to the raw model,
  // so our rig rotations are conjugated by the normalized rest world frame.
  const frame = (restWorldMap.get('hips') ?? new THREE.Quaternion()).clone();
  const frameInv = frame.clone().invert();
  const qDelta = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const qCurl = new THREE.Quaternion();

  return {
    group,
    height: TARGET_HEIGHT,
    bones: nodes,
    rawBones: rawNodes,
    restWorld: restWorldMap,
    retarget(rig: Rig, pose: Pose, dt: number, fistAmount = 1, expressions?: Record<string, number>): void {
      // Per-bone local transfer. The normalized bone's world orientation becomes
      // Q_our_world_joint * refWorld_bone, so the delta is conjugated by the
      // parent's reference world frame: q_local = (P^-1 * L * P) * q_ref_local.
      for (const [jointName, boneName] of MAPPING) {
        const node = nodes.get(boneName);
        const qRef = refLocal.get(boneName);
        const pRef = parentRefWorld.get(boneName);
        const pRefInv = parentRefWorldInv.get(boneName);
        const joint = rig.joints[jointName as keyof Rig['joints']];
        if (!node || !qRef || !pRef || !pRefInv || !joint) continue;
        qDelta.copy(frame).multiply(joint.quaternion).multiply(frameInv);
        qTmp.copy(pRefInv).multiply(qDelta).multiply(pRef);
        node.quaternion.copy(qTmp).multiply(qRef);
      }
      // Curl fingers into a fist with per-hand axes (see FINGER_FLEX_AXIS).
      const fist = Math.min(1, Math.max(0, fistAmount));
      for (const [boneName, curl] of FINGER_BONES) {
        const node = fingerNodes.get(boneName);
        const rest = fingerRestLocal.get(boneName);
        if (!node || !rest) continue;
        const side = boneName.startsWith('right') ? 'right' : 'left';
        const axis = boneName.includes('Thumb') ? THUMB_FLEX_AXIS[side] : FINGER_FLEX_AXIS[side];
        qCurl.setFromAxisAngle(axis, curl * fist);
        node.quaternion.copy(rest).multiply(qCurl);
      }
      if (hipsNode) {
        const offset = pose.hipsPos ?? [0, 0, 0];
        // Normalized hips positions use the same axes as our rig (left +X, up +Y, front +Z).
        hipsNode.position.set(
          hipsRestPos.x + offset[0] / scale,
          hipsRestPos.y + offset[1] / scale,
          hipsRestPos.z + offset[2] / scale,
        );
      }
      applyExpressions(expressions);
      vrm.update(Math.max(0, dt));
    },
    expressionNames,
    setExpressions(values: Record<string, number>): void {
      applyExpressions(values);
    },
    update(dt: number): void {
      vrm.update(Math.max(0, dt));
    },
  };
}