import type { FlatPoint } from "../rules/lockOn";
import { TUNING } from "../rules/tuning";
import type { Orders, Senses } from "./grabbitBrain";
import { Mood, distance, go, stay } from "./mood";

export type BongwellState =
  | "waiting" | "strut" | "ringUp" | "ring" | "slideUp" | "slide" | "recover" | "sing"
  | "offkey" | "seekBall" | "juggle" | "flustered";
export type BongwellEvent = "challenge" | "ringUp" | "ring" | "slideUp" | "slide" | "sing" | "offkey" | "juggle" | "dropBall" | "phase";

const W = TUNING.bongwell;

type Act = "ring" | "slide" | "sing";

/** What he does in each phase, over and over. Every round ends in a song, which is the chance to whistle. */
const PHASES: readonly (readonly Act[])[] = [
  ["ring", "sing"],
  ["slide", "sing"],
  ["ring", "slide", "ring", "sing"],
];

/**
 * Mayor Bongwell, a terrible show-off. His boasting keeps him in a bubble that
 * nothing gets through, until a whistle spoils his song or a ball tempts him.
 */
export class BongwellBrain extends Mood<BongwellState, BongwellEvent, Senses> {
  phase = 0;
  readonly aim = { x: 0, z: -1 };
  private step = 0;
  private ballCooldown = 0;
  private distractedFor = 0;

  constructor(private readonly home: FlatPoint, private readonly aside: FlatPoint) {
    super("waiting");
  }

  /** The bubble is gone, so bops count. */
  get open(): boolean {
    return this.state === "offkey" || this.state === "juggle";
  }

  get bubble(): boolean {
    return !this.open && !this.cheeredUp && this.state !== "flustered" && this.state !== "waiting";
  }

  protected think(dt: number, s: Senses, state: BongwellState): Orders {
    this.ballCooldown = Math.max(0, this.ballCooldown - dt);
    if (state === "waiting") {
      if (s.heroReachable) {
        this.emit("challenge");
        this.step = 0;
        this.enter("strut", W.strutTime);
      }
      return distance(s.self, this.home) > 0.3 ? go(s.self, this.home, W.walkSpeed) : stay(s.hero);
    }
    if (!s.heroReachable && state !== "slide") {
      if (state === "juggle") this.emit("dropBall");
      this.bopsTaken = 0;
      this.enter("waiting");
      return stay();
    }
    const tempted = state === "strut" || state === "ringUp" || state === "slideUp" || state === "sing" || state === "recover";
    if (s.ball && tempted && this.ballCooldown <= 0) {
      this.distractedFor = 0;
      this.enter("seekBall");
      return stay(s.ball);
    }

    switch (state) {
      case "strut": {
        if (this.done) {
          this.begin(PHASES[this.phase]![this.step]!);
          return stay(s.hero);
        }
        // Struts about the middle of the room, always facing his audience.
        const a = this.time * 1.3 + this.step;
        return go(s.self, { x: this.home.x + Math.sin(a) * 2.5, z: this.home.z + Math.cos(a) * 1.5 }, W.walkSpeed, s.hero);
      }
      case "ringUp":
        if (this.done) {
          this.emit("ring");
          this.enter("ring", W.ringPause);
        }
        return stay(s.hero);
      case "ring":
        if (this.done) this.next();
        return stay(s.hero);
      case "slideUp":
        if (this.done) {
          const d = Math.max(0.01, distance(s.self, s.hero));
          this.aim.x = (s.hero.x - s.self.x) / d;
          this.aim.z = (s.hero.z - s.self.z) / d;
          this.emit("slide");
          this.enter("slide", W.slideTime);
        }
        return stay(s.hero);
      case "slide":
        if (this.done) this.enter("recover", W.recoverTime);
        return { x: this.aim.x, z: this.aim.z, speed: W.slideSpeed, face: null };
      case "recover":
        if (this.done) this.next();
        return stay(s.hero);
      case "sing":
        if (this.done) this.next();
        return stay(s.hero);
      case "offkey":
        if (this.done) this.next();
        return stay();
      case "seekBall":
        this.distractedFor += dt;
        if (!s.ball || this.distractedFor > 4) {
          this.ballCooldown = W.ballCooldown;
          this.enter("strut", W.strutTime);
          return stay();
        }
        if (distance(s.self, s.ball) < 1.5) {
          this.emit("juggle");
          this.enter("juggle", W.juggleTime);
          return stay();
        }
        return go(s.self, s.ball, W.seekSpeed, s.ball);
      case "juggle":
        if (this.done) {
          this.endJuggle();
          this.enter("strut", W.strutTime);
        }
        return stay(s.hero);
      case "flustered":
        if (this.done) this.enter("strut", W.strutTime * 0.6);
        return stay(s.hero);
    }
  }

  private begin(act: Act): void {
    const warning = this.rules.windupTime * W.warningScale;
    if (act === "sing") {
      this.emit("sing");
      this.enter("sing", W.singTime);
    } else if (act === "ring") {
      this.emit("ringUp");
      this.enter("ringUp", warning);
    } else {
      this.emit("slideUp");
      this.enter("slideUp", warning);
    }
  }

  private next(): void {
    this.step = (this.step + 1) % PHASES[this.phase]!.length;
    this.enter("strut", W.strutTime);
  }

  private endJuggle(): void {
    this.emit("dropBall");
    this.ballCooldown = W.ballCooldown;
  }

  /** He bumped into something mid-slide. */
  bumped(): void {
    if (this.state === "slide") this.enter("recover", W.recoverTime);
  }

  /** Returns whether the whistle spoiled a song. */
  whistled(): boolean {
    if (this.state !== "sing") return false;
    this.emit("offkey");
    this.enter("offkey", W.openTime);
    return true;
  }

  bopped(): "bounced" | "felt" | "friend" {
    if (this.cheeredUp) return "friend";
    if (!this.open) return "bounced";
    this.bopsTaken++;
    if (this.bopsTaken < this.rules.composure) return "felt";
    if (this.state === "juggle") this.endJuggle();
    this.bopsTaken = 0;
    this.phase++;
    this.step = 0;
    if (this.phase >= PHASES.length) {
      this.calmDown();
    } else {
      this.emit("phase");
      this.enter("flustered", W.flusteredTime);
    }
    return "felt";
  }

  protected relax(s: Senses): Orders {
    return distance(s.self, this.aside) > 0.3 && this.time < 12 ? go(s.self, this.aside, W.walkSpeed) : stay(s.hero);
  }

  /** After a nap he starts the same phase again. Phases already won stay won. */
  override reset(): void {
    if (this.state === "juggle") this.endJuggle();
    this.step = 0;
    super.reset();
  }
}
