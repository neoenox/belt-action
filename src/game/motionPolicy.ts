/** A motion key is only committed when the animator actually accepted the play()
 * request. Otherwise the same unknown id would be skipped forever while the
 * previous animation keeps looping, silently hiding a registration mistake. */
export function shouldCommitMotionKey(registered: boolean): boolean {
  return registered;
}
