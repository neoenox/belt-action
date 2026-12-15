import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sampleMotion } from '../src/character/animation';
import { applyPose } from '../src/character/applyPose';
import { buildPlayer } from '../src/character/buildPlayer';
import { createMaterials } from '../src/character/materials';
import { MOTIONS } from '../src/character/motions';
import { createRig } from '../src/character/rig';

// Geometry-only check (no WebGL needed): build the rig once and measure the
// true lowest vertex of each foot (foot mesh + outline) for sampled poses.
const rig = createRig();
buildPlayer(rig, createMaterials());
const vertex = new THREE.Vector3();

function lowestVertexY(object: THREE.Object3D): number {
  let min = Infinity;
  object.updateWorldMatrix(true, true);
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    const position = mesh.geometry?.getAttribute('position');
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (vertex.y < min) min = vertex.y;
    }
  });
  return min;
}

function lowestFootY(pose: Parameters<typeof applyPose>[1], time: number): { left: number; right: number } {
  applyPose(rig, pose, { time, sway: 0 });
  rig.root.updateMatrixWorld(true);
  return { left: lowestVertexY(rig.joints.footL), right: lowestVertexY(rig.joints.footR) };
}

describe('ground contact', () => {
  for (const motion of MOTIONS) {
    it(`${motion.id}: keeps a foot grounded without deep floor penetration`, () => {
      let worstSink = 0;
      let worstGap = 0;
      let sinkInfo = '';
      let gapInfo = '';
      const samples = 240;
      for (let i = 0; i < samples; i++) {
        const time = (i / samples) * motion.duration;
        const { left, right } = lowestFootY(sampleMotion(motion, time), time);
        const lowest = Math.min(left, right);
        if (-lowest > worstSink) {
          worstSink = -lowest;
          sinkInfo = `t=${time.toFixed(2)} ${left < right ? 'L' : 'R'} (L=${(left * 100).toFixed(1)} R=${(right * 100).toFixed(1)})`;
        }
        if (lowest > worstGap) {
          worstGap = lowest;
          gapInfo = `t=${time.toFixed(2)}`;
        }
      }
      console.log(
        `feet[${motion.id}] sink=${(worstSink * 100).toFixed(1)}cm @${sinkInfo} | gap=${(worstGap * 100).toFixed(1)}cm @${gapInfo}`,
      );
      expect(worstSink).toBeLessThan(0.02);
      expect(worstGap).toBeLessThan(0.04);
    });
  }
});
