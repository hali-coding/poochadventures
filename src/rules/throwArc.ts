import { TUNING } from "./tuning";

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface Throw {
  from: Point;
  velocity: Point;
  /** Seconds until it reaches the aimed spot. */
  time: number;
}

/** Launch speed that makes a ball land on `to`. Longer throws fly higher. */
export function aimThrow(from: Point, to: Point): Throw {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const time = 0.42 + distance * 0.042;
  return {
    from,
    time,
    velocity: {
      x: (to.x - from.x) / time,
      y: (to.y - from.y) / time + (TUNING.ball.gravity * time) / 2,
      z: (to.z - from.z) / time,
    },
  };
}

export function pointOnThrow(t: Throw, seconds: number): Point {
  return {
    x: t.from.x + t.velocity.x * seconds,
    y: t.from.y + t.velocity.y * seconds - (TUNING.ball.gravity * seconds * seconds) / 2,
    z: t.from.z + t.velocity.z * seconds,
  };
}

/** A basket that slowly fills up again. */
export class Basket {
  balls: number = TUNING.ball.carry;
  private refill = 0;

  update(dt: number): void {
    if (this.balls >= TUNING.ball.carry) {
      this.refill = 0;
      return;
    }
    this.refill += dt;
    if (this.refill < TUNING.ball.basketRefill) return;
    this.refill = 0;
    this.balls++;
  }

  take(): boolean {
    if (this.balls <= 0) return false;
    this.balls--;
    return true;
  }
}
