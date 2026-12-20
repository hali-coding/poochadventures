import { DIFFICULTY, type DifficultyRules } from "../rules/difficulty";
import type { FlatPoint } from "../rules/lockOn";
import { TUNING } from "../rules/tuning";

export type GrabbitState =
  | "idle" | "alert" | "chase" | "windup" | "lunge" | "recover" | "flee" | "return"
  | "seekBall" | "hugBall" | "stunned" | "dizzy" | "sorry" | "friendly" | "sad";

export type GrabbitEvent = "noticed" | "lunge" | "sawBall" | "hugBall" | "dropBall" | "dizzy" | "sorry" | "cheered" | "sad";

export interface Senses {
  self: FlatPoint;
  hero: FlatPoint;
  /** False while the hero naps or stands out of reach. */
  heroReachable: boolean;
  /** Nearest landed tennis ball within hearing, if any. */
  ball: FlatPoint | null;
}

export interface Orders {
  /** Unit direction to move in, or zero. */
  x: number;
  z: number;
  speed: number;
  /** Point to look at, or null to look where it is going. */
  face: FlatPoint | null;
}

const G = TUNING.grabbit;
const distance = (a: FlatPoint, b: FlatPoint): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Grabbit's decisions, with no 3D code so they can be tested alone.
 * Greedy: it snatches treats and runs. Tennis balls are even more tempting.
 */
export class GrabbitBrain {
  state: GrabbitState = "idle";
  /** Seconds spent in the current state. */
  time = 0;
  treats = 0;
  rules: DifficultyRules = DIFFICULTY.relaxed;
  private bopsTaken = 0;
  private stateLength = 0;
  private ballCooldown = 0;
  private distractedFor = 0;
  private lungeX = 0;
  private lungeZ = 0;
  private wanderTo: FlatPoint;
  private wanderPause = 0;
  private readonly events: GrabbitEvent[] = [];

  constructor(private readonly home: FlatPoint, private readonly random: () => number = Math.random) {
    this.wanderTo = home;
  }

  takeEvents(): GrabbitEvent[] {
    return this.events.splice(0);
  }

  /** Out of its bad mood. A sad friend is still a friend. */
  get cheeredUp(): boolean {
    return this.state === "dizzy" || this.state === "sorry" || this.state === "friendly" || this.state === "sad";
  }

  get distracted(): boolean {
    return this.state === "seekBall" || this.state === "hugBall";
  }

  private enter(state: GrabbitState, length = 0): void {
    if (this.state === "hugBall" && state !== "hugBall") this.events.push("dropBall");
    this.state = state;
    this.time = 0;
    this.stateLength = length;
  }

  private get done(): boolean {
    return this.time >= this.stateLength;
  }

  update(dt: number, s: Senses): Orders {
    this.time += dt;
    this.ballCooldown = Math.max(0, this.ballCooldown - dt);
    const heroDistance = distance(s.self, s.hero);

    const canNotice = ["idle", "alert", "chase", "windup", "recover", "flee", "return"].includes(this.state);
    if (s.ball && canNotice && this.ballCooldown <= 0) {
      this.distractedFor = 0;
      this.events.push("sawBall");
      this.enter("seekBall");
    }

    switch (this.state) {
      case "idle":
        if (s.heroReachable && heroDistance < G.sightRange) {
          this.events.push("noticed");
          this.enter("alert", G.alertTime);
          return this.stay(s.hero);
        }
        return this.wander(dt, s.self);

      case "alert":
        if (this.done) this.enter("chase");
        return this.stay(s.hero);

      case "chase":
        if (!s.heroReachable || heroDistance > G.loseRange || distance(s.self, this.home) > G.leash) {
          this.enter("return");
          return this.stay();
        }
        if (heroDistance < G.lungeRange) {
          this.enter("windup", this.rules.windupTime);
          return this.stay(s.hero);
        }
        return this.go(s.self, s.hero, this.rules.chaseSpeed, s.hero);

      case "windup":
        if (this.done) {
          // Commits to a direction, so stepping or rolling aside works.
          const d = Math.max(0.01, heroDistance);
          this.lungeX = (s.hero.x - s.self.x) / d;
          this.lungeZ = (s.hero.z - s.self.z) / d;
          this.events.push("lunge");
          this.enter("lunge", G.lungeTime);
        }
        return this.stay(s.hero);

      case "lunge":
        if (this.done) {
          this.enter("recover", G.recoverTime);
          return this.stay();
        }
        return { x: this.lungeX, z: this.lungeZ, speed: G.lungeSpeed, face: null };

      case "recover":
        if (this.done) this.enter("chase");
        return this.stay(s.hero);

      case "flee": {
        if (this.done) {
          this.enter("return");
          return this.stay();
        }
        // Away from the hero, curving back towards home near the end of its leash.
        const pull = Math.min(1, distance(s.self, this.home) / G.leash) ** 2 * 1.6;
        const d = Math.max(0.01, heroDistance);
        const h = Math.max(0.01, distance(s.self, this.home));
        const x = (s.self.x - s.hero.x) / d + ((this.home.x - s.self.x) / h) * pull;
        const z = (s.self.z - s.hero.z) / d + ((this.home.z - s.self.z) / h) * pull;
        const len = Math.max(0.01, Math.hypot(x, z));
        return { x: x / len, z: z / len, speed: G.fleeSpeed, face: null };
      }

      case "return":
        if (distance(s.self, this.home) < 1 || this.time > 12) this.enter("idle");
        else if (this.time > 1.5 && s.heroReachable && heroDistance < G.sightRange * 0.6) {
          this.events.push("noticed");
          this.enter("alert", G.alertTime);
        }
        return this.go(s.self, this.home, G.returnSpeed);

      case "seekBall":
        this.distractedFor += dt;
        if (!s.ball || this.distractedFor >= this.rules.distractTime) {
          this.endDistraction();
          return this.stay();
        }
        if (distance(s.self, s.ball) < 0.75) {
          this.events.push("hugBall");
          this.enter("hugBall", Math.max(G.minHugTime, this.rules.distractTime - this.distractedFor));
          return this.stay();
        }
        return this.go(s.self, s.ball, G.seekSpeed, s.ball);

      case "hugBall":
        if (this.done) this.endDistraction();
        return this.stay();

      case "stunned":
        if (this.done) this.enter("chase");
        return this.stay(s.hero);

      case "dizzy":
        if (this.done) {
          this.events.push("sorry");
          this.enter("sorry", G.sorryTime);
        }
        return this.stay();

      case "sorry":
        if (this.done) {
          this.events.push("cheered");
          this.enter("friendly");
        }
        return this.stay(s.hero);

      case "sad":
        // Friends forgive.
        if (this.done) this.enter("friendly");
        return this.stay(s.hero);

      case "friendly":
        return heroDistance < 4 ? this.stay(s.hero) : this.wander(dt, s.self);
    }
  }

  private endDistraction(): void {
    this.enter("return");
    this.ballCooldown = G.ballCooldown;
  }

  private stay(face: FlatPoint | null = null): Orders {
    return { x: 0, z: 0, speed: 0, face };
  }

  private go(from: FlatPoint, to: FlatPoint, speed: number, face: FlatPoint | null = null): Orders {
    const d = distance(from, to);
    if (d < 0.05) return this.stay(face);
    return { x: (to.x - from.x) / d, z: (to.z - from.z) / d, speed, face };
  }

  private wander(dt: number, self: FlatPoint): Orders {
    if (this.wanderPause > 0) {
      this.wanderPause -= dt;
      return this.stay();
    }
    if (distance(self, this.wanderTo) < 0.3 || this.time > 6) {
      const angle = this.random() * Math.PI * 2;
      const r = 1 + this.random() * 2;
      this.wanderTo = { x: this.home.x + Math.sin(angle) * r, z: this.home.z + Math.cos(angle) * r };
      this.wanderPause = 0.8 + this.random() * 1.6;
      this.time = 0;
    }
    return this.go(self, this.wanderTo, G.wanderSpeed);
  }

  /** A bop landed. Returns the treats it drops, or null if it was already cheered up. */
  bopped(strength = 1): number | null {
    if (this.state === "friendly" || this.state === "sad") {
      if (this.state === "friendly") this.events.push("sad");
      this.enter("sad", G.sadTime);
    }
    if (this.cheeredUp) return null;
    this.bopsTaken += strength;
    if (this.bopsTaken >= this.rules.composure) {
      this.events.push("dizzy");
      this.enter("dizzy", G.dizzyTime);
    } else {
      this.enter("stunned", G.stunTime);
    }
    const dropped = this.treats;
    this.treats = 0;
    return dropped;
  }

  /** The lunge reached the hero and got some treats. */
  snatched(treats: number): void {
    this.treats += treats;
    this.enter("flee", G.fleeTime);
  }

  /** The lunge reached the hero, who had nothing to take. */
  pinched(): void {
    this.enter("recover", G.recoverTime);
  }

  /** The lunge bounced off the bedroll, leaving a good moment to bop. */
  blocked(): void {
    this.enter("recover", G.blockedTime);
  }

  /** Already a friend, from a saved game. */
  befriend(): void {
    this.enter("friendly");
  }

  /** The whistle makes it jump and forget what it was doing. */
  startled(): void {
    if (this.cheeredUp || this.distracted) return;
    this.enter("stunned", G.stunTime * 2.5);
  }

  /** Back home after the hero naps. Friends stay friends. */
  reset(): void {
    if (this.cheeredUp) return;
    this.enter("idle");
    this.bopsTaken = 0;
    this.ballCooldown = 0;
  }
}
