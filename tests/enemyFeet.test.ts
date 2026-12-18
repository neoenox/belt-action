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
/** Every rig scale the game uses: unscaled test rig, grunt and boss. */
const SCALES = [1, ENEMIES.grunt.scale, ENEMIES.boss.scale];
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
  const groundedIds = new Set(['idle', 'walk', 'attack']);
  // Both feet must stay near the floor in these: no step hides a floating foot.
  const plantedIds = new Set(['idle', 'attack']);

  for (const motion of ENEMY_MOTIONS) {
    for (const scale of SCALES) {
      it(`${motion.id}: plants the soles at a scale of ${scale}`, () => {
        let worstSink = 0;
        let worstGap = 0;
        let worstFoot = 0;
        const samples = 24;
        for (let i = 0; i < samples; i++) {
          const time = (i / samples) * motion.duration;
          const { left, right } = settledLowestSoleY(sampleMotion(motion, time), scale);
          const lowest = Math.min(left, right);
          if (-lowest > worstSink) worstSink = -lowest;
          if (lowest > worstGap) worstGap = lowest;
          if (Math.max(left, right) > worstFoot) worstFoot = Math.max(left, right);
        }
        expect(worstSink).toBeLessThan(0.02);
        if (groundedIds.has(motion.id)) expect(worstGap).toBeLessThan(0.04);
        // The higher foot must not float: checked per foot, not just the lowest one.
        if (plantedIds.has(motion.id)) expect(worstFoot).toBeLessThan(0.04);
      });
    }
  }

  it('idle stance is level: both soles within 1.5cm of each other', () => {
    const { left, right } = settledLowestSoleY(sampleMotion(ENEMY_MOTIONS[0], 0), ENEMIES.grunt.scale);
    expect(Math.abs(left - right)).toBeLessThan(0.015);
  });

  it('converges into a deep penetration monotonically, without pops', () => {
    rig.root.scale.setScalar(ENEMIES.grunt.scale);
    applyPose(rig, sampleMotion(ENEMY_MOTIONS[0], 0));
    const clearances: number[] = [];
    for (let i = 0; i < 40; i++) {
      groundFeet(rig, 0, 1 / 60);
      const { left, right } = lowestSoleY();
      clearances.push(Math.min(left, right));
    }
    // No frame moves the sole backwards by more than a hair...
    for (let i = 1; i < clearances.length; i++) {
      expect(clearances[i]! - clearances[i - 1]!).toBeGreaterThan(-0.002);
    }
    // ...and it ends at the clearance instead of oscillating around it.
    expect(Math.abs(clearances[clearances.length - 1]! - CLEARANCE)).toBeLessThan(0.01);
  });

  it('tracks continuously changing poses without pops or deep penetration', () => {
    // Frame by frame on changing animation poses: the grounding correction (IK
    // offset from the authored pose) must change smoothly, and the sole must
    // never end up under the floor. Measuring the correction rather than the
    // raw foot position excludes snaps that are authored into the motion.
    // Down/getup roll the whole body on the floor, so their legs re-plant much
    // faster than a standing motion; they get a wider bound.
    const dt = 1 / 60;
    const jumpLimit: Record<string, number> = { down: 0.12, getup: 0.12 };
    for (const scale of SCALES) {
      rig.root.scale.setScalar(scale);
      for (const motion of ENEMY_MOTIONS) {
        let maxSink = 0;
        let maxCorrectionJump = 0;
        let previous: { left: number; right: number } | null = null;
        const frames = Math.ceil(motion.duration / dt);
        for (let i = 0; i < frames; i++) {
          applyPose(rig, sampleMotion(motion, i * dt));
          const fk = lowestSoleY();
          groundFeet(rig, 0, dt);
          const grounded = lowestSoleY();
          maxSink = Math.max(maxSink, -Math.min(grounded.left, grounded.right));
          const correction = { left: grounded.left - fk.left, right: grounded.right - fk.right };
          if (previous) {
            maxCorrectionJump = Math.max(
              maxCorrectionJump,
              Math.abs(correction.left - previous.left),
              Math.abs(correction.right - previous.right),
            );
          }
          previous = correction;
        }
        console.log(
          `sequential[scale ${scale} ${motion.id}] sink=${(maxSink * 100).toFixed(2)}cm correction jump=${(maxCorrectionJump * 100).toFixed(1)}cm`,
        );
        expect(maxSink).toBeLessThan(0.02);
        expect(maxCorrectionJump).toBeLessThan(jumpLimit[motion.id] ?? 0.04);
      }
    }
  });
});
