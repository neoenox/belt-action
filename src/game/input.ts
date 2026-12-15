import type { AttackId } from './rules';
import type { InputState } from './sim';

export interface GameInput {
  /** Per-frame snapshot. The attack edge is consumed by this call. */
  read(): InputState;
  /** True once per press of Enter / R (start or retry). */
  consumePrimary(): boolean;
  clear(): void;
  dispose(): void;
}

const ATTACK_KEYS: Record<string, AttackId> = {
  KeyJ: 'punch',
  KeyK: 'kick',
  KeyL: 'high',
};

/** Keyboard input: A/D or arrows to move, J/K/L to attack, Enter/R for start/retry. */
export function createInput(target: Window = window): GameInput {
  const down = new Set<string>();
  let pendingAttack: AttackId | null = null;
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
