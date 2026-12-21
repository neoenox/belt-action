/** Whether a `pagehide` should tear down cached visual resources.
 *
 * `pagehide` also fires when the browser puts the page into the back/forward
 * cache (`event.persisted === true`). In that case the same JS heap is restored
 * later, so disposing shared geometry/materials here would leave the viewer
 * with effects that cannot render. Only a real unload (`persisted === false`)
 * should dispose them.
 */
export function shouldDisposeOnPageHide(persisted: boolean): boolean {
  return !persisted;
}
