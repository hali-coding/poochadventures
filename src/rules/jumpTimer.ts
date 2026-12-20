import { TUNING } from "./tuning";

/** Forgiving jumps: remembers early presses and recently left ledges. */
export class JumpTimer {
  private sincePress = Infinity;
  private sinceGround = Infinity;

  update(dt: number, pressed: boolean, grounded: boolean): void {
    this.sincePress = pressed ? 0 : this.sincePress + dt;
    this.sinceGround = grounded ? 0 : this.sinceGround + dt;
  }

  /** True once per jump; uses up both the press and the ground contact. */
  tryJump(): boolean {
    if (this.sincePress > TUNING.jump.bufferTime || this.sinceGround > TUNING.jump.coyoteTime) return false;
    this.reset();
    return true;
  }

  reset(): void {
    this.sincePress = Infinity;
    this.sinceGround = Infinity;
  }
}
