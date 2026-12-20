export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Moves `v` towards `target` by at most `maxStep`. */
export function approach(v: number, target: number, maxStep: number): number {
  return Math.abs(target - v) <= maxStep ? target : v + Math.sign(target - v) * maxStep;
}

/** Frame-rate independent smoothing factor. Higher `rate` is snappier. */
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** Wraps an angle to the range -PI to PI. */
export function wrapAngle(a: number): number {
  const w = (a + Math.PI) % (2 * Math.PI);
  return (w < 0 ? w + 2 * Math.PI : w) - Math.PI;
}

export const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

export const approachAngle = (a: number, b: number, maxStep: number): number =>
  a + approach(0, wrapAngle(b - a), maxStep);
