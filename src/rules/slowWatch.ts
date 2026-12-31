import type { Settings } from "./settings";
import { TUNING } from "./tuning";

const S = TUNING.slowWatch;

/** Notices when the game keeps running slowly. Give it every frame of real play, and nothing from menus. */
export class SlowWatch {
  private settling: number = S.settleTime;
  private time = 0;
  private frames = 0;
  private slowSeconds = 0;

  /** Starts afresh, after a menu or in a new place, where the first moments are often slow. */
  reset(): void {
    this.settling = S.settleTime;
    this.time = this.frames = this.slowSeconds = 0;
  }

  /** `dt` is the length of a frame in seconds. Returns true once the game has been slow for too long. */
  frame(dt: number): boolean {
    if (dt > S.gap) {
      // Not a slow frame but a break, such as a sleeping computer.
      this.time = this.frames = 0;
      return false;
    }
    if (this.settling > 0) {
      this.settling -= dt;
      return false;
    }
    this.time += dt;
    this.frames++;
    if (this.time < 1) return false;
    const slow = this.frames / this.time < S.fps;
    this.time = this.frames = 0;
    // A good second cancels a slow one, so that single stutters never add up.
    this.slowSeconds = Math.max(0, this.slowSeconds + (slow ? 1 : -1));
    return this.slowSeconds >= S.seconds;
  }
}

/** Only the game's own High may be lowered. A choice the player made always stays. */
export function mayLower(settings: Settings): boolean {
  return settings.graphics === "high" && !settings.graphicsChosen;
}
