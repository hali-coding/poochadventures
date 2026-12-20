import { TUNING } from "./tuning";

const SWINGS = TUNING.bop.swings;

/** Three bops in a row. Pressing again before a swing ends leads into the next. */
export class Combo {
  /** Which swing is playing, or null. */
  stage: number | null = null;
  time = 0;
  private queued = false;

  /** Returns true when a new swing starts. */
  update(dt: number, pressed: boolean): boolean {
    if (this.stage === null) {
      if (!pressed) return false;
      this.begin(0);
      return true;
    }
    this.time += dt;
    const { duration } = SWINGS[this.stage]!;
    if (pressed && duration - this.time <= TUNING.bop.bufferTime) this.queued = true;
    if (this.time < duration) return false;
    const next = this.stage + 1;
    if (this.queued && next < SWINGS.length) {
      this.begin(next);
      return true;
    }
    this.cancel();
    return false;
  }

  private begin(stage: number): void {
    this.stage = stage;
    this.time = 0;
    this.queued = false;
  }

  cancel(): void {
    this.stage = null;
    this.queued = false;
  }

  get swing(): (typeof SWINGS)[number] | null {
    return this.stage === null ? null : SWINGS[this.stage]!;
  }

  get progress(): number {
    return this.swing ? Math.min(1, this.time / this.swing.duration) : 0;
  }

  /** True while the bedroll can connect. */
  get hitting(): boolean {
    const s = this.swing;
    return s !== null && this.time >= s.hitFrom && this.time <= s.hitTo;
  }

  /** Forward slide, strongest at the start of the swing. */
  get lunge(): number {
    return this.swing ? this.swing.lunge * (1 - this.progress) : 0;
  }
}
