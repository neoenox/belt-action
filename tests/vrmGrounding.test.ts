import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/** Minimal GLB reader: enough to inspect the shipped VRM's skinned vertices
 * without a WebGL context. Keeps the asset-backed grounding check fast. */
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
    nodes: Array<{ name?: string }>;
    skins: Array<{ joints: number[] }>;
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
  const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type] ?? 1;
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

describe('shipped VRM grounding geometry', () => {
  it('places the scaled shoe soles near the stage floor', () => {
    const glb = readGlb('public/models/aaa.vrm');
    const allPositions = glb.json.accessors
      .filter((a) => a.type === 'VEC3' && a.min && a.max)
      .map((a) => ({ min: a.min!, max: a.max! }));
    const rawMinY = Math.min(...allPositions.map((a) => a.min[1]));
    const rawMaxY = Math.max(...allPositions.map((a) => a.max[1]));
    const scale = 1.58 / Math.max(0.1, rawMaxY - rawMinY); // TARGET_HEIGHT in vrmPlayer.ts
    const innerOffsetY = -rawMinY * scale;

    const joints = glb.json.skins[0]!.joints;
    const footJoints = joints
      .map((nodeIndex, index) => ({ name: glb.json.nodes[nodeIndex]?.name ?? '', index }))
      .filter((entry) => /J_Bip_[LR]_Foot$/.test(entry.name))
      .map((entry) => entry.index);
    expect(footJoints).toHaveLength(2);

    for (const footJoint of footJoints) {
      let minSoleY = Infinity;
      let weightedVertices = 0;
      for (const mesh of glb.json.meshes) {
        if (mesh.name !== 'Body (merged)') continue;
        for (const primitive of mesh.primitives) {
          const pos = values(glb, primitive.attributes.POSITION!);
          const skinIndex = values(glb, primitive.attributes.JOINTS_0!);
          const weights = values(glb, primitive.attributes.WEIGHTS_0!);
          for (let i = 0; i < pos.length; i++) {
            const dominant = weights[i]!.reduce((best, w, k) => (w > best.w ? { w, j: skinIndex[i]![k]! } : best), {
              w: 0,
              j: -1,
            });
            if (dominant.j !== footJoint || dominant.w < 0.5) continue;
            weightedVertices++;
            minSoleY = Math.min(minSoleY, pos[i]![1] * scale + innerOffsetY);
          }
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
