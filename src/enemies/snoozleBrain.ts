import type { FlatPoint } from "../rules/lockOn";
import { TUNING } from "../rules/tuning";
import type { Orders, Senses } from "./grabbitBrain";
import { Mood, distance, go, stay } from "./mood";

export type SnoozleState =
  | "asleep" | "shuffle" | "cuddle" | "return" | "startled" | "grumble" | "inhale" | "yawn" | "recover" | "stunned";
export type SnoozleEvent = "stir" | "cuddle" | "dropBall" | "woke" | "inhale" | "yawn" | "dozed";

const Z = TUNING.snoozle;

/** Lazy and stubborn: it naps in the way, and only the Echo Whistle really wakes it. */
export class SnoozleBrain extends Mood<SnoozleState, SnoozleEvent, Senses> {
  readonly aim = { x: 0, z: 1 };
  private awakeFor = 0;
  private distractedFor = 0;
  private ballCooldown = 0;

  constructor(private readonly home: FlatPoint, private readonly aside: FlatPoint) {
    super("asleep");
  }

  /** Lying in the way, so nobody gets past. */
  get plugging(): boolean {
    return this.state === "asleep" || this.state === "startled";
  }

  /** Really awake, so bops count. */
  get awake(): boolean {
    return ["grumble", "inhale", "yawn", "recover", "stunned", "startled"].includes(this.state);
  }

  protected think(dt: number, s: Senses, state: SnoozleState): Orders {
    const d = distance(s.self, s.hero);
    this.ballCooldown = Math.max(0, this.ballCooldown - dt);
    if (this.awake) {
      this.awakeFor += dt;
      const bored = this.awakeFor > Z.awakeTime || !s.heroReachable || distance(this.home, s.hero) > Z.loseRange;
      if (bored && (state === "grumble" || state === "recover")) {
        this.enter("return");
        return stay();
      }
    }
    const listens = state === "asleep" || state === "return" || state === "grumble" || state === "recover";
    if (s.ball && listens && this.ballCooldown <= 0) {
      this.distractedFor = 0;
      this.emit("stir");
      this.enter("shuffle");
      return stay(s.ball);
    }

    switch (state) {
      case "asleep":
        return stay();

      case "shuffle":
        this.distractedFor += dt;
        if (!s.ball || this.distractedFor > this.rules.distractTime * 1.5) {
          this.giveUpBall();
          return stay();
        }
        if (distance(s.self, s.ball) < 1.15) {
          this.emit("cuddle");
          this.enter("cuddle", this.rules.distractTime * 1.5);
          return stay();
        }
        return go(s.self, s.ball, Z.shuffleSpeed, s.ball);

      case "cuddle":
        if (this.done) {
          this.emit("dropBall");
          this.giveUpBall();
        }
        return stay();

      case "return": {
        // Never lie down on top of someone in the doorway.
        const heroInWay = s.heroReachable && distance(this.home, s.hero) < Z.roomNeeded;
        const gap = distance(s.self, this.home);
        if (gap < 0.12 && !heroInWay) {
          this.bopsTaken = 0;
          this.emit("dozed");
          this.enter("asleep");
          return stay();
        }
        if (heroInWay && gap < Z.roomNeeded) return stay(s.hero);
        return go(s.self, this.home, Math.min(Z.returnSpeed, gap * 4));
      }

      case "startled":
        if (this.done) this.enter("grumble");
        return stay(s.hero);

      case "grumble":
        if (d < Z.yawnRange * 0.7 && this.time > 0.6) {
          this.emit("inhale");
          this.enter("inhale", this.rules.windupTime * Z.inhaleScale);
          return stay(s.hero);
        }
        if (distance(s.self, this.home) > Z.leash) return go(s.self, this.home, Z.walkSpeed, s.hero);
        return d < 1.6 ? stay(s.hero) : go(s.self, s.hero, Z.walkSpeed, s.hero);

      case "inhale":
        if (this.done) {
          const away = Math.max(0.01, d);
          this.aim.x = (s.hero.x - s.self.x) / away;
          this.aim.z = (s.hero.z - s.self.z) / away;
          this.emit("yawn");
          this.enter("yawn", Z.yawnTime);
        }
        return stay(s.hero);

      case "yawn":
        if (this.done) this.enter("recover", Z.recoverTime);
        return stay({ x: s.self.x + this.aim.x, z: s.self.z + this.aim.z });

      case "recover":
      case "stunned":
        if (this.done) this.enter("grumble");
        return stay(s.hero);
    }
  }

  private giveUpBall(): void {
    this.ballCooldown = Z.ballCooldown;
    this.enter("return");
  }

  protected relax(s: Senses): Orders {
    return distance(s.self, this.aside) > 0.3 && this.time < 12 ? go(s.self, this.aside, Z.walkSpeed * 1.6) : stay(s.hero);
  }

  startled(): void {
    if (this.cheeredUp || this.awake) return;
    if (this.state === "cuddle") this.emit("dropBall");
    this.awakeFor = 0;
    this.emit("woke");
    this.enter("startled", Z.startledTime);
  }

  /** "asleep" means it didn't even notice. */
  bopped(): "ignored" | "felt" | "friend" {
    if (this.cheeredUp) return "friend";
    if (!this.awake) return "ignored";
    this.bopsTaken++;
    if (this.bopsTaken >= this.rules.composure) this.calmDown();
    else this.enter("stunned", Z.stunTime);
    return "felt";
  }

  blocked(): void {
    this.enter("recover", Z.recoverTime * 1.6);
  }

  override reset(): void {
    if (this.state === "cuddle") this.emit("dropBall");
    super.reset();
  }
}
