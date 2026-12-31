import { clamp, damp, wrapAngle } from "./math";

/** Eyes find the hero within this many metres, and let go a little further away, so they never flicker at the edge. */
const NEAR = 8;
const FAR = 9.5;
/** The same for how far round to the side something is, in radians. */
const BESIDE = 1.75;
const BEHIND = 2.15;
/** How far the eyes themselves can turn, in radians. */
const EYE_REACH = 0.75;
const EYE_LIFT = 0.6;
const BLINK_TIME = 0.16;

interface Point {
  x: number;
  y: number;
  z: number;
}

/** Where something is, seen from a face: how far away, how far to the side and how far up. */
export interface Sight {
  distance: number;
  turn: number;
  lift: number;
}

export function sightOf(face: Point, yaw: number, target: Point): Sight {
  const dx = target.x - face.x;
  const dz = target.z - face.z;
  const distance = Math.hypot(dx, dz);
  return { distance, turn: distance < 0.01 ? 0 : wrapAngle(Math.atan2(dx, dz) - yaw), lift: Math.atan2(target.y - face.y, Math.max(0.3, distance)) };
}

/** Whether to look at it, given whether we already are. */
export function catchesTheEye({ distance, turn }: Sight, already: boolean): boolean {
  return distance < (already ? FAR : NEAR) && Math.abs(turn) < (already ? BEHIND : BESIDE);
}

/** What a character pays attention to: something it sees, straight ahead because it is busy, or nothing much. */
export type Attention = Sight | "ahead" | null;

/** Turns eyes and head smoothly, blinks, and glances about when there is nothing to see. For looks only. */
export class Gaze {
  /** Where the pupils are, from -1 to 1. Both eyes share it, so they can't cross. */
  turn = 0;
  lift = 0;
  /** How far the head turns to help, in radians. */
  head = 0;
  /** 0 is open and 1 is shut. */
  shut = 0;
  looking = false;
  private blinkIn: number;
  private glanceIn: number;
  private glance = 0;

  /** `headReach` is how far the head may turn. `random` keeps characters from blinking together. */
  constructor(private readonly headReach: number, private readonly random: () => number = Math.random) {
    this.blinkIn = 1 + random() * 4;
    this.glanceIn = 1 + random() * 4;
  }

  update(dt: number, attention: Attention): void {
    this.looking = attention !== null && attention !== "ahead" && catchesTheEye(attention, this.looking);
    let turn = 0;
    let lift = 0;
    if (this.looking) {
      ({ turn, lift } = attention as Sight);
    } else if (attention !== "ahead") {
      this.glanceIn -= dt;
      if (this.glanceIn < 0) {
        // A look to one side, then ahead again.
        this.glance = this.glance === 0 ? (this.random() - 0.5) * 1.1 : 0;
        this.glanceIn = this.glance === 0 ? 2 + this.random() * 4 : 0.6 + this.random() * 0.8;
      }
      turn = this.glance;
    }
    const head = this.looking ? clamp(turn * 0.55, -this.headReach, this.headReach) : 0;
    this.head += (head - this.head) * damp(5, dt);
    // The eyes go first and settle as the head catches up.
    this.turn += (clamp((turn - this.head) / EYE_REACH, -1, 1) - this.turn) * damp(11, dt);
    this.lift += (clamp(lift / EYE_LIFT, -1, 1) - this.lift) * damp(11, dt);

    this.blinkIn -= dt;
    if (this.blinkIn < -BLINK_TIME) this.blinkIn = 2 + this.random() * 4;
    this.shut = this.blinkIn < 0 ? Math.sin((-this.blinkIn / BLINK_TIME) * Math.PI) : 0;
  }
}

/**
 * Where a pupil goes on an eyeball, as steps right, up and forward from its place at rest.
 * It follows the curve of the eye and never leaves it.
 */
export function pupilStep(
  eyeSize: readonly [number, number, number],
  pupilSize: readonly [number, number, number],
  rest: readonly [number, number, number],
  turn: number,
  lift: number,
): [number, number, number] {
  const [w, h, d] = eyeSize.map((s) => s / 2) as [number, number, number];
  const roomX = Math.max(0, w - pupilSize[0] / 2);
  const roomY = Math.max(0, h - pupilSize[1] / 2);
  // An oval keeps it off the corners.
  const long = Math.max(1, Math.hypot(turn, lift));
  const x = clamp(rest[0] + (turn / long) * roomX, -roomX, roomX);
  const y = clamp(rest[1] + (lift / long) * roomY, -roomY, roomY);
  const front = (px: number, py: number): number => d * Math.sqrt(Math.max(0, 1 - (px / w) ** 2 - (py / h) ** 2));
  return [x - rest[0], y - rest[1], front(x, y) - front(rest[0], rest[1])];
}
