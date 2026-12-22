import type { AttackId, ComboRequest } from './rules';
import type { InputState } from './sim';

export interface GameInput {
  /** Per-frame snapshot. The attack edge is consumed by this call. */
  read(): InputState;
  /** True once per press of Enter / R (start or retry). */
  consumePrimary(): boolean;
  clear(): void;
  dispose(): void;
}

/** J chains punch -> kick -> high (main combo); K chains low -> knee -> axe;
 *  L/I/U fire direct attacks; O is the special (needs a full gauge). */
const ATTACK_KEYS: Record<string, AttackId | ComboRequest> = {
  KeyJ: 'combo',
  KeyK: 'combo-low',
  KeyL: 'upper',
  KeyI: 'rush',
  KeyU: 'elbow',
  KeyO: 'special',
};

/** Touch buttons use data-touch values that mirror the keyboard action names. */
const TOUCH_ATTACKS: Record<string, AttackId | ComboRequest> = {
  combo: 'combo',
  'combo-low': 'combo-low',
  upper: 'upper',
  rush: 'rush',
  elbow: 'elbow',
  special: 'special',
};

type TouchDirection = 'left' | 'right';

/** Keyboard + on-screen touch input. Touch controls are optional: on desktop
 * no matching elements exist and the keyboard path is unchanged. */
export function createInput(
  target: Window = window,
  touchRoot: ParentNode | null = typeof document === 'undefined' ? null : document,
): GameInput {
  const down = new Set<string>();
  let pendingAttack: InputState['attack'] = null;
  let primaryPressed = false;
  // A direction can be held by several fingers at once: track pointer ids so
  // lifting one finger never releases a second one still on the same button.
  const touchPointers = new Map<TouchDirection, Set<number>>();
  const touchCleanups: Array<() => void> = [];

  const onKeyDown = (event: KeyboardEvent): void => {
    const el = event.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
    // Let focused buttons handle Enter/Space natively (avoid double triggers).
    if (el && el.tagName === 'BUTTON' && (event.code === 'Enter' || event.code === 'Space')) return;

    const attack = ATTACK_KEYS[event.code];
    if (attack) {
      if (!event.repeat) pendingAttack = attack;
      event.preventDefault();
      return;
    }
    if (event.code === 'Enter' || event.code === 'KeyR') {
      if (!event.repeat) primaryPressed = true;
      event.preventDefault();
      return;
    }
    if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') event.preventDefault();
    down.add(event.code);
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    down.delete(event.code);
  };

  const onBlur = (): void => {
    down.clear();
    touchPointers.clear();
    // Edges pressed just before a tab switch must not fire on return.
    pendingAttack = null;
    primaryPressed = false;
  };

  if (touchRoot) {
    for (const el of touchRoot.querySelectorAll<HTMLElement>('[data-touch]')) {
      const action = el.dataset.touch ?? '';
      const downHandler = (event: PointerEvent): void => {
        event.preventDefault();
        if (typeof el.setPointerCapture === 'function') {
          try {
            el.setPointerCapture(event.pointerId);
          } catch {
            // Synthetic pointer events (tests / assistive tech) have no active pointer.
          }
        }
        if (action === 'left' || action === 'right') {
          const ids = touchPointers.get(action) ?? new Set<number>();
          ids.add(event.pointerId);
          touchPointers.set(action, ids);
        } else {
          const attack = TOUCH_ATTACKS[action];
          if (attack) pendingAttack = attack;
        }
      };
      const upHandler = (event: PointerEvent): void => {
        if (action === 'left' || action === 'right') {
          const ids = touchPointers.get(action);
          ids?.delete(event.pointerId);
          if (ids?.size === 0) touchPointers.delete(action);
        }
      };
      el.addEventListener('pointerdown', downHandler);
      el.addEventListener('pointerup', upHandler);
      el.addEventListener('pointercancel', upHandler);
      el.addEventListener('lostpointercapture', upHandler);
      touchCleanups.push(() => {
        el.removeEventListener('pointerdown', downHandler);
        el.removeEventListener('pointerup', upHandler);
        el.removeEventListener('pointercancel', upHandler);
        el.removeEventListener('lostpointercapture', upHandler);
      });
    }
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);

  return {
    read(): InputState {
      const attack = pendingAttack;
      pendingAttack = null;
      return {
        left: down.has('KeyA') || down.has('ArrowLeft') || (touchPointers.get('left')?.size ?? 0) > 0,
        right: down.has('KeyD') || down.has('ArrowRight') || (touchPointers.get('right')?.size ?? 0) > 0,
        attack,
      };
    },
    consumePrimary(): boolean {
      const value = primaryPressed;
      primaryPressed = false;
      return value;
    },
    clear(): void {
      down.clear();
      touchPointers.clear();
      pendingAttack = null;
      primaryPressed = false;
    },
    dispose(): void {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
      for (const cleanup of touchCleanups) cleanup();
    },
  };
}
