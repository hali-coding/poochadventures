import { DIFFICULTY, type DifficultyRules } from "../rules/difficulty";
import type { FlatPoint } from "../rules/lockOn";
import { TUNING } from "../rules/tuning";
import type { Orders } from "./grabbitBrain";

/** What every enemy goes through once the bad mood is knocked out of it. */
export type Calm = "dizzy" | "sorry" | "friendly";
export type CalmEvent = "dizzy" | "sorry" | "cheered";

export const distance = (a: FlatPoint, b: FlatPoint): number => Math.hypot(a.x - b.x, a.z - b.z);

export const stay = (face: FlatPoint | null = null): Orders => ({ x: 0, z: 0, speed: 0, face });

export function go(from: FlatPoint, to: FlatPoint, speed: number, face: FlatPoint | null = null): Orders {
  const d = distance(from, to);
  return d < 0.05 ? stay(face) : { x: (to.x - from.x) / d, z: (to.z - from.z) / d, speed, face };
}

/** Shared bookkeeping for enemy decisions. No 3D code, so it can be tested alone. */
export abstract class Mood<S extends string, E extends string, Senses extends { self: FlatPoint; hero: FlatPoint }> {
  state: S | Calm;
  /** Seconds spent in the current state. */
  time = 0;
  rules: DifficultyRules = DIFFICULTY.relaxed;
  protected bopsTaken = 0;
  private length = 0;
  private readonly events: (E | CalmEvent)[] = [];

  constructor(private readonly rest: S) {
    this.state = rest;
  }

  takeEvents(): (E | CalmEvent)[] {
    return this.events.splice(0);
  }

  get cheeredUp(): boolean {
    return this.state === "dizzy" || this.state === "sorry" || this.state === "friendly";
  }

  protected emit(event: E | CalmEvent): void {
    this.events.push(event);
  }

  protected enter(state: S | Calm, length = 0): void {
    this.state = state;
    this.time = 0;
    this.length = length;
  }

  protected get done(): boolean {
    return this.time >= this.length;
  }

  update(dt: number, s: Senses): Orders {
    this.time += dt;
    switch (this.state) {
      case "dizzy":
        if (this.done) {
          this.emit("sorry");
          this.enter("sorry", TUNING.grabbit.sorryTime);
        }
        return stay();
      case "sorry":
        if (this.done) {
          this.emit("cheered");
          this.enter("friendly");
        }
        return stay(s.hero);
      case "friendly":
        return this.relax(s);
      default:
        return this.think(dt, s, this.state as S);
    }
  }

  protected abstract think(dt: number, s: Senses, state: S): Orders;

  /** What a friend does all day. */
  protected abstract relax(s: Senses): Orders;

  protected calmDown(): void {
    this.emit("dizzy");
    this.enter("dizzy", TUNING.grabbit.dizzyTime);
  }

  befriend(): void {
    this.enter("friendly");
  }

  /** The hero took a nap. */
  reset(): void {
    if (this.cheeredUp) return;
    this.bopsTaken = 0;
    this.enter(this.rest);
  }
}
