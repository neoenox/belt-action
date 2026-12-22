import { describe, expect, it } from 'vitest';
import { MOTIONS } from '../src/character/motions';
import { REACTIONS } from '../src/character/reactions';
import { ENEMY_MOTIONS } from '../src/enemy/enemyMotions';
import { ATTACKS, ENEMIES } from '../src/game/rules';
import { shouldCommitMotionKey } from '../src/game/motionPolicy';

const motionDuration = new Map<string, number>();
for (const motion of [...MOTIONS, ...REACTIONS, ...ENEMY_MOTIONS]) {
  motionDuration.set(motion.id, motion.duration);
}

describe('adversarial review round 7 regressions', () => {
  it('does not commit a motion key when the animator rejected an unregistered id', () => {
    expect(shouldCommitMotionKey(true)).toBe(true);
    expect(shouldCommitMotionKey(false)).toBe(false);
  });

  it('every attack motion exists and its clip length matches the simulated timing', () => {
    for (const [id, attack] of Object.entries(ATTACKS)) {
      const clip = motionDuration.get(attack.motion);
      expect(clip, `missing motion ${attack.motion} for attack ${id}`).toBeDefined();
      // AttackDef.duration is the authored clip divided by its playback speed.
      expect(clip! / attack.speed, `timing mismatch for attack ${id}`).toBeCloseTo(attack.duration, 6);
      expect(attack.activeEnd, `active window outside duration for ${id}`).toBeLessThanOrEqual(attack.duration);
    }
    for (const [kind, def] of Object.entries(ENEMIES)) {
      for (const move of def.attacks) {
        const clip = motionDuration.get(move.motion);
        expect(clip, `missing motion ${move.motion} for ${kind}/${move.id}`).toBeDefined();
        // Enemy moves have no playback-speed field by design: clip == simulated duration.
        expect(clip, `timing mismatch for ${kind}/${move.id}`).toBeCloseTo(move.duration, 6);
        expect(move.active).toBeLessThanOrEqual(move.duration);
      }
    }
  });

  it('motion keyframes are ordered and never exceed their declared duration', () => {
    for (const motion of [...MOTIONS, ...REACTIONS, ...ENEMY_MOTIONS]) {
      let previous = -1;
      for (const key of motion.keys) {
        expect(key.time, `${motion.id}: keyframes must be ordered`).toBeGreaterThanOrEqual(previous);
        expect(key.time, `${motion.id}: keyframe past duration`).toBeLessThanOrEqual(motion.duration + 1e-9);
        previous = key.time;
      }
    }
  });
});
