import type { LevelId } from "../levels/types";
import { DIFFICULTY } from "./difficulty";
import { Health } from "./health";
import { TUNING } from "./tuning";

/** Bump this when the shape changes, and teach `parseSave` to read the old one. */
const VERSION = 1;

export interface Place {
  level: LevelId;
  entry: string | null;
  /** Which cushion the hero last rested on in this level. */
  cushion: number | null;
}

/** Levels that a saved game can be in. The practice paddock never saves. */
const SAVED_LEVELS: readonly unknown[] = ["saltwick", "belfry", "fort"] satisfies LevelId[];

/** Everything the player has achieved. Lives longer than any one level. */
export class Progress {
  readonly health = new Health(DIFFICULTY.relaxed.maxHealth);
  readonly flags = new Set<string>();
  balls = 0;
  treats = 0;
  keys = 0;
  place: Place = { level: "saltwick", entry: null, cushion: null };

  has(flag: string): boolean {
    return this.flags.has(flag);
  }

  /** Returns true the first time. */
  set(flag: string): boolean {
    if (this.flags.has(flag)) return false;
    this.flags.add(flag);
    return true;
  }

  get hasWhistle(): boolean {
    return this.has("whistle");
  }

  toSave(): string {
    const { balls, treats, keys, place } = this;
    return JSON.stringify({ version: VERSION, balls, treats, keys, place, flags: [...this.flags] });
  }
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Reads a saved game. Returns null if there is none, or it is damaged or too new. */
export function parseSave(json: string | null): Progress | null {
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as Record<string, unknown> | null;
    if (!raw || raw.version !== VERSION) return null;
    const place = raw.place as Partial<Place> | undefined;
    if (!place?.level || !SAVED_LEVELS.includes(place.level)) return null;
    if (!Array.isArray(raw.flags) || !raw.flags.every((f): f is string => typeof f === "string")) return null;
    if (!isCount(raw.balls) || !isCount(raw.treats) || !isCount(raw.keys)) return null;
    const p = new Progress();
    p.balls = Math.min(raw.balls, TUNING.ball.carry);
    p.treats = raw.treats;
    p.keys = raw.keys;
    p.place = {
      level: place.level,
      entry: typeof place.entry === "string" ? place.entry : null,
      cushion: isCount(place.cushion) ? place.cushion : null,
    };
    for (const f of raw.flags) p.flags.add(f);
    return p;
  } catch {
    return null;
  }
}
