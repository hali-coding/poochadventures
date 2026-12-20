import { clamp, damp, lerp, smoothstep } from "../rules/math";
import type { StaminaState } from "../rules/stamina";
import { TUNING } from "../rules/tuning";
import { HeroModel } from "./heroModel";

export interface HeroMotion {
  speed: number;
  /** Speed along and across the way the hero faces. */
  forward: number;
  sideways: number;
  vertical: number;
  grounded: boolean;
  stamina: StaminaState;
  /** 0 to 1 through a roll, or null. */
  roll: number | null;
  turnRate: number;
  /** Which bop is playing and how far through it is, 0 to 1. */
  swing: { stage: number; progress: number } | null;
  blocking: boolean;
  hurt: boolean;
  napping: boolean;
  aiming: boolean;
  pushing: boolean;
  whistling: boolean;
}

const REST = {
  lean: 0, tilt: 0, bob: 0, twist: 0, chest: 0, headPitch: 0, headTurn: 0,
  armLX: 0, armRX: 0, armOut: 0.16, elbowL: -0.35, elbowR: -0.35,
  legLX: 0, legRX: 0, legOut: 0, kneeL: 0, kneeR: 0,
  earBack: 0, earDrop: 0.35, hatTilt: 0, hatSlip: 0, lid: 0, tongue: 0, jaw: 0,
  tailUp: -0.55, poncho: 1, chestTurn: 0, armROut: 0,
};
type Pose = typeof REST;
const CHANNELS = Object.keys(REST) as (keyof Pose)[];

/** A value that trails behind its goal and wobbles, for cloth, ears and squash. */
class Spring {
  value = 0;
  private velocity = 0;
  constructor(private readonly stiffness: number, private readonly damping: number) {}
  update(dt: number, goal: number): number {
    // Small steps keep it stable at low frame rates.
    const steps = Math.ceil(dt / 0.008);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity += ((goal - this.value) * this.stiffness - this.velocity * this.damping) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
  kick(amount: number): void {
    this.velocity += amount;
  }
}

/** Poses the hero from code: every pose is blended, so any state can follow any other. */
export class HeroAnimator {
  private readonly pose: Pose = { ...REST };
  private phase = 0;
  private time = 0;
  private blinkIn = 2;
  private planted = 1;
  private lastVertical = 0;
  private throwing = 1;
  private bedroll: "worn" | "swing" | "block" = "worn";
  private putAway = 0;
  private readonly squash = new Spring(260, 17);
  private readonly flap = new Spring(120, 9);
  private readonly sway = new Spring(90, 8);
  private readonly hatLift = new Spring(150, 11);

  constructor(private readonly model: HeroModel) {}

  onJump(): void {
    this.squash.kick(2.6);
  }

  onLand(): void {
    this.squash.kick(-3.4);
    this.hatLift.kick(1.2);
  }

  onThrow(): void {
    this.throwing = 0;
  }

  /** A little jolt, for bops that connect and for being knocked. */
  onJolt(): void {
    this.squash.kick(-2.2);
    this.hatLift.kick(1.4);
  }

  onTired(): void {
    this.hatLift.kick(1.6);
  }

  update(dt: number, m: HeroMotion): void {
    this.time += dt;
    const goal: Pose = { ...REST };
    const dashing = m.stamina === "dashing";
    const tired = m.stamina === "tired";

    this.throwing = Math.min(1, this.throwing + dt / 0.32);
    this.holdBedroll(dt, m);

    if (m.napping) this.poseNap(goal);
    else if (m.hurt) this.poseHurt(goal);
    else if (m.roll !== null) this.poseRoll(goal);
    else if (!m.grounded) this.poseAir(goal, m, dashing);
    else if (m.speed > 0.4) this.poseMove(goal, m, dt, dashing, tired);
    else this.poseIdle(goal, tired);

    const busy = m.napping || m.hurt || m.roll !== null;
    if (tired && !busy) this.addTired(goal);
    if (!busy && m.swing) this.addSwing(goal, m.swing.stage, m.swing.progress);
    else if (!busy && m.blocking) this.addBlock(goal);
    else if (!busy && m.whistling) this.addWhistle(goal);
    else if (!busy && m.pushing) this.addPush(goal);
    else if (!busy && (m.aiming || this.throwing < 1)) this.addThrow(goal);
    goal.tilt += clamp(-m.turnRate * 0.035 * Math.min(1.6, m.speed / TUNING.move.runSpeed), -0.3, 0.3);

    const blend = damp(m.swing || this.throwing < 1 ? 42 : m.roll !== null ? 30 : m.napping ? 7 : 20, dt);
    for (const k of CHANNELS) this.pose[k] = lerp(this.pose[k], goal[k], blend);

    const jolt = m.vertical - this.lastVertical;
    this.lastVertical = m.vertical;
    this.flap.update(dt, clamp(-m.vertical * 0.07 - jolt * 0.03, -0.8, 1));
    this.sway.update(dt, clamp(m.speed / TUNING.move.dashSpeed, 0, 1));
    this.squash.update(dt, 0);
    this.hatLift.update(dt, m.grounded ? 0 : clamp(-m.vertical * 0.008, 0, 0.1));
    this.apply(dt, m);
  }

  private poseIdle(g: Pose, tired: boolean): void {
    const breath = Math.sin(this.time * (tired ? 8 : 2.2));
    g.bob = breath * 0.007;
    g.chest = breath * 0.018;
    g.headTurn = Math.sin(this.time * 0.6) * 0.18;
    g.headPitch = Math.sin(this.time * 0.85) * 0.03;
    // Weight on one leg, at ease.
    g.twist = 0.1;
    g.legLX = -0.05;
    g.legRX = 0.07;
    g.legOut = 0.05;
    g.armOut = 0.2;
    g.tailUp = -0.35;
  }

  private poseMove(g: Pose, m: HeroMotion, dt: number, dashing: boolean, tired: boolean): void {
    const pace = clamp(m.speed / TUNING.move.runSpeed, 0, 2);
    const run = smoothstep(0.45, 0.95, pace);
    const stride = dashing ? 4.4 : lerp(1.7, 2.7, run);
    this.phase += ((m.speed * dt) / stride) * Math.PI * 2;
    const swing = dashing ? 1.15 : lerp(0.45, 0.85, run);
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    // Which way the legs swing when strafing or backing up in lock-on.
    const along = m.speed > 0.1 ? m.forward / m.speed : 1;
    const across = m.speed > 0.1 ? m.sideways / m.speed : 0;

    g.legLX = -s * swing * along - 0.1 * run;
    g.legRX = s * swing * along - 0.1 * run;
    g.legOut = Math.abs(across) * 0.28 * Math.abs(s);
    const bend = dashing ? 1.5 : lerp(0.6, 1.25, run);
    g.kneeL = 0.12 + bend * Math.max(0, c);
    g.kneeR = 0.12 + bend * Math.max(0, -c);
    const arm = dashing ? 1.2 : lerp(0.35, 0.85, run);
    g.armLX = s * arm * along;
    g.armRX = -s * arm * along;
    g.elbowL = g.elbowR = dashing ? -1.5 : lerp(-0.4, -1.2, run);
    g.armOut = lerp(0.18, 0.26, run);
    g.bob = Math.abs(c) * (dashing ? 0.1 : lerp(0.015, 0.05, run));
    g.lean = (dashing ? 0.55 : lerp(0.04, 0.2, run)) * along;
    g.tilt = -across * 0.12;
    g.twist = s * (dashing ? 0.22 : 0.12);
    g.headPitch = -g.lean * 0.75;
    g.earBack = dashing ? 1 : run * 0.4;
    g.earDrop = dashing ? -0.1 : 0.25;
    g.hatTilt = dashing ? -0.2 : 0;
    g.tailUp = dashing ? 0.05 : lerp(-0.35, -0.15, run);
    g.poncho = dashing ? 1.1 : 1 + run * 0.04;
    if (tired) {
      g.kneeL *= 0.7;
      g.kneeR *= 0.7;
    }
  }

  private poseAir(g: Pose, m: HeroMotion, dashing: boolean): void {
    const rising = smoothstep(-3, 4, m.vertical);
    g.legLX = lerp(-0.35, -0.95, rising);
    g.legRX = lerp(0.3, 0.45, rising);
    g.kneeL = lerp(0.45, 1.25, rising);
    g.kneeR = lerp(0.35, 0.8, rising);
    g.armLX = lerp(-0.5, -1.5, rising);
    g.armRX = lerp(-0.4, 0.5, rising);
    g.armOut = lerp(1.15, 0.45, rising);
    g.elbowL = g.elbowR = -0.55;
    g.lean = dashing ? 0.4 : 0.12;
    g.headPitch = lerp(0.18, -0.2, rising);
    g.earBack = 0.4;
    g.tailUp = lerp(0.5, -0.8, rising);
    g.poncho = lerp(1.13, 0.97, rising);
  }

  private poseRoll(g: Pose): void {
    g.lean = 0.5;
    g.chest = 0.6;
    g.headPitch = 0.6;
    g.legLX = g.legRX = -1.9;
    g.kneeL = g.kneeR = 2.1;
    g.armLX = g.armRX = -1.1;
    g.elbowL = g.elbowR = -1.6;
    g.bob = -0.3;
    g.lid = 0.9;
    g.poncho = 0.92;
  }

  private holdBedroll(dt: number, m: HeroMotion): void {
    const wanted = m.blocking ? "block" : m.swing ? "swing" : "worn";
    // Keep hold of it for a moment after a bop before slinging it on again.
    this.putAway = m.swing ? 0.5 : this.putAway - dt;
    if (wanted === "worn" && this.bedroll === "swing" && this.putAway > 0 && m.roll === null) return;
    if (wanted === this.bedroll) return;
    this.bedroll = wanted;
    if (wanted === "block") this.model.blockBedroll();
    else if (wanted === "swing") this.model.swingBedroll();
    else this.model.wearBedroll();
  }

  private addSwing(g: Pose, stage: number, t: number): void {
    const go = smoothstep(0.12, 0.55, t);
    if (stage === 2) {
      // Big overhead finish.
      g.armRX = lerp(-2.9, -0.55, go);
      g.armLX = lerp(-2.6, -0.6, go);
      g.elbowL = g.elbowR = lerp(-0.7, -0.1, go);
      g.lean = lerp(-0.18, 0.5, go);
      g.chest = lerp(-0.1, 0.25, go);
      g.headPitch = -0.15;
      g.armROut = 0;
      g.bob = lerp(0.06, 0, go);
    } else {
      // Sideways swipes, right to left and then back again.
      const from = stage === 0 ? 1 : -1;
      const side = lerp(from, -from, go);
      g.armRX = -1.45;
      g.armROut = side * 0.75;
      g.elbowR = -0.08;
      g.chestTurn = side * 0.75;
      g.armLX = side * 0.6;
      g.elbowL = -0.8;
      g.lean = 0.16;
      g.headTurn = -side * 0.3;
      g.twist = side * 0.15;
    }
    g.earBack = 0.5;
  }

  private addBlock(g: Pose): void {
    g.armLX = g.armRX = -1.05;
    g.elbowL = g.elbowR = -0.45;
    g.armOut = 0.12;
    g.lean = 0.12;
    g.chest = 0.1;
    g.headPitch = 0.02;
    g.lid = 0.3;
    g.kneeL += 0.3;
    g.kneeR += 0.3;
    g.legOut += 0.12;
  }

  private addPush(g: Pose): void {
    g.armLX = g.armRX = -1.5;
    g.elbowL = g.elbowR = -0.15;
    g.armOut = 0.05;
    g.lean = 0.4;
    g.headPitch = -0.2;
  }

  private addWhistle(g: Pose): void {
    g.armLX = g.armRX = -1.15;
    g.elbowL = g.elbowR = -1.75;
    g.armOut = -0.12;
    g.headPitch = -0.15;
    g.chest = -0.12;
    g.lid = 0.85;
    g.earDrop = -0.3;
  }

  private addThrow(g: Pose): void {
    const go = this.throwing < 1 ? smoothstep(0, 0.6, this.throwing) : 0;
    g.armRX = lerp(-2.7, -0.5, go);
    g.elbowR = lerp(-1.2, -0.1, go);
    g.armLX = lerp(-1.2, 0.3, go);
    g.elbowL = -0.15;
    g.chestTurn = lerp(0.35, -0.4, go);
    g.lean += lerp(-0.1, 0.25, go);
  }

  private poseHurt(g: Pose): void {
    g.lean = -0.4;
    g.headPitch = -0.2;
    g.armOut = 1.3;
    g.armLX = g.armRX = -0.5;
    g.legLX = -0.55;
    g.legRX = -0.2;
    g.kneeL = 0.5;
    g.lid = 0.9;
    g.earDrop = -0.6;
    g.jaw = 0.25;
  }

  /** Curled up on one side with the hat over the eyes. */
  private poseNap(g: Pose): void {
    const breath = Math.sin(this.time * 2);
    g.tilt = 1.42;
    g.bob = 0.2 - HeroModel.HIP_HEIGHT;
    g.chest = 0.45 + breath * 0.03;
    g.headPitch = 0.35;
    g.legLX = -1.25;
    g.legRX = -1.05;
    g.kneeL = g.kneeR = 1.5;
    g.armLX = g.armRX = -1.2;
    g.elbowL = g.elbowR = -1.3;
    g.lid = 1;
    g.earDrop = 0.7;
    g.hatTilt = 0.35;
    g.tailUp = -0.2;
  }

  private addTired(g: Pose): void {
    const pant = Math.sin(this.time * 13);
    g.lean += 0.24;
    g.chest += 0.14 + pant * 0.04;
    g.headPitch += 0.06 + pant * 0.035;
    g.armLX = g.armLX * 0.5 - 0.35;
    g.armRX = g.armRX * 0.5 - 0.35;
    g.elbowL = g.elbowR = -0.12;
    g.armOut = 0.1;
    g.earBack = -0.25;
    g.earDrop = 1.15;
    g.hatSlip = 1;
    g.lid = 0.55;
    g.tongue = 1;
    g.jaw = 0.3 + pant * 0.07;
    g.tailUp = -1.15;
  }

  private apply(dt: number, m: HeroMotion): void {
    const p = this.pose;
    const h = this.model;
    const sq = clamp(this.squash.value, -0.28, 0.28);
    h.root.scaling.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);

    h.hips.position.y = HeroModel.HIP_HEIGHT + p.bob;
    h.hips.rotation.set(p.lean + (m.roll !== null ? smoothstep(0, 1, m.roll) * Math.PI * 2 : 0), p.twist, p.tilt);
    h.chest.rotation.set(p.chest, -p.twist * 1.6 + p.chestTurn, 0);
    h.neck.rotation.set(0.16 + p.headPitch * 0.5, p.twist * 0.6 + p.headTurn * 0.4, 0);
    h.head.rotation.set(-0.12 + p.headPitch * 0.6, p.headTurn, -p.tilt * 0.6);

    const [armL, armR] = h.arms;
    armL.upper.rotation.set(p.armLX, 0, -p.armOut);
    armR.upper.rotation.set(p.armRX, p.armROut, p.armOut);
    armL.lower.rotation.x = p.elbowL;
    armR.lower.rotation.x = p.elbowR;
    // Legs cancel most of the body lean so the feet stay under the hero.
    const counter = m.roll !== null ? 0 : -p.lean * 0.85;
    const [legL, legR] = h.legs;
    legL.upper.rotation.set(p.legLX + counter, 0, -p.legOut);
    legR.upper.rotation.set(p.legRX + counter, 0, p.legOut);
    legL.lower.rotation.x = p.kneeL;
    legR.lower.rotation.x = p.kneeR;

    // Bent legs are shorter, so lower the hips until the lowest foot touches down.
    this.planted = lerp(this.planted, m.grounded && m.roll === null && !m.napping ? 1 : 0, damp(16, dt));
    const reach = (hip: number, knee: number): number =>
      0.03 * Math.cos(p.lean) + 0.33 * Math.cos(p.lean + counter + hip) + 0.4 * Math.cos(p.lean + counter + hip + knee);
    const lowest = Math.max(reach(p.legLX, p.kneeL), reach(p.legRX, p.kneeR));
    h.hips.position.y -= (HeroModel.HIP_HEIGHT - lowest) * this.planted;

    const flap = this.flap.value;
    const wind = this.sway.value;
    const flutter = Math.sin(this.time * 24) * 0.1 * wind;
    for (const [i, ear] of h.ears.entries()) {
      const side = i === 0 ? -1 : 1;
      ear.rotation.x = -p.earDrop * 0.75 + flap * 0.7 + flutter;
      ear.rotation.y = side * (-0.55 + p.earBack * 0.5);
      ear.rotation.z = side * -p.earDrop * 0.3;
    }
    h.scarfTail.rotation.x = clamp(0.15 + wind * 1.35 + flap * 0.8 + flutter * 1.6, -0.2, 2);
    h.scarfTail.rotation.y = flutter * 1.5;
    h.poncho.scaling.set(p.poncho, 1 - flap * 0.14, p.poncho);
    h.poncho.rotation.x = -p.lean * 0.25 + wind * 0.1;

    h.hat.position.y = HeroModel.HAT_HEIGHT + Math.max(0, this.hatLift.value);
    h.hat.rotation.set(-0.2 + p.hatTilt + p.hatSlip * 0.24, 0, p.hatSlip * -0.27);

    h.tongue.scaling.setAll(Math.max(0.001, p.tongue));
    h.tongue.setEnabled(p.tongue > 0.05);
    h.jaw.rotation.x = p.jaw;

    const wag = !m.napping && m.grounded && m.speed < 0.4 && m.stamina === "ready" ? Math.sin(this.time * 9) * 0.22 : 0;
    for (const [i, joint] of h.tail.entries()) {
      joint.rotation.x = (i === 0 ? p.tailUp : 0.16 - wind * 0.12) + flap * 0.12;
      joint.rotation.y = wag + Math.sin(this.time * 14 - i * 0.9) * 0.1 * wind;
    }

    this.blinkIn -= dt;
    if (this.blinkIn < -0.12) this.blinkIn = 1.8 + Math.random() * 3;
    const closed = Math.max(Math.min(1, p.lid), this.blinkIn < 0 ? 1 : 0);
    // The lid is a half dome that rolls forward over the eye.
    for (const lid of h.eyelids) lid.rotation.x = lerp(-1.35, 1.15, closed);
  }
}
