/** Health as whole pips, with a short safe time after each knock. */
export class Health {
  current: number;
  private safeFor = 0;

  constructor(public max: number) {
    this.current = max;
  }

  update(dt: number): void {
    this.safeFor = Math.max(0, this.safeFor - dt);
  }

  get safe(): boolean {
    return this.safeFor > 0;
  }

  get empty(): boolean {
    return this.current <= 0;
  }

  /** Returns false if the hero was still safe from the last knock. */
  hurt(amount: number, safeTime: number): boolean {
    if (this.safe || this.empty) return false;
    this.current = Math.max(0, this.current - amount);
    this.safeFor = safeTime;
    return true;
  }

  /** Returns whether it made a difference. */
  heal(amount: number): boolean {
    const before = this.current;
    this.current = Math.min(this.max, this.current + amount);
    return this.current > before;
  }

  refill(): void {
    this.current = this.max;
    this.safeFor = 0;
  }

  /** Changing difficulty keeps the same share of health, and never causes a nap. */
  setMax(max: number): void {
    if (max === this.max) return;
    const share = this.current / this.max;
    this.max = max;
    this.current = Math.max(1, Math.round(share * max));
  }
}
