import type { FlatPoint } from "../rules/lockOn";
import { TUNING } from "../rules/tuning";
import type { Orders, Senses } from "./grabbitBrain";
import { Mood, distance, go, stay } from "./mood";

export type HuffmothState = "idle" | "alert" | "circle" | "inhale" | "huff" | "puffed" | "return" | "seekBall" | "stunned";
export type HuffmothEvent = "noticed" | "inhale" | "huff" | "sawBall" | "blowBall";

const H = TUNING.huffmoth;

/** Grumpy: it flutters round you and huffs you away. Rolling balls annoy it even more. */
export class HuffmothBrain extends Mood<HuffmothState, HuffmothEvent, Senses> {
  /** Direction of the current huff, fixed when it starts so stepping aside works. */
  readonly aim = { x: 0, z: 1 };
  private spin: 1 | -1 = 1;
  private ballCooldown = 0;
  private distractedFor = 0;
  private nextBlow = 0;

  constructor(private readonly home: FlatPoint, private readonly random: () => number = Math.random) {
    super("idle");
  }

  protected think(dt: number, s: Senses, state: HuffmothState): Orders {
    const d = distance(s.self, s.hero);
    this.ballCooldown = Math.max(0, this.ballCooldown - dt);
    if (s.ball && this.ballCooldown <= 0 && state !== "seekBall" && state !== "huff" && state !== "stunned") {
      this.distractedFor = 0;
      this.nextBlow = 0.5;
      this.emit("sawBall");
      this.enter("seekBall");
      return stay(s.ball);
    }

    switch (state) {
      case "idle": {
        if (s.heroReachable && d < H.sightRange) {
          this.emit("noticed");
          this.enter("alert", H.alertTime);
          return stay(s.hero);
        }
        const a = this.time * 0.6;
        return go(s.self, { x: this.home.x + Math.sin(a) * 1.5, z: this.home.z + Math.cos(a) * 1.5 }, 1.2);
      }
      case "alert":
        if (this.done) this.startCircle();
        return stay(s.hero);

      case "circle": {
        if (!s.heroReachable || d > H.loseRange || distance(s.self, this.home) > H.leash) {
          this.enter("return");
          return stay();
        }
        if (this.done && d < H.huffRange * 0.85) {
          this.emit("inhale");
          this.enter("inhale", this.rules.windupTime * H.inhaleScale);
          return stay(s.hero);
        }
        // Round the hero at a steady distance.
        const away = Math.max(0.01, d);
        const ox = (s.self.x - s.hero.x) / away;
        const oz = (s.self.z - s.hero.z) / away;
        const pull = Math.max(-1, Math.min(1, (H.orbit - d) / 1.5));
        const x = oz * this.spin + ox * pull * 1.4;
        const z = -ox * this.spin + oz * pull * 1.4;
        const len = Math.max(0.01, Math.hypot(x, z));
        return { x: x / len, z: z / len, speed: H.flySpeed, face: s.hero };
      }
      case "inhale":
        if (this.done) {
          const away = Math.max(0.01, d);
          this.aim.x = (s.hero.x - s.self.x) / away;
          this.aim.z = (s.hero.z - s.self.z) / away;
          this.emit("huff");
          this.enter("huff", H.huffTime);
        }
        return stay(s.hero);

      case "huff":
        if (this.done) this.enter("puffed", H.puffedTime);
        return stay({ x: s.self.x + this.aim.x, z: s.self.z + this.aim.z });

      case "puffed":
      case "stunned":
        if (this.done) this.startCircle();
        return stay(s.hero);

      case "return":
        if (distance(s.self, this.home) < 1.6 || this.time > 10) this.enter("idle");
        return go(s.self, this.home, H.flySpeed);

      case "seekBall": {
        this.distractedFor += dt;
        if (!s.ball || this.distractedFor >= this.rules.distractTime) {
          this.ballCooldown = H.ballCooldown;
          this.enter("return");
          return stay();
        }
        this.nextBlow -= dt;
        if (distance(s.self, s.ball) > 1.9) return go(s.self, s.ball, H.seekSpeed, s.ball);
        if (this.nextBlow <= 0) {
          this.nextBlow = 1.1;
          this.emit("blowBall");
        }
        return stay(s.ball);
      }
    }
  }

  private startCircle(): void {
    this.spin = this.random() < 0.5 ? 1 : -1;
    this.enter("circle", H.circleTime + this.random() * 0.8);
  }

  protected relax(s: Senses): Orders {
    return distance(s.self, this.home) > 0.2 ? go(s.self, this.home, 2.4) : stay(s.hero);
  }

  /** Returns false if it was already in a good mood. */
  bopped(): boolean {
    if (this.cheeredUp) return false;
    this.bopsTaken++;
    if (this.bopsTaken >= this.rules.composure - 1) this.calmDown();
    else this.enter("stunned", H.stunTime);
    return true;
  }

  /** The huff bounced back off the bedroll and sent it spinning. */
  blocked(): void {
    this.enter("stunned", H.blockedTime);
  }

  startled(): void {
    if (!this.cheeredUp && this.state !== "seekBall") this.enter("stunned", H.blockedTime);
  }
}
