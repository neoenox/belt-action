import type { GamePhase } from './sim';

/** A run may only start from a menu phase, and never before the player model is ready.
 * The procedural fallback was removed: a failed VRM load is a fatal error, so keeping
 * the start button live would drop the player into a game with no avatar. */
export function canStartRun(phase: GamePhase, playerReady: boolean): boolean {
  return playerReady && (phase === 'title' || phase === 'clear' || phase === 'gameover');
}
