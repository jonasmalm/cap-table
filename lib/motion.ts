/**
 * Small motion toolkit: damped springs rendered as CSS `linear()` easings, so they can be used
 * both by the Web Animations API (`el.animate`) and by plain CSS transitions (via CSS vars).
 */

export interface SpringPreset {
  /** CSS easing function (a `linear()` spring curve, or a cubic-bezier fallback). */
  easing: string;
  /** Milliseconds until the spring has settled. */
  duration: number;
  /** Milliseconds until the motion first (nearly) reaches its target: the moment of "contact". */
  contact: number;
}

interface SpringParams {
  stiffness: number;
  damping: number;
  mass?: number;
}

const FALLBACK_EASING = "cubic-bezier(0.2, 0.9, 0.3, 1.15)";

function supportsLinearEasing(): boolean {
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function") return false;
  return CSS.supports("transition-timing-function", "linear(0, 1)");
}

/** Simulate a unit spring (0 → 1) and sample it into a `linear()` easing string. */
export function spring({ stiffness, damping, mass = 1 }: SpringParams): SpringPreset {
  const dt = 1 / 240;
  const sampleEvery = 4; // one sample per 1/60 s
  let x = 0;
  let v = 0;
  let t = 0;
  let restFor = 0;
  const samples: number[] = [0];
  let step = 0;
  let contact = -1;
  while (t < 2) {
    const force = -stiffness * (x - 1) - damping * v;
    v += (force / mass) * dt;
    x += v * dt;
    t += dt;
    step++;
    if (step % sampleEvery === 0) samples.push(x);
    if (contact < 0 && x >= 0.985) contact = t;
    // Settled once it has stayed within 0.2% of the target for ~50 ms.
    if (Math.abs(1 - x) < 0.002 && Math.abs(v) < 0.05) {
      restFor += dt;
      if (restFor > 0.05) break;
    } else {
      restFor = 0;
    }
  }
  samples.push(1);
  const duration = Math.round(t * 1000);
  const easing = supportsLinearEasing()
    ? `linear(${samples.map((s) => Number(s.toFixed(4))).join(", ")})`
    : FALLBACK_EASING;
  return { easing, duration, contact: Math.round(Math.max(contact, 0) * 1000) };
}

let presets: { snappy: SpringPreset; settle: SpringPreset; slide: SpringPreset; land: SpringPreset } | null = null;

/** Lazily built (needs `CSS.supports`, so not at module load on the server). */
export function springs() {
  if (!presets) {
    presets = {
      // Pickup / lift / zone slide-in: quick, with a slight overshoot.
      snappy: spring({ stiffness: 520, damping: 30 }),
      // Drop landing: one small visible bounce.
      settle: spring({ stiffness: 360, damping: 21 }),
      // Drop: drives home fast with barely any overshoot, so the "click" on contact reads clearly.
      land: spring({ stiffness: 640, damping: 40 }),
      // Neighbours making room / closing gaps: critically damped, no wobble.
      slide: spring({ stiffness: 420, damping: 41 }),
    };
  }
  return presets;
}

/** Expose the spring curves to CSS as `--ease-*` / `--dur-*` custom properties. */
export function installMotionVars() {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  for (const [name, p] of Object.entries(springs())) {
    root.setProperty(`--ease-${name}`, p.easing);
    root.setProperty(`--dur-${name}`, `${p.duration}ms`);
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * `el.animate` that is skipped (returns null) under reduced motion, so callers just land in
 * their final state.
 */
export function animate(
  el: Element | null | undefined,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions | SpringPreset
): Animation | null {
  if (!el || prefersReducedMotion() || typeof (el as HTMLElement).animate !== "function") return null;
  return (el as HTMLElement).animate(keyframes, options);
}

/** Soft rubber-band: linear near zero, asymptotically approaching `max`. */
export function rubberBand(d: number, max: number, softness: number): number {
  return Math.sign(d) * max * (1 - Math.exp(-Math.abs(d) / softness));
}
