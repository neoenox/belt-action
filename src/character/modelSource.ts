export type ModelRequest = 'vrm' | 'builtin' | 'auto';

/**
 * Which player model to show.
 *  - ?model=vrm      force the local VRM (public/models/aaa.vrm, gitignored)
 *  - ?model=builtin  force the built-in procedural character
 *  - otherwise       auto: use the VRM when the file exists, else the built-in character
 */
export function requestModel(search: string = window.location.search): ModelRequest {
  const value = new URLSearchParams(search).get('model');
  if (value === 'vrm') return 'vrm';
  if (value === 'builtin' || value === 'default' || value === 'off') return 'builtin';
  return 'auto';
}
