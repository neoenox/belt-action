import type { InputState } from './sim';

export interface GameInput {
  /** Per-frame snapshot. The attack edge is consumed by this call. */
  read(): InputState;
  /** True once per press of Enter / R (start or retry). */
  consumePrimary(): boolean;
  clear(): void;
  dispose(): void;
}

/** One attack button; the simulation chains punch -> kick -> high. */
const ATTACK_KEYS = new Set(['KeyJ']);

/** Keyboard input: A/D or arrows to move, J to attack (chained combo), Enter/R for start/retry. */
export function createInput(target: Window = window): GameInput {
  const down = new Set<string>();
  let pendingAttack: InputState['attack'] = null;
  let primaryPressed = false;

  const onKeyDown = (event: KeyboardEvent): void => {
    const el = event.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
    // Let focused buttons handle Enter/Space natively (avoid double triggers).
    if (el && el.tagName === 'BUTTON' && (event.code === 'Enter' || event.code === 'Space')) return;

    if (ATTACK_KEYS.has(event.code)) {
      if (!event.repeat) pendingAttack = 'combo';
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
