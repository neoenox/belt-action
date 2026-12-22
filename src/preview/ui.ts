import type { Motion } from '../character/animation';

export interface PreviewUI {
  setActive(id: string): void;
  dispose(): void;
}

export interface PreviewUIOptions {
  motions: Motion[];
  onSelect(id: string): void;
  /** Number-key shortcuts (1..N). Disable for secondary rows like the enemy dummy. */
  keyboard?: boolean;
}

/** Builds the motion buttons inside the nav element and wires keyboard shortcuts 1-5. */
export function createPreviewUI(nav: HTMLElement, options: PreviewUIOptions): PreviewUI {
  const buttons = new Map<string, HTMLButtonElement>();

  options.motions.forEach((motion, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'motion';
    button.dataset.motion = motion.id;
    button.setAttribute('aria-pressed', 'false');

    const key = document.createElement('span');
    key.className = 'motion__key';
    key.textContent = String(index + 1);

    const label = document.createElement('span');
    label.className = 'motion__label';
    label.textContent = motion.label;

    const sub = document.createElement('span');
    sub.className = 'motion__sub';
    sub.textContent = (motion.sublabel ?? '').toUpperCase();
    button.title = `${motion.label}${motion.sublabel ? ` — ${motion.sublabel}` : ''}`;

    button.append(key, label, sub);
    button.addEventListener('click', () => options.onSelect(motion.id));
    nav.append(button);
    buttons.set(motion.id, button);
  });

  const onKeyDown = options.keyboard === false ? null : (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    const index = Number.parseInt(event.key, 10);
    if (!Number.isInteger(index) || index < 1 || index > options.motions.length) return;
    const motion = options.motions[index - 1];
    if (motion) {
      event.preventDefault();
      options.onSelect(motion.id);
    }
  };
  if (onKeyDown) window.addEventListener('keydown', onKeyDown);

  return {
    setActive(id: string): void {
      for (const [motionId, button] of buttons) {
        const active = motionId === id;
        button.setAttribute('aria-pressed', String(active));
        button.classList.toggle('is-active', active);
      }
    },
    dispose(): void {
      if (onKeyDown) window.removeEventListener('keydown', onKeyDown);
      for (const button of buttons.values()) button.remove();
      buttons.clear();
    },
  };
}
