import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sampleMotion } from '../src/character/animation';
import { applyPose } from '../src/character/applyPose';
import { groundFeet } from '../src/character/grounding';
import { MOTIONS } from '../src/character/motions';
import { REACTIONS } from '../src/character/reactions';
import { createRig } from '../src/character/rig';

// Geometry-only check (no WebGL needed): attach a synthetic foot matching the
// former built-in foot's sole envelope (capsule bottom at -0.071m below the foot
// joint) and measure its true lowest vertex for sampled poses. The player model
// itself is now VRM-only, so pose grounding is verified against the rig.
// NOTE: this validates the IK envelope, not the shipped VRM's actual shoe mesh;
// tests/review8.test.ts at least verifies the VRM asset exposes both foot bones.
const rig = createRig();
const footGeometry = new THREE.CapsuleGeometry(0.041, 0.092, 4, 10);
footGeometry.rotateX(Math.PI / 2);
footGeometry.translate(0, -0.03, 0.068);
for (const foot of [rig.joints.footL, rig.joints.footR]) {
  foot.add(new THREE.Mesh(footGeometry.clone()));
}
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
function lowestFootY(pose: Parameters<typeof applyPose>[1]): { left: number; right: number } {
  applyPose(rig, pose);
  groundFeet(rig);
  rig.root.updateMatrixWorld(true);
  return { left: lowestVertexY(rig.joints.footL), right: lowestVertexY(rig.joints.footR) };
}

describe('ground contact', () => {
  // Reactions legitimately go airborne (knockdown flight, rising onto the feet),
  // so the both-feet-off-ground gap check only applies to grounded actions.
  const groundedIds = new Set<string>(MOTIONS.map((m) => m.id));
  for (const motion of [...MOTIONS, ...REACTIONS]) {
    it(`${motion.id}: keeps a foot grounded without deep floor penetration`, () => {
      let worstSink = 0;
      let worstGap = 0;
      let sinkInfo = '';
      let gapInfo = '';
      const samples = 240;
      for (let i = 0; i < samples; i++) {
        const time = (i / samples) * motion.duration;
        const { left, right } = lowestFootY(sampleMotion(motion, time));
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
      if (groundedIds.has(motion.id)) expect(worstGap).toBeLessThan(0.04);
    });
  }
});
