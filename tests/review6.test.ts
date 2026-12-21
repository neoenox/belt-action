import { describe, expect, it } from 'vitest';
import { canStartRun } from '../src/game/startPolicy';
import { gradientStopPosition } from '../src/game/stage';
import { parseFacing, parseFrames } from '../src/preview/params';

describe('adversarial review round 6 regressions', () => {
  it('blocks starting a run until the VRM player is ready', () => {
    expect(canStartRun('title', false)).toBe(false);
    expect(canStartRun('clear', false)).toBe(false);
    expect(canStartRun('gameover', false)).toBe(false);
    expect(canStartRun('title', true)).toBe(true);
    expect(canStartRun('playing', true)).toBe(false);
  });

  it('keeps gradient stop offsets in the intended vertical order', () => {
    // The vertical gradient is drawn bottom->top; offset 0 must stay at t=0.
    expect(gradientStopPosition(0, true)).toBe(0);
    expect(gradientStopPosition(1, true)).toBe(1);
    expect(gradientStopPosition(0, false)).toBe(1);
    expect(gradientStopPosition(1, false)).toBe(0);
    expect(gradientStopPosition(0.25, true, true)).toBe(0.25);
  });

  it('falls back on invalid filmstrip/facing query parameters', () => {
    expect(parseFrames(null)).toBe(6);
    expect(parseFrames('abc')).toBe(6);
    expect(parseFrames('')).toBe(6);
    expect(parseFrames('Infinity')).toBe(6);
    expect(parseFrames('1')).toBe(2);
    expect(parseFrames('99')).toBe(8);
    expect(parseFrames('4.9')).toBe(4);
    expect(parseFrames('6')).toBe(6);

    expect(parseFacing(null)).toBe(0.9);
    expect(parseFacing('abc')).toBe(0.9);
    expect(parseFacing('Infinity')).toBe(0.9);
    expect(parseFacing('1.2')).toBe(1.2);
    expect(parseFacing('999')).toBe(Math.PI * 2);
  });
});
