/** Bounded integer for the enemy-preview filmstrip (?frames=).
 * Invalid values fall back instead of poisoning camera math with NaN. */
export function parseFrames(value: string | null, fallback = 6): number {
  if (value === null || value.trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(2, Math.min(8, Math.floor(n)));
}

/** Bounded facing angle in radians (?facing=). */
export function parseFacing(value: string | null, fallback = 0.9): number {
  if (value === null || value.trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-Math.PI * 2, Math.min(Math.PI * 2, n));
}
