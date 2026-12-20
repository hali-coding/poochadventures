import { wrapAngle } from "./math";

export interface FlatPoint {
  x: number;
  z: number;
}

const bearing = (from: FlatPoint, to: FlatPoint): number => Math.atan2(to.x - from.x, to.z - from.z);
const distance = (a: FlatPoint, b: FlatPoint): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Picks the best target: close to the hero and near the middle of the view. */
export function pickTarget<T extends FlatPoint>(
  targets: readonly T[],
  hero: FlatPoint,
  viewYaw: number,
  range: number,
): T | null {
  let best: T | null = null;
  let bestScore = Infinity;
  for (const t of targets) {
    const d = distance(hero, t);
    const off = Math.abs(wrapAngle(bearing(hero, t) - viewYaw));
    // Anything within arm's reach counts, even when it is off screen.
    if (d > range || (off > 1.1 && d > 3)) continue;
    const score = d + off * 8;
    if (score < bestScore) {
      best = t;
      bestScore = score;
    }
  }
  return best;
}

/** Next target to the right (direction 1) or left (-1) of the current one. */
export function nextTarget<T extends FlatPoint>(
  targets: readonly T[],
  current: T,
  hero: FlatPoint,
  direction: 1 | -1,
  range: number,
): T {
  const base = bearing(hero, current);
  let best = current;
  let bestTurn = Infinity;
  for (const t of targets) {
    if (t === current || distance(hero, t) > range) continue;
    let turn = wrapAngle(bearing(hero, t) - base) * direction;
    if (turn <= 0) turn += 2 * Math.PI;
    if (turn < bestTurn) {
      best = t;
      bestTurn = turn;
    }
  }
  return best;
}
