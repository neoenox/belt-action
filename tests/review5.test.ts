import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createHitFx } from '../src/preview/hitFx';
import { shouldDisposeOnPageHide } from '../src/preview/lifecycle';

/** Small deterministic PRNG so effect layouts can be compared exactly. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Snapshot the transforms of every mesh created by the effect group. */
function snapshot(scene: THREE.Scene): number[] {
  const values: number[] = [];
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    values.push(obj.position.x, obj.position.y, obj.position.z);
    values.push(obj.rotation.x, obj.rotation.y, obj.rotation.z);
    values.push(obj.scale.x, obj.scale.y, obj.scale.z);
  });
  return values.map((v) => Math.round(v * 1e6) / 1e6);
}

function makeFx(rng?: () => number): { scene: THREE.Scene; fx: ReturnType<typeof createHitFx> } {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const fx = rng ? createHitFx(scene, camera, rng) : createHitFx(scene, camera);
  return { scene, fx };
}

describe('adversarial review round 5 regressions', () => {
  it('does not dispose FX on a pagehide that only enters the back/forward cache', () => {
    expect(shouldDisposeOnPageHide(true)).toBe(false);
    expect(shouldDisposeOnPageHide(false)).toBe(true);
  });

  it('produces identical effect layouts for the same seed and different ones for another seed', () => {
    const a = makeFx(seeded(1234));
    const b = makeFx(seeded(1234));
    const c = makeFx(seeded(4321));

    for (const run of [a, b, c]) {
      run.fx.spawn(0.4, 1.2, 0.6, 'heavy');
      run.fx.slash(0.3, 1.1, 0.5, 'heavy');
      run.fx.update(1 / 60);
    }
    expect(snapshot(a.scene)).toEqual(snapshot(b.scene));
    expect(snapshot(a.scene)).not.toEqual(snapshot(c.scene));

    for (const run of [a, b, c]) run.fx.dispose();
  });

  it('reset removes sparks and slashes, and dispose is safe after reset', () => {
    const { scene, fx } = makeFx(seeded(7));
    fx.spawn(0, 1, 0, 'light');
    fx.slash(0, 1, 0, 'light');
    expect(scene.children[0]?.children.length).toBeGreaterThan(0);
    fx.reset();
    expect(scene.children[0]?.children.length).toBe(0);
    expect(() => fx.dispose()).not.toThrow();
    expect(scene.children.length).toBe(0);
  });

  it('scales a spark burst by its size factor so lighter cues do not cover the action', () => {
    const full = makeFx(seeded(99));
    const small = makeFx(seeded(99));
    full.fx.spawn(0.4, 1.2, 0.6, 'light');
    small.fx.spawn(0.4, 1.2, 0.6, 'light', 0.42);
    full.fx.update(1 / 60);
    small.fx.update(1 / 60);
    const fullSpark = full.scene.children[0]!.children[0]!;
    const smallSpark = small.scene.children[0]!.children[0]!;
    expect(fullSpark.scale.x).toBeGreaterThan(0);
    expect(smallSpark.scale.x).toBeCloseTo(fullSpark.scale.x * 0.42, 6);
    expect(smallSpark.scale.y).toBeCloseTo(fullSpark.scale.y * 0.42, 6);

    for (const bad of [0, -0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => small.fx.spawn(0, 1, 0, 'light', bad)).toThrow(/Invalid hit FX size/);
    }
    full.fx.dispose();
    small.fx.dispose();
  });
});
