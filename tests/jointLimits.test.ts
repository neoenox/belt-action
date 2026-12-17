import { describe, expect, it } from 'vitest';
import { sampleMotion } from '../src/character/animation';
import { clampJoint } from '../src/character/jointLimits';
import { MOTIONS } from '../src/character/motions';
import { JOINT_NAMES, type JointName } from '../src/character/poses';
import { REACTIONS } from '../src/character/reactions';
import { ENEMY_MOTIONS } from '../src/enemy/enemyMotions';

const D = 180 / Math.PI;

describe('joint limits', () => {
  it('every authored motion stays inside the limits (limits never alter current animation)', () => {
    let checked = 0;
    for (const motion of [...MOTIONS, ...REACTIONS, ...ENEMY_MOTIONS]) {
      const n = Math.max(2, Math.round(motion.duration * 120));
      for (let i = 0; i <= n; i++) {
        const pose = sampleMotion(motion, (i / n) * motion.duration);
        for (const name of JOINT_NAMES) {
          const a = pose.joints[name];
          if (!a) continue;
          checked++;
          const c = clampJoint(name, a);
          for (let k = 0; k < 3; k++) {
            expect(Math.abs(c[k] - a[k]) * D, `${motion.id} ${name} axis${k}`).toBe(0);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
    // Heavy: samples every motion at 120 Hz; give it room on a loaded machine.
  }, 30000);

  it('clamps anatomically impossible angles', () => {
    // Knee hyperextension (~-172deg) clamps to the -15deg limit.
    expect(clampJoint('shinR' as JointName, [-3.0, 0, 0])[0]).toBeCloseTo(-0.26, 5);
    // Elbow bending backward clamps near straight.
    expect(clampJoint('forearmR' as JointName, [0.8, 0, 0])[0]).toBeCloseTo(0.25, 5);
    // Neck twist beyond ~46deg clamps.
    expect(Math.abs(clampJoint('neck', [0, 3.0, 0])[1])).toBeLessThanOrEqual(0.8 + 1e-9);
    // Legitimate deep knee flex (~140deg) passes through untouched.
    const deep = clampJoint('shinR' as JointName, [2.44, 0, 0]);
    expect(deep[0]).toBeCloseTo(2.44, 5);
  });
});
