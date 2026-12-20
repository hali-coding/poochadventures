import { clamp, lerp } from "./math";
import { TUNING } from "./tuning";

export type StaminaState = "ready" | "dashing" | "tired";

/**
 * The Greyhound Dash: ready -> dashing -> tired -> ready.
 * Every dash ends in a rest, and a longer dash needs a longer rest.
 */
export class Stamina {
  state: StaminaState = "ready";
  private dashTime = 0;
  private tiredLeft = 0;
  private tiredTotal = 0;
  /** The button must be let go between dashes. */
  private needsRelease = false;

  /** `tiredScale` lets an easier difficulty shorten the rest. */
  constructor(public tiredScale = 1) {}

  update(dt: number, dashHeld: boolean, moving: boolean): void {
    if (!dashHeld) this.needsRelease = false;

    switch (this.state) {
      case "ready":
        if (dashHeld && moving && !this.needsRelease) {
          this.state = "dashing";
          this.dashTime = 0;
          this.needsRelease = true;
        }
        break;
      case "dashing":
        this.dashTime += dt;
        if (!dashHeld || !moving || this.dashTime >= TUNING.dash.maxDuration) this.endDash();
        break;
      case "tired":
        this.tiredLeft -= dt;
        if (this.tiredLeft <= 0) this.state = "ready";
        break;
    }
  }

  /** Ends a dash early, for example when a roll starts. Does nothing otherwise. */
  endDash(): void {
    if (this.state !== "dashing") return;
    const used = clamp(this.dashTime / TUNING.dash.maxDuration, 0, 1);
    this.tiredTotal = lerp(TUNING.dash.tiredMin, TUNING.dash.tiredMax, used) * this.tiredScale;
    this.tiredLeft = this.tiredTotal;
    this.state = "tired";
  }

  /** Makes the hero tired without a dash: yawns are catching. */
  tire(): void {
    if (this.state === "tired") return;
    this.dashTime = TUNING.dash.maxDuration * 0.5;
    this.state = "dashing";
    this.endDash();
  }

  /** Falling or napping clears tiredness. */
  reset(): void {
    this.state = "ready";
    this.needsRelease = true;
  }

  /** Energy left, 1 = full. Drains during a dash and refills while tired. */
  get energy(): number {
    if (this.state === "ready") return 1;
    const spent = clamp(this.dashTime / TUNING.dash.maxDuration, 0, 1);
    if (this.state === "dashing") return 1 - spent;
    return lerp(1, 1 - spent, clamp(this.tiredLeft / this.tiredTotal, 0, 1));
  }
}
