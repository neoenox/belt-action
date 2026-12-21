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

/** Keyboard input: A/D or arrows to move, J main combo, K low combo, L uppercut, I dash punch, U elbow, O special, Enter/R start/retry. */
export function createInput(target: Window = window): GameInput {
  const down = new Set<string>();
  let pendingAttack: InputState['attack'] = null;
  let primaryPressed = false;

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
    // Edges pressed just before a tab switch must not fire on return.
    pendingAttack = null;
    primaryPressed = false;
  };

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);

  return {
    read(): InputState {
      const attack = pendingAttack;
      pendingAttack = null;
      return {
        left: down.has('KeyA') || down.has('ArrowLeft'),
        right: down.has('KeyD') || down.has('ArrowRight'),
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
      pendingAttack = null;
      primaryPressed = false;
    },
    dispose(): void {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
    },
  };
}
