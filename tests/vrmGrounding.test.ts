import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

/** Minimal GLB reader: enough to run the real skinning math on the shipped
 * VRM without a WebGL context. */
interface Glb {
  json: {
    accessors: Array<{
      bufferView: number;
      byteOffset?: number;
      componentType: number;
      count: number;
      type: string;
      min?: number[];
      max?: number[];
    }>;
    bufferViews: Array<{ buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }>;
    buffers: Array<{ byteLength: number }>;
    meshes: Array<{ name?: string; primitives: Array<{ attributes: Record<string, number> }> }>;
    nodes: Array<{
      name?: string;
      mesh?: number;
      skin?: number;
      children?: number[];
      translation?: number[];
      rotation?: number[];
      scale?: number[];
      matrix?: number[];
    }>;
    skins: Array<{ joints: number[]; inverseBindMatrices: number; skeleton?: number }>;
  };
  binary: Buffer;
}

function readGlb(path: string): Glb {
  const glb = readFileSync(path);
  expect(glb.toString('ascii', 0, 4)).toBe('glTF');
  let offset = 12;
  let json: Glb['json'] | null = null;
  let binary: Buffer | null = null;
  while (offset + 8 <= glb.length) {
    const length = glb.readUInt32LE(offset);
    const type = glb.readUInt32LE(offset + 4);
    offset += 8;
    if (type === 0x4e4f534a) json = JSON.parse(glb.toString('utf8', offset, offset + length)) as Glb['json'];
    if (type === 0x004e4942) binary = glb.subarray(offset, offset + length);
    offset += length;
  }
  if (!json || !binary) throw new Error('VRM GLB is missing its JSON or BIN chunk');
  return { json, binary };
}

const COMPONENT_BYTES: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };

function values(glb: Glb, accessorIndex: number): number[][] {
  const accessor = glb.json.accessors[accessorIndex]!;
  const view = glb.json.bufferViews[accessor.bufferView]!;
  const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[accessor.type] ?? 1;
  const bytes = COMPONENT_BYTES[accessor.componentType]!;
  const stride = view.byteStride ?? bytes * components;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const out: number[][] = [];
  for (let i = 0; i < accessor.count; i++) {
    const row: number[] = [];
    for (let c = 0; c < components; c++) {
      const p = start + i * stride + c * bytes;
      row.push(
        accessor.componentType === 5126
          ? glb.binary.readFloatLE(p)
          : accessor.componentType === 5121
            ? glb.binary.readUInt8(p)
            : accessor.componentType === 5123
              ? glb.binary.readUInt16LE(p)
              : glb.binary.readUInt32LE(p),
      );
    }
    out.push(row);
  }
  return out;
}

function nodeWorldMatrices(glb: Glb): THREE.Matrix4[] {
  const parent = new Map<number, number>();
  glb.json.nodes.forEach((node, index) => {
    for (const child of node.children ?? []) parent.set(child, index);
  });
  const local = glb.json.nodes.map((node): THREE.Matrix4 => {
    if (node.matrix) return new THREE.Matrix4().fromArray(node.matrix);
    return new THREE.Matrix4().compose(
      new THREE.Vector3(...(node.translation ?? [0, 0, 0])),
      new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
      new THREE.Vector3(...(node.scale ?? [1, 1, 1])),
    );
  });
  const world = local.map(() => new THREE.Matrix4());
  const resolved = local.map(() => false);
  const resolve = (index: number): THREE.Matrix4 => {
    if (resolved[index]) return world[index]!;
    const p = parent.get(index);
    world[index]!.copy(p === undefined ? local[index]! : new THREE.Matrix4().multiplyMatrices(resolve(p), local[index]!));
    resolved[index] = true;
    return world[index]!;
  };
  glb.json.nodes.forEach((_, index) => resolve(index));
  return world;
}

describe('shipped VRM grounding geometry', () => {
  it('places the skinned shoe soles near the stage floor', () => {
    const glb = readGlb('public/models/aaa.vrm');
    const allPositions = glb.json.accessors
      .filter((a) => a.type === 'VEC3' && a.min && a.max)
      .map((a) => ({ min: a.min!, max: a.max! }));
    const rawMinY = Math.min(...allPositions.map((a) => a.min[1]));
    const rawMaxY = Math.max(...allPositions.map((a) => a.max[1]));
    const scale = 1.58 / Math.max(0.1, rawMaxY - rawMinY); // TARGET_HEIGHT in vrmPlayer.ts
    const innerOffsetY = -rawMinY * scale;

    const bodyNodeIndex = glb.json.nodes.findIndex((n) => n.name === 'Body' && n.skin !== undefined);
    expect(bodyNodeIndex).toBeGreaterThanOrEqual(0);
    const bodyNode = glb.json.nodes[bodyNodeIndex]!;
    const skin = glb.json.skins[bodyNode.skin!]!;
    const world = nodeWorldMatrices(glb);
    const inverseBind = values(glb, skin.inverseBindMatrices).map((m) => new THREE.Matrix4().fromArray(m));
    const boneWorld = skin.joints.map((node) => world[node]!);
    const bind = world[bodyNodeIndex]!;
    const bindInverse = bind.clone().invert();

    const footJoints = skin.joints
      .map((nodeIndex, index) => ({ name: glb.json.nodes[nodeIndex]?.name ?? '', index }))
      .filter((entry) => /J_Bip_[LR]_Foot$/.test(entry.name))
      .map((entry) => entry.index);
    expect(footJoints).toHaveLength(2);

    const primitives = (glb.json.meshes.find((m) => m.name === 'Body (merged)')?.primitives ?? []).slice(0, 1);
    for (const footJoint of footJoints) {
      const vertex = new THREE.Vector3();
      const skinned = new THREE.Vector3();
      const transformed = new THREE.Vector3();
      let minSoleY = Infinity;
      let weightedVertices = 0;
      for (const primitive of primitives) {
        const pos = values(glb, primitive.attributes.POSITION!);
        const joints = values(glb, primitive.attributes.JOINTS_0!);
        const weights = values(glb, primitive.attributes.WEIGHTS_0!);
        for (let i = 0; i < pos.length; i++) {
          const footWeight = weights[i]!.reduce((sum, w, k) => (joints[i]![k] === footJoint ? sum + w : sum), 0);
          if (footWeight < 0.5) continue;
          weightedVertices++;
          vertex.set(pos[i]![0], pos[i]![1], pos[i]![2]).applyMatrix4(bind);
          skinned.set(0, 0, 0);
          for (let k = 0; k < joints[i]!.length; k++) {
            const w = weights[i]![k]!;
            if (w === 0) continue;
            const matrix = new THREE.Matrix4()
              .multiplyMatrices(boneWorld[joints[i]![k]!]!, inverseBind[joints[i]![k]!]!)
              .multiplyScalar(w);
            skinned.add(transformed.copy(vertex).applyMatrix4(matrix));
          }
          skinned.applyMatrix4(bindInverse);
          minSoleY = Math.min(minSoleY, skinned.y * scale + innerOffsetY);
        }
      }
      expect(weightedVertices).toBeGreaterThan(20);
      expect(Number.isFinite(minSoleY)).toBe(true);
      // Sole must sit on the floor: tolerate modelling slack, but catch a
      // shrunken model or a shoe offset that would visibly float/sink.
      expect(Math.abs(minSoleY)).toBeLessThan(0.05);
    }
  });
});
