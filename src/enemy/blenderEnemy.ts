import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Rig } from '../character/rig';
import type { EnemyKind } from '../game/rules';

/**
 * Glue for the enemy sculpted in Blender (tools/blender/build_enemy.py) and
 * exported as a skinned GLB: 13 body-part meshes share one 17-bone armature
 * (`EnemyRig`) with vertex weights blending across the joints.
 *
 * The armature's rest positions mirror this sculpt's own joint centres (not the
 * procedural rig's), so the authored motion drives the Blender proportions
 * around the right pivots. Each frame we build the model-space deformation
 * D = pose * rest^-1 from the procedural rig's local joint quaternions and set
 * every bone's world matrix to D * bindWorld; three's skinning then blends the
 * meshes between bones (shoulders, elbows, knees, hips, coat skirt).
 *
 * Coordinates: the rig's convention (Y up, +Z forward, its left +X) matches
 * what Blender's Z-up / -Y front becomes on glTF export, so no axis fix-ups
 * are needed; each bone's rest offset is the difference of the two rest points.
 */

interface BoneSpec {
  name: string;
  parent: string | null;
  /** Rest position in model space (x = rig-left, y = up, z = forward), metres. */
  rest: [number, number, number];
}

/** Parents first; same hierarchy as the procedural rig (character/rig.ts). */
const BONES: BoneSpec[] = [
  { name: 'hips', parent: null, rest: [0, 0.93, 0] },
  { name: 'spine', parent: 'hips', rest: [0, 1.0, 0] },
  { name: 'chest', parent: 'spine', rest: [0, 1.07, 0] },
  { name: 'neck', parent: 'chest', rest: [0, 1.47, 0] },
  { name: 'head', parent: 'neck', rest: [0, 1.55, 0] },
  { name: 'armR', parent: 'chest', rest: [-0.212, 1.35, 0] },
  { name: 'forearmR', parent: 'armR', rest: [-0.3, 1.065, 0.035] },
  { name: 'handR', parent: 'forearmR', rest: [-0.365, 0.865, 0.125] },
  { name: 'armL', parent: 'chest', rest: [0.212, 1.35, 0] },
  { name: 'forearmL', parent: 'armL', rest: [0.3, 1.065, 0.035] },
  { name: 'handL', parent: 'forearmL', rest: [0.365, 0.865, 0.125] },
  { name: 'legR', parent: 'hips', rest: [-0.1, 0.93, 0] },
  { name: 'shinR', parent: 'legR', rest: [-0.1, 0.5, 0.02] },
  { name: 'footR', parent: 'shinR', rest: [-0.1, 0.11, 0] },
  { name: 'legL', parent: 'hips', rest: [0.1, 0.93, 0] },
  { name: 'shinL', parent: 'legL', rest: [0.1, 0.5, 0.02] },
  { name: 'footL', parent: 'shinL', rest: [0.1, 0.11, 0] },
];
const BONE_TABLE = new Map(BONES.map((b) => [b.name, b]));

interface Template {
  scene: THREE.Group;
  /** Model-space world matrix of each bone at bind pose. */
  bind: Map<string, THREE.Matrix4>;
  /** Model-space world matrix of each non-bone parent node (armature root). */
  parentBind: Map<string, THREE.Matrix4>;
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

let dracoLoader: DRACOLoader | null = null;

function loadGlb(url: string): Promise<{ scene: THREE.Group }> {
  const loader = new GLTFLoader();
  // Enemy GLBs are Draco-compressed; the decoder ships in public/draco/.
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/');
  }
  loader.setDRACOLoader(dracoLoader);
  return loader.loadAsync(url) as Promise<{ scene: THREE.Group }>;
}

async function parseTemplate(url: string): Promise<Template | null> {
  let gltf;
  try {
    gltf = await loadGlb(url);
  } catch (error) {
    console.warn(`Blender enemy GLB failed to load (${url}); keeping the procedural enemy.`, error);
    return null;
  }
  gltf.scene.updateMatrixWorld(true);
  const bind = new Map<string, THREE.Matrix4>();
  const parentBind = new Map<string, THREE.Matrix4>();
  gltf.scene.traverse((node) => {
    const bone = node as THREE.Bone;
    if (!bone.isBone) return;
    bind.set(bone.name, bone.matrixWorld.clone());
    parentBind.set(bone.name, (bone.parent ? bone.parent.matrixWorld.clone() : new THREE.Matrix4()));
  });
  const missing = BONES.filter((b) => !bind.has(b.name));
  if (missing.length > 0) {
    console.warn(`Blender enemy GLB (${url}) is missing bones:`, missing.map((b) => b.name).join(', '));
    return null;
  }
  return { scene: gltf.scene as THREE.Group, bind, parentBind };
}

export async function loadBlenderEnemyAssets(urls: { grunt?: string; boss?: string }): Promise<BlenderEnemyAssets> {
  const [grunt, boss] = await Promise.all([
    urls.grunt ? parseTemplate(urls.grunt) : Promise.resolve(null),
    urls.boss ? parseTemplate(urls.boss) : Promise.resolve(null),
  ]);
  const templates = new Map<EnemyKind, Template>();
  if (grunt) templates.set('grunt', grunt);
  if (boss) templates.set('boss', boss);
  else if (grunt) templates.set('boss', grunt);

  const offset = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  return {
    has(kind) {
      return templates.has(kind);
    },
    instantiate(kind) {
      const template = templates.get(kind);
      if (!template) return null;
      const root = cloneSkinned(template.scene) as THREE.Group;
      root.name = `blender-enemy-${kind}`;

      const materials: THREE.MeshStandardMaterial[] = [];
      root.traverse((node) => {
        const mesh = node as THREE.SkinnedMesh;
        if (!mesh.isMesh) return;
        const clone = (m: THREE.Material): THREE.Material => {
          const copy = m.clone();
          materials.push(copy as THREE.MeshStandardMaterial);
          return copy;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(clone) : clone(mesh.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // Skinned bounds are computed from the rest pose; keep them visible.
        mesh.frustumCulled = false;
      });

      const bones = new Map<string, THREE.Bone>();
      root.traverse((node) => {
        const bone = node as THREE.Bone;
        if (bone.isBone) bones.set(bone.name, bone);
      });

      return {
        root,
        sync(rig: Rig): void {
          root.position.copy(rig.root.position);
          root.quaternion.copy(rig.root.quaternion);
          root.scale.copy(rig.root.scale);

          // Model-space pose matrices: rest translation + the rig's local joint rotation.
          const pose = new Map<string, THREE.Matrix4>();
          const desired = new Map<string, THREE.Matrix4>();
          for (const spec of BONES) {
            const joint = rig.joints[spec.name as keyof Rig['joints']];
            offset.set(spec.rest[0], spec.rest[1], spec.rest[2]);
            if (spec.parent) {
              const p = BONE_TABLE.get(spec.parent)!.rest;
              offset.x -= p[0];
              offset.y -= p[1];
              offset.z -= p[2];
            }
            const local = new THREE.Matrix4().compose(offset, joint.quaternion, one);
            const world = spec.parent
              ? new THREE.Matrix4().multiplyMatrices(pose.get(spec.parent)!, local)
              : local;
            pose.set(spec.name, world);
            const deform = new THREE.Matrix4()
              .multiplyMatrices(world, new THREE.Matrix4().makeTranslation(-spec.rest[0], -spec.rest[1], -spec.rest[2]));
            desired.set(spec.name, new THREE.Matrix4().multiplyMatrices(deform, template.bind.get(spec.name)!));
          }
          for (const spec of BONES) {
            const bone = bones.get(spec.name);
            if (!bone) continue;
            const parentWorld = spec.parent
              ? desired.get(spec.parent)!
              : template.parentBind.get(spec.name)!;
            bone.matrixAutoUpdate = false;
            bone.matrix.multiplyMatrices(new THREE.Matrix4().copy(parentWorld).invert(), desired.get(spec.name)!);
            bone.matrixWorldNeedsUpdate = true;
          }
        },
        setFlash(on: boolean): void {
          for (const mat of materials) {
            if (!mat.emissive) continue;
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
