/** The game has keyboard-only gameplay input. A touch-only device can press
 * the on-screen start button but cannot move or attack, so it must be told
 * explicitly that the game is unsupported there instead of being left stuck. */
export function isTouchOnly(coarsePointer: boolean, finePointer: boolean): boolean {
  return coarsePointer && !finePointer;
}
