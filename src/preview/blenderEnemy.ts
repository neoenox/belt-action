import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Rig } from '../character/rig';

/**
 * Glue for the enemy sculpted in Blender (build_enemy2.py) and exported as GLB:
 * the model is split into body-part meshes (part_head, part_armR, ...) at rest
 * pose, and this module re-parents them onto pivots that copy the same joint
 * rotations the procedural rig receives from applyPose() + groundFeet().
 *
 * Coordinates: Blender Z-up / -Y front converts to glTF Y-up / +Z front, which
 * is the rig's convention (character faces +Z, its left is +X). Pivots below
 * are the sculpt's own joint centres (shoulders, elbows, hips, knees), so the
 * authored motion drives the Blender proportions around the right joints.
 */

type PivotKey =
  | 'hips' | 'chest' | 'neck' | 'head'
  | 'armR' | 'armL' | 'forearmR' | 'forearmL' | 'handR' | 'handL'
  | 'legR' | 'legL' | 'footR' | 'footL';

interface PivotSpec {
  key: PivotKey;
  parent: PivotKey | 'root';
  /** Offset from the parent pivot (rig-facing x, up y, forward z). */
  offset: [number, number, number];
  /** Rest-pose world position in the sculpt's unscaled space. */
  world: [number, number, number];
  /** Rig joints whose local rotations compose onto this pivot. */
  joints: string[];
}

const PIVOTS: PivotSpec[] = [
  { key: 'hips', parent: 'root', offset: [0, 0.93, 0], world: [0, 0.93, 0], joints: ['hips'] },
  { key: 'chest', parent: 'hips', offset: [0, 0.14, 0], world: [0, 1.07, 0], joints: ['spine', 'chest'] },
  { key: 'neck', parent: 'chest', offset: [0, 0.40, 0], world: [0, 1.47, 0], joints: ['neck'] },
  { key: 'head', parent: 'neck', offset: [0, 0.08, 0], world: [0, 1.55, 0], joints: ['head'] },
  { key: 'armR', parent: 'chest', offset: [-0.212, 0.28, 0], world: [-0.212, 1.35, 0], joints: ['armR'] },
  { key: 'armL', parent: 'chest', offset: [0.212, 0.28, 0], world: [0.212, 1.35, 0], joints: ['armL'] },
  { key: 'forearmR', parent: 'armR', offset: [-0.088, -0.285, 0.035], world: [-0.30, 1.065, 0.035], joints: ['forearmR'] },
  { key: 'forearmL', parent: 'armL', offset: [0.088, -0.285, 0.035], world: [0.30, 1.065, 0.035], joints: ['forearmL'] },
  { key: 'handR', parent: 'forearmR', offset: [-0.065, -0.20, 0.09], world: [-0.365, 0.865, 0.125], joints: ['handR'] },
  { key: 'handL', parent: 'forearmL', offset: [0.065, -0.20, 0.09], world: [0.365, 0.865, 0.125], joints: ['handL'] },
  { key: 'legR', parent: 'hips', offset: [-0.10, 0, 0], world: [-0.10, 0.93, 0], joints: ['legR'] },
  { key: 'legL', parent: 'hips', offset: [0.10, 0, 0], world: [0.10, 0.93, 0], joints: ['legL'] },
  { key: 'footR', parent: 'legR', offset: [0, -0.82, 0], world: [-0.10, 0.11, 0], joints: ['footR'] },
  { key: 'footL', parent: 'legL', offset: [0, -0.82, 0], world: [0.10, 0.11, 0], joints: ['footL'] },
];

export interface BlenderEnemy {
  root: THREE.Group;
  /** Copy the enemy rig's current pose + root transform onto the sculpt. */
  sync(rig: Rig): void;
  dispose(): void;
}

function pivotFor(partName: string): PivotKey | null {
  const name = partName.replace(/^part_/, '');
  const exact = PIVOTS.find((p) => p.key === name);
  if (exact) return exact.key;
  // FlySeam was exported per side under the hips group; fold both onto hips.
  if (name.startsWith('hips')) return 'hips';
  return null;
}

export async function loadBlenderEnemy(url: string, scene: THREE.Scene): Promise<BlenderEnemy | null> {
  let gltf;
  try {
    gltf = await new GLTFLoader().loadAsync(url);
  } catch (error) {
    console.warn('Blender enemy GLB failed to load; keeping procedural enemy.', error);
    return null;
  }
  const root = new THREE.Group();
  root.name = 'blender-enemy';
  scene.add(root);

  const objects = new Map<PivotKey, THREE.Object3D>();
  const table = new Map(PIVOTS.map((p) => [p.key, p]));
  const ordered = [...PIVOTS].sort((a, b) => depth(a) - depth(b));
  function depth(p: PivotSpec): number {
    let d = 0;
    let cur: PivotSpec | undefined = p;
    while (cur && cur.parent !== 'root') {
      d += 1;
      cur = table.get(cur.parent as PivotKey);
    }
    return d;
  }
  for (const spec of ordered) {
    const obj = new THREE.Object3D();
    obj.name = `pivot-${spec.key}`;
    obj.position.set(spec.offset[0], spec.offset[1], spec.offset[2]);
    objects.set(spec.key, obj);
  }
  for (const spec of ordered) {
    const obj = objects.get(spec.key)!;
    if (spec.parent === 'root') root.add(obj);
    else objects.get(spec.parent)!.add(obj);
  }

  gltf.scene.updateMatrixWorld(true);
  const placed: THREE.Mesh[] = [];
  gltf.scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const key = pivotFor(mesh.name) ?? pivotFor(mesh.parent?.name ?? '');
    if (!key) {
      console.warn('Blender enemy part has no pivot:', mesh.name);
      return;
    }
    const spec = table.get(key)!;
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    geometry.translate(-spec.world[0], -spec.world[1], -spec.world[2]);
    const copy = new THREE.Mesh(geometry, mesh.material);
    copy.name = mesh.name;
    copy.castShadow = true;
    copy.receiveShadow = true;
    objects.get(key)!.add(copy);
    placed.push(copy);
  });

  const q = new THREE.Quaternion();
  const sync = (rig: Rig): void => {
    root.position.copy(rig.root.position);
    root.quaternion.copy(rig.root.quaternion);
    root.scale.copy(rig.root.scale);
    for (const spec of PIVOTS) {
      q.identity();
      for (const joint of spec.joints) q.multiply(rig.joints[joint as keyof Rig['joints']].quaternion);
      objects.get(spec.key)!.quaternion.copy(q);
    }
  };

  return {
    root,
    sync,
    dispose(): void {
      for (const mesh of placed) mesh.geometry.dispose();
      scene.remove(root);
    },
  };
}
