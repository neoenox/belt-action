import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sampleMotion } from '../src/character/animation';
import { applyPose } from '../src/character/applyPose';
import { groundFeet } from '../src/character/grounding';
import { createRig } from '../src/character/rig';
import { ENEMY_MOTIONS } from '../src/enemy/enemyMotions';
import { ENEMIES } from '../src/game/rules';

// Sole probes matching src/character/grounding.ts (ankle joint space), so the
// measured clearance is exactly what the grounding pass targets.
const SOLE_PROBES: ReadonlyArray<readonly [number, number, number]> = [
  [0, -0.072, -0.02],
  [0, -0.072, 0.06],
  [0, -0.072, 0.13],
  [0, -0.04, 0.17],
  [0.045, -0.055, 0.07],
  [-0.045, -0.055, 0.07],
];
const CLEARANCE = 0.012;
const vertex = new THREE.Vector3();

const rig = createRig();

function lowestSoleY(): { left: number; right: number } {
  rig.root.updateMatrixWorld(true);
  const measure = (ankle: THREE.Object3D) => {
    let min = Infinity;
    for (const p of SOLE_PROBES) {
      vertex.set(p[0], p[1], p[2]).applyMatrix4(ankle.matrixWorld);
      if (vertex.y < min) min = vertex.y;
    }
    return min;
  };
  return { left: measure(rig.joints.footL), right: measure(rig.joints.footR) };
}

/** Apply the pose each frame and let the grounding IK settle, like the game loop. */
function settledLowestSoleY(pose: Parameters<typeof applyPose>[1], scale: number) {
  rig.root.scale.setScalar(scale);
  for (let i = 0; i < 90; i++) {
    applyPose(rig, pose);
    groundFeet(rig, 0, 1 / 60);
  }
  return lowestSoleY();
}

describe('enemy grounding', () => {
  // Enemies render from a scaled rig (grunt 1.06x): the IK must work in world
  // units or the soles end up buried by the scale error.
  const scale = ENEMIES.grunt.scale;
  const groundedIds = new Set(['idle', 'walk', 'attack']);

  for (const motion of ENEMY_MOTIONS) {
    it(`${motion.id}: plants the soles at a scale of ${scale}`, () => {
      let worstSink = 0;
      let worstGap = 0;
      let sinkInfo = '';
      let gapInfo = '';
      const samples = 24;
      for (let i = 0; i < samples; i++) {
        const time = (i / samples) * motion.duration;
        const { left, right } = settledLowestSoleY(sampleMotion(motion, time), scale);
        const lowest = Math.min(left, right);
        if (-lowest > worstSink) {
          worstSink = -lowest;
          sinkInfo = `t=${time.toFixed(2)}`;
        }
        if (lowest > worstGap) {
          worstGap = lowest;
          gapInfo = `t=${time.toFixed(2)}`;
        }
      }
      console.log(
        `enemy feet[${motion.id}] sink=${(worstSink * 100).toFixed(1)}cm @${sinkInfo} | gap=${(worstGap * 100).toFixed(1)}cm @${gapInfo}`,
      );
      expect(worstSink).toBeLessThan(0.02);
      if (groundedIds.has(motion.id)) expect(worstGap).toBeLessThan(0.04);
    });
  }

  it('idle stance is level: both soles within 1.5cm of each other', () => {
    const { left, right } = settledLowestSoleY(sampleMotion(ENEMY_MOTIONS[0], 0), scale);
    expect(Math.abs(left - right)).toBeLessThan(0.015);
  });

  it('grounding is scale invariant (unscaled rig hits the same clearance)', () => {
    const scaled = settledLowestSoleY(sampleMotion(ENEMY_MOTIONS[0], 0), scale);
    const unscaled = settledLowestSoleY(sampleMotion(ENEMY_MOTIONS[0], 0), 1);
    expect(Math.abs(Math.min(scaled.left, scaled.right) - CLEARANCE)).toBeLessThan(0.02);
    expect(Math.abs(Math.min(unscaled.left, unscaled.right) - CLEARANCE)).toBeLessThan(0.02);
  });
});
