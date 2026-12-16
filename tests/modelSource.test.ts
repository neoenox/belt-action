import { describe, expect, it } from 'vitest';
import { requestModel } from '../src/character/modelSource';

describe('model selection', () => {
  it('auto-detects the VRM by default and supports explicit overrides', () => {
    expect(requestModel('')).toBe('auto');
    expect(requestModel('?foo=1')).toBe('auto');
    expect(requestModel('?model=vrm')).toBe('vrm');
    expect(requestModel('?model=builtin')).toBe('builtin');
    expect(requestModel('?model=default')).toBe('builtin');
    expect(requestModel('?model=off')).toBe('builtin');
  });
});
