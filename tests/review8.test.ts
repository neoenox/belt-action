import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { assetUrl } from '../src/assetUrl';
import { isTouchOnly } from '../src/game/devicePolicy';

describe('adversarial review round 8 regressions', () => {
  it('resolves bundled assets against a relative Vite base', () => {
    expect(assetUrl('./', 'models/aaa.vrm')).toBe('./models/aaa.vrm');
    expect(assetUrl('/belt-action/', 'models/aaa.vrm')).toBe('/belt-action/models/aaa.vrm');
    expect(assetUrl('/belt-action', '/models/aaa.vrm')).toBe('/belt-action/models/aaa.vrm');
  });

  it('flags touch-only devices as unable to play a keyboard-only game', () => {
    expect(isTouchOnly(true, false)).toBe(true);
    expect(isTouchOnly(true, true)).toBe(false); // touch laptop with a keyboard
    expect(isTouchOnly(false, true)).toBe(false);
    expect(isTouchOnly(false, false)).toBe(false); // no pointer info: allow
  });

  it('the shipped VRM asset contains both foot bones for grounding', () => {
    const glb = readFileSync('public/models/aaa.vrm');
    expect(glb.toString('ascii', 0, 4)).toBe('glTF');
    const jsonLength = glb.readUInt32LE(12);
    expect(glb.readUInt32LE(16)).toBe(0x4e4f534a); // JSON chunk
    const json = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength)) as {
      nodes: Array<{ name?: string; translation?: number[] }>;
    };
    const foot = json.nodes.filter((n) => /J_Bip_[LR]_Foot$/.test(n.name ?? ''));
    expect(foot).toHaveLength(2);
    for (const bone of foot) {
      expect(bone.translation?.every((v) => Number.isFinite(v))).toBe(true);
    }
  });
});
