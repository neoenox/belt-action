import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Rig } from '../character/rig';
import type { EnemyKind } from '../game/rules';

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

const PIVOT_DEPTH: Record<PivotKey, number> = {
  hips: 0, chest: 1, neck: 2, head: 3,
  armR: 2, armL: 2, forearmR: 3, forearmL: 3, handR: 4, handL: 4,
  legR: 1, legL: 1, footR: 2, footL: 2,
};
const PIVOT_TABLE = new Map(PIVOTS.map((p) => [p.key, p]));

function pivotFor(partName: string): PivotKey | null {
  const name = partName.replace(/^part_/, '');
  const exact = PIVOTS.find((p) => p.key === name);
  if (exact) return exact.key;
  // FlySeam was exported per side under the hips group; fold both onto hips.
  if (name.startsWith('hips')) return 'hips';
  return null;
}

interface PartTemplate {
  key: PivotKey;
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface BlenderEnemy {
  root: THREE.Group;
  /** Copy the enemy rig's current pose + root transform onto the sculpt. */
  sync(rig: Rig): void;
  /** Hit flash (emissive) on this instance's cloned materials. */
  setFlash(on: boolean): void;
  /** Fade out (0..1) for the defeated body. */
  setOpacity(opacity: number): void;
  /** Remove from the scene and free this instance's cloned materials. */
  dispose(): void;
}

export interface BlenderEnemyAssets {
  /** Build an instance attached to no scene (caller adds `root`). */
  instantiate(kind: EnemyKind): BlenderEnemy | null;
  has(kind: EnemyKind): boolean;
}

async function parseTemplate(url: string): Promise<PartTemplate[] | null> {
  let gltf;
  try {
    gltf = await new GLTFLoader().loadAsync(url);
  } catch (error) {
    console.warn(`Blender enemy GLB failed to load (${url}); keeping the procedural enemy.`, error);
    return null;
  }
  gltf.scene.updateMatrixWorld(true);
  const parts: PartTemplate[] = [];
  gltf.scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const key = pivotFor(mesh.name) ?? pivotFor(mesh.parent?.name ?? '');
    if (!key) {
      console.warn('Blender enemy part has no pivot:', mesh.name);
      return;
    }
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    const [wx, wy, wz] = PIVOT_TABLE.get(key)!.world;
    geometry.translate(-wx, -wy, -wz);
    const material = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    parts.push({ key, name: mesh.name, geometry, material });
  });
  const resolved = parts.map((p) => p.key);
  if (resolved.length === 0) return null;
  return parts;
}

/**
 * Load one GLB per enemy kind. Instantiation is synchronous: the parsed part
 * templates are shared (geometries) and each instance gets cloned materials so
 * hit flash and defeat fade-out stay per-enemy.
 */
export async function loadBlenderEnemyAssets(urls: { grunt?: string; boss?: string }): Promise<BlenderEnemyAssets> {
  const [grunt, boss] = await Promise.all([
    urls.grunt ? parseTemplate(urls.grunt) : Promise.resolve(null),
    urls.boss ? parseTemplate(urls.boss) : Promise.resolve(null),
  ]);
  const templates = new Map<EnemyKind, PartTemplate[]>();
  if (grunt) templates.set('grunt', grunt);
  if (boss) templates.set('boss', boss);
  else if (grunt) templates.set('boss', grunt);

  const q = new THREE.Quaternion();

  return {
    has(kind) {
      return templates.has(kind);
    },
    instantiate(kind) {
      const template = templates.get(kind);
      if (!template) return null;
      const root = new THREE.Group();
      root.name = `blender-enemy-${kind}`;
      const objects = new Map<PivotKey, THREE.Object3D>();
      const ordered = [...PIVOTS].sort((a, b) => PIVOT_DEPTH[a.key] - PIVOT_DEPTH[b.key]);
      for (const spec of ordered) {
        const obj = new THREE.Object3D();
        obj.name = `pivot-${spec.key}`;
        obj.position.set(spec.offset[0], spec.offset[1], spec.offset[2]);
        objects.set(spec.key, obj);
        if (spec.parent === 'root') root.add(obj);
        else objects.get(spec.parent)!.add(obj);
      }
      const materials: THREE.MeshStandardMaterial[] = [];
      for (const part of template) {
        const material = (part.material as THREE.MeshStandardMaterial).clone();
        materials.push(material);
        const mesh = new THREE.Mesh(part.geometry, material);
        mesh.name = part.name;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        objects.get(part.key)!.add(mesh);
      }

      return {
        root,
        sync(rig: Rig): void {
          root.position.copy(rig.root.position);
          root.quaternion.copy(rig.root.quaternion);
          root.scale.copy(rig.root.scale);
          for (const spec of PIVOTS) {
            q.identity();
            for (const joint of spec.joints) q.multiply(rig.joints[joint as keyof Rig['joints']].quaternion);
            objects.get(spec.key)!.quaternion.copy(q);
          }
        },
        setFlash(on: boolean): void {
          for (const mat of materials) {
            mat.emissive.setHex(on ? 0xffa765 : 0x000000);
            mat.emissiveIntensity = on ? 0.45 : 1;
          }
        },
        setOpacity(opacity: number): void {
          for (const mat of materials) {
            if (typeof mat.opacity !== 'number') continue;
            if (opacity < 1) mat.transparent = true;
            mat.opacity = opacity;
            mat.needsUpdate = true;
          }
        },
        dispose(): void {
          root.removeFromParent();
          for (const mat of materials) mat.dispose();
          // Geometries are shared across instances of the same template.
        },
      };
    },
  };
}
