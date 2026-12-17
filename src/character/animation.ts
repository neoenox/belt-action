import { lerpPose, type Pose } from './poses';

export type EasingName =
  | 'linear'
  | 'easeInQuad'
  | 'easeOutQuad'
  | 'easeInOutQuad'
  | 'easeInCubic'
  | 'easeOutCubic'
  | 'easeInOutCubic'
  | 'easeOutQuart'
  | 'easeInOutSine';

export const EASINGS: Record<EasingName, (t: number) => number> = {
  linear: (t) => t,
  easeInQuad: (t) => t * t,
  easeOutQuad: (t) => 1 - (1 - t) * (1 - t),
  easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  easeInCubic: (t) => t * t * t,
  easeOutCubic: (t) => 1 - (1 - t) ** 3,
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  easeOutQuart: (t) => 1 - (1 - t) ** 4,
  easeInOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};

export interface Keyframe {
  /** Seconds from the start of the motion. */
  time: number;
  pose: Pose;
  /** Easing used from this key to the next one. Defaults to easeInOutQuad. */
  easing?: EasingName;
}

/** Identity helper that keeps the literal motion id while still checking the Motion shape. */
export function defineMotion<const M extends Motion>(motion: M): M {
  return motion;
}

export interface Motion {
  id: string;
  /** Japanese display label. */
  label: string;
  /** Short romaji sub-label for the UI. */
  sublabel?: string;
  duration: number;
  loop: boolean;
  keys: Keyframe[];
}

export function wrap(value: number, period: number): number {
  return ((value % period) + period) % period;
}

/** Evaluate a motion at the given time (seconds). */
export function sampleMotion(motion: Motion, time: number): Pose {
  const { keys, duration } = motion;
  const first = keys[0];
  if (!first) return { joints: {} };
  const t = motion.loop ? wrap(time, duration) : Math.min(Math.max(time, 0), duration);
  if (t <= first.time) return first.pose;
  const last = keys[keys.length - 1];
  if (!last) return first.pose;
  if (t >= last.time) return last.pose;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (!a || !b) continue;
    if (t >= a.time && t <= b.time) {
      const span = b.time - a.time;
      const raw = span <= 0 ? 1 : (t - a.time) / span;
      const ease = EASINGS[a.easing ?? 'easeInOutQuad'];
      return lerpPose(a.pose, b.pose, ease(raw));
    }
  }
  return last.pose;
}

export interface PlayOptions {
  /** Seconds to blend from the on-screen pose into the new motion. 0 disables blending. */
  blendDuration?: number;
  /** Called once when a non-looping motion finishes. Not called when interrupted. */
  onComplete?: () => void;
  /** Playback speed multiplier (default 1). Blending still runs in real time. */
  speed?: number;
}

/**
 * Pose-based animation player with interruptible cross-fades.
 * Whenever a motion is played, the new motion blends from the last
 * on-screen pose instead of popping from its own first key.
 */
export class Animator {
  private readonly motions: Map<string, Motion>;
  private current: { motion: Motion; time: number; speed: number; onComplete?: () => void } | null = null;
  private blend: { from: Pose; elapsed: number; duration: number } | null = null;
  private lastPose: Pose | null = null;

  constructor(motions: Motion[]) {
    this.motions = new Map(motions.map((m) => [m.id, m]));
  }

  get currentMotion(): Motion | null {
    return this.current?.motion ?? null;
  }

  get currentTime(): number {
    return this.current?.time ?? 0;
  }

  get currentPose(): Pose | null {
    return this.lastPose;
  }

  play(id: string, options: PlayOptions = {}): void {
    const motion = this.motions.get(id);
    if (!motion) throw new Error(`Unknown motion: ${id}`);
    const blendDuration = options.blendDuration ?? 0.09;
    this.blend =
      blendDuration > 0 && this.lastPose ? { from: this.lastPose, elapsed: 0, duration: blendDuration } : null;
    this.current = { motion, time: 0, speed: options.speed ?? 1, onComplete: options.onComplete };
  }

  update(dt: number): Pose {
    const cur = this.current;
    if (!cur) return this.lastPose ?? { joints: {} };
    const step = Math.max(0, dt);
    cur.time += step * cur.speed;
    let finished = false;
    if (!cur.motion.loop && cur.time >= cur.motion.duration) {
      cur.time = cur.motion.duration;
      finished = true;
    }
    const target = sampleMotion(cur.motion, cur.time);
    let out = target;
    if (this.blend) {
      const b = this.blend;
      b.elapsed += step;
      const k = Math.min(1, b.elapsed / b.duration);
      const smooth = k * k * (3 - 2 * k);
      out = lerpPose(b.from, target, smooth);
      if (k >= 1) this.blend = null;
    }
    this.lastPose = out;
    if (finished) {
      const done = cur.onComplete;
      this.current = null;
      done?.();
    }
    return out;
  }
}

