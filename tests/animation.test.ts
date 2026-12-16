import { describe, expect, it, vi } from 'vitest';
import { Animator, sampleMotion, type Motion } from '../src/character/animation';
import { lerpPose, type Pose } from '../src/character/poses';

const poseA: Pose = { joints: { armR: [0, 0, 0], legL: [-1, 0, 0] }, hipsPos: [0, 0, 0] };
const poseB: Pose = { joints: { armR: [2, 0, 0], legL: [-1, 0, 0] }, hipsPos: [0.4, -0.2, 0] };

const blendMotion: Motion = {
  id: 'blend',
  label: 'Blend',
  duration: 1,
  loop: false,
  keys: [
    { time: 0, pose: poseA, easing: 'linear' },
    { time: 1, pose: poseB },
  ],
};

const snapMotion: Motion = {
  id: 'snap',
  label: 'Snap',
  duration: 1,
  loop: false,
  keys: [
    { time: 0, pose: poseA, easing: 'easeOutCubic' },
    { time: 1, pose: poseB },
  ],
};

const loopMotion: Motion = {
  id: 'loop',
  label: 'Loop',
  duration: 2,
  loop: true,
  keys: [
    { time: 0, pose: poseA, easing: 'linear' },
    { time: 1, pose: poseB, easing: 'linear' },
    { time: 2, pose: poseA },
  ],
};

describe('lerpPose', () => {
  it('interpolates joint angles and hips position', () => {
    const mid = lerpPose(poseA, poseB, 0.5);
    expect(mid.joints.armR?.[0]).toBeCloseTo(1);
    expect(mid.joints.armR?.[1]).toBeCloseTo(0);
    expect(mid.joints.armR?.[2]).toBeCloseTo(0);
    expect(mid.joints.legL?.[0]).toBeCloseTo(-1);
    expect(mid.hipsPos?.[0]).toBeCloseTo(0.2);
    expect(mid.hipsPos?.[1]).toBeCloseTo(-0.1);
  });

  it('takes the shortest arc on multi-axis rotations (no Euler winding)', () => {
    const from: Pose = { joints: { armR: [0, 0, 0] } };
    const to: Pose = { joints: { armR: [Math.PI * 0.9, Math.PI * 0.9, 0] } };
    const mid = lerpPose(from, to, 0.5);
    // Component-wise lerp would give (81deg, 81deg, 0). The slerp midpoint
    // takes the shortest arc, which decomposes with a large Z component.
    expect(Math.abs(mid.joints.armR?.[2] ?? 0)).toBeGreaterThan(0.5);
    expect(Math.hypot(mid.joints.armR?.[0] ?? 0, mid.joints.armR?.[1] ?? 0)).toBeLessThan(1.2);
  });

  it('treats joints missing from one side as rest (zero)', () => {
    const withHead: Pose = { joints: { head: [0.6, 0, 0] } };
    const mid = lerpPose(poseA, withHead, 0.5);
    expect(mid.joints.head?.[0]).toBeCloseTo(0.3);
    expect(mid.joints.armR?.[0]).toBeCloseTo(0);
  });
});

describe('sampleMotion', () => {
  it('interpolates linearly between keys', () => {
    const mid = sampleMotion(blendMotion, 0.25);
    expect(mid.joints.armR?.[0]).toBeCloseTo(0.5);
    expect(mid.hipsPos?.[0]).toBeCloseTo(0.1);
  });

  it('applies the easing of the starting key', () => {
    const mid = sampleMotion(snapMotion, 0.5);
    expect(mid.joints.armR?.[0]).toBeCloseTo(2 * (1 - 0.5 ** 3));
    expect(mid.joints.armR?.[0]).toBeGreaterThan(1.5);
  });

  it('clamps non-loop motions before and after their duration', () => {
    expect(sampleMotion(blendMotion, -3).joints.armR).toEqual([0, 0, 0]);
    expect(sampleMotion(blendMotion, 99).joints.armR).toEqual([2, 0, 0]);
  });

  it('wraps loop motions and repeats the same pose every period', () => {
    const atQuarter = sampleMotion(loopMotion, 0.25);
    const atWrapped = sampleMotion(loopMotion, 2.25);
    expect(atWrapped.joints.armR?.[0]).toBeCloseTo(atQuarter.joints.armR?.[0] ?? NaN);
    expect(sampleMotion(loopMotion, 2).joints.armR).toEqual([0, 0, 0]);
    expect(sampleMotion(loopMotion, 1.5).joints.armR?.[0]).toBeCloseTo(1);
  });

  it('returns the final pose for any time when keys are empty', () => {
    const empty: Motion = { id: 'e', label: 'e', duration: 1, loop: true, keys: [] };
    expect(sampleMotion(empty, 0.5)).toEqual({ joints: {} });
  });
});

describe('Animator', () => {
  it('advances the current motion and returns sampled poses', () => {
    const animator = new Animator([blendMotion]);
    animator.play('blend', { blendDuration: 0 });
    const pose = animator.update(0.25);
    expect(animator.currentMotion?.id).toBe('blend');
    expect(pose.joints.armR?.[0]).toBeCloseTo(0.5);
  });

  it('throws for an unknown motion id', () => {
    const animator = new Animator([blendMotion]);
    expect(() => animator.play('nope')).toThrow(/Unknown motion/);
  });

  it('fires onComplete once for a one-shot motion and then stops', () => {
    const animator = new Animator([blendMotion]);
    const onComplete = vi.fn();
    animator.play('blend', { blendDuration: 0, onComplete });
    animator.update(0.5);
    expect(onComplete).not.toHaveBeenCalled();
    animator.update(0.5);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(animator.currentMotion).toBeNull();
    animator.update(0.5);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('never completes looping motions', () => {
    const animator = new Animator([loopMotion]);
    const onComplete = vi.fn();
    animator.play('loop', { blendDuration: 0, onComplete });
    for (let i = 0; i < 100; i++) animator.update(0.1);
    expect(onComplete).not.toHaveBeenCalled();
    expect(animator.currentMotion?.id).toBe('loop');
  });

  it('can interrupt a motion and does not fire the replaced callback', () => {
    const animator = new Animator([blendMotion, loopMotion]);
    const oldComplete = vi.fn();
    animator.play('blend', { blendDuration: 0, onComplete: oldComplete });
    animator.update(0.3);
    animator.play('loop', { blendDuration: 0 });
    animator.update(2);
    expect(oldComplete).not.toHaveBeenCalled();
    expect(animator.currentMotion?.id).toBe('loop');
  });

  it('starts a new motion from the previous on-screen pose while blending', () => {
    const animator = new Animator([blendMotion, loopMotion]);
    animator.play('blend', { blendDuration: 0 });
    animator.update(0.5); // armR = 1
    const before = animator.update(0); // armR = 1
    expect(before.joints.armR?.[0]).toBeCloseTo(1);

    animator.play('loop', { blendDuration: 0.2 });
    const firstFrame = animator.update(0.02);
    // Close to the previous pose (armR = 1), not the loop's start pose (armR = 0).
    expect(firstFrame.joints.armR?.[0]).toBeGreaterThan(0.9);

    animator.update(0.25); // blend finished, loop time = 0.27
    const afterBlend = animator.update(0);
    const expected = sampleMotion(loopMotion, 0.27);
    expect(afterBlend.joints.armR?.[0]).toBeCloseTo(expected.joints.armR?.[0] ?? NaN);
  });

  it('scales motion time with the playback speed while blending stays in real time', () => {
    const animator = new Animator([blendMotion]);
    const onComplete = vi.fn();
    animator.play('blend', { blendDuration: 0, speed: 2, onComplete });
    const half = animator.update(0.25); // 0.25s real -> 0.5s clip
    expect(half.joints.armR?.[0]).toBeCloseTo(1);
    animator.update(0.25); // 1.0s clip -> finished
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(animator.currentMotion).toBeNull();
  });

  it('lets a callback triggered on completion start the follow-up motion', () => {
    const followUp: Motion = { id: 'idle', label: 'Idle', duration: 1, loop: true, keys: [{ time: 0, pose: poseA }] };
    const animator = new Animator([blendMotion, followUp]);
    animator.play('blend', {
      blendDuration: 0,
      onComplete: () => animator.play('idle', { blendDuration: 0.1 }),
    });
    animator.update(1.1);
    expect(animator.currentMotion?.id).toBe('idle');
    animator.update(0.2);
    expect(animator.currentMotion?.id).toBe('idle');
  });
});
