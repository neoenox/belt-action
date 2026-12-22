/** Resolve a bundled asset against Vite's configured base (which may be a
 * relative subdirectory path, e.g. `./`). Never hard-code an absolute `/...`
 * URL: that breaks any deployment that is not served from the domain root. */
export function assetUrl(base: string, path: string): string {
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${path.replace(/^\/+/, '')}`;
}
