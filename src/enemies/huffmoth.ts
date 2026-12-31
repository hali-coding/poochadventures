import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { EyeShape, Watch } from "../characters/eyes";
import { dust, fur, GLINT, INK } from "../characters/look";
import type { Physics } from "../engine/physics";
import { clamp, damp, lerp } from "../rules/math";
import { TUNING } from "../rules/tuning";
import { Creature } from "./creature";
import type { EnemyBubble, EnemyWorld } from "./enemy";
import { HuffmothBrain, type HuffmothEvent, type HuffmothState } from "./huffmothBrain";
import type { CalmEvent } from "./mood";

const H = TUNING.huffmoth;
const FLUFF = fur("#efe2cf");
const WING = dust("#b79ad6");
const WING_DARK = dust("#8f6fb5");
const CHEEK = fur("#f3a7a0");
const FEELER = fur("#7a5a3c");

/** A round, fluffy, very grumpy moth. Once friendly, its breath lifts you up to high places. */
export class Huffmoth extends Creature<HuffmothState, HuffmothEvent> {
  private readonly body: TransformNode;
  private readonly wings: TransformNode[] = [];
  private readonly cheeks: Mesh[] = [];
  private readonly brows: Mesh[] = [];
  private readonly lids: Mesh[] = [];
  private readonly mouth: Mesh;
  private readonly smile: Mesh;
  private readonly stars: TransformNode;
  private readonly gusts: Mesh[] = [];
  private readonly updraft: Mesh[] = [];
  private readonly liftTop: number;
  private flap = 0;
  private gustTime = 9;
  private readonly gustAim = { x: 0, z: 1 };

  constructor(
    scene: Scene,
    physics: Physics,
    id: string,
    at: Vector3,
    /** Where it blows upwards once it is a friend. */
    private readonly lift: Vector3,
    addCaster: (mesh: AbstractMesh) => void,
    protected override readonly brain: HuffmothBrain,
  ) {
    super(scene, physics, { kind: "huffmoth", id, at, yaw: Math.PI, radius: H.radius, focus: H.hover, bulk: 0, eyeLevel: H.hover + 0.14, headTurn: 0 }, brain, addCaster);
    this.liftTop = lift.y + H.liftHeight;
    const { parts } = this;
    this.body = parts.node(this.root, 0, H.hover, 0);
    const fluff = [parts.ball(this.body, [0.86, 0.82, 0.8], FLUFF), parts.ball(this.body, [0.62, 0.5, 0.9], fur("#d9c6ac"), 0, -0.2, -0.28)];
    fluff[1]!.rotation.x = 0.5;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      fluff.push(parts.ball(this.body, [0.27, 0.24, 0.27], fur("#fbf3e6"), Math.sin(a) * 0.35, -0.28 + (i % 2) * 0.05, Math.cos(a) * 0.32));
    }
    parts.melt(fluff, 0.09);
    for (const side of [-1, 1]) this.buildSide(side);
    this.mouth = parts.moving(parts.ball(this.body, [0.15, 0.15, 0.08], INK, 0, -0.07, 0.42));
    this.smile = parts.moving(parts.ring(this.body, 0.2, 0.034, INK, 0, 0, 0.385));
    this.smile.rotation.x = Math.PI / 2 - 0.7;
    this.stars = parts.stars(this.body, 0.8, 0.4);
    for (let i = 0; i < 4; i++) {
      const gust = parts.moving(parts.ring(parts.node(null), 1, 0.07, GLINT, 0, 0, 0));
      gust.visibility = 0.5;
      gust.setEnabled(false);
      this.gusts.push(gust);
      const up = parts.moving(parts.ring(parts.node(null), H.liftRadius * 1.7, 0.07, GLINT, lift.x, lift.y, lift.z));
      up.visibility = 0.5;
      up.setEnabled(false);
      this.updraft.push(up);
    }
    parts.finish();
  }

  private buildSide(side: number): void {
    const { parts } = this;
    const wing = parts.node(this.body, side * 0.3, 0.12, -0.16);
    const upper = parts.ball(wing, [0.95, 0.07, 0.66], WING, side * 0.5, 0.06, 0);
    upper.rotation.y = side * -0.3;
    const lower = parts.ball(wing, [0.62, 0.075, 0.46], WING_DARK, side * 0.36, -0.01, -0.36);
    lower.rotation.y = side * 0.3;
    parts.ball(wing, [0.26, 0.09, 0.26], dust("#f7e9a8"), side * 0.62, 0.07, 0.02);
    parts.melt([upper, lower], 0.05);
    this.wings.push(wing);

    const look: EyeShape = { size: [0.22, 0.25, 0.13], pupil: [0.12, 0.15, 0.06], rest: [side * -0.015, -0.01, 0.055], glint: [0.042, 0.045, 0.02], shine: [0.025, 0.04, 0.029] };
    this.eyes.add(this.body, look, side * 0.17, 0.14, 0.33, FLUFF);
    const lid = parts.moving(parts.ball(this.body, [0.24, 0.14, 0.15], FLUFF, side * 0.17, 0.25, 0.335));
    this.lids.push(lid);
    this.brows.push(parts.moving(parts.rod(this.body, 0.03, 0.24, FEELER, side * 0.17, 0.32, 0.4)));
    this.cheeks.push(parts.moving(parts.ball(this.body, [0.3, 0.28, 0.24], CHEEK, side * 0.27, -0.07, 0.29)));

    const feeler = parts.node(this.body, side * 0.14, 0.36, 0.1);
    feeler.rotation.set(0.35, 0, side * -0.5);
    parts.rod(feeler, 0.022, 0.4, FEELER, 0, 0.18, 0);
    for (let i = 0; i < 4; i++) parts.ball(feeler, [0.2 - i * 0.03, 0.04, 0.07], fur("#c9a97f"), 0, 0.14 + i * 0.075, 0);
  }

  override get threatening(): boolean {
    return this.active && this.brain.state !== "idle";
  }

  protected react(event: HuffmothEvent | CalmEvent, world: EnemyWorld): void {
    const { sfx } = world;
    switch (event) {
      case "noticed":
        sfx.notice();
        this.wobble.kick(4);
        world.tip(
          "huffmoth",
          `A Huffmoth! It huffs you away. Hold ${world.keyName("right click or V", "the right bumper")} to bounce a huff back, or bop it while it's out of breath.`,
        );
        break;
      case "inhale":
        sfx.inhale();
        break;
      case "huff":
        sfx.huff();
        this.gustTime = 0;
        Object.assign(this.gustAim, this.brain.aim);
        break;
      case "sawBall":
        sfx.notice();
        this.wobble.kick(4);
        break;
      case "blowBall": {
        if (!this.ball) break;
        const at = this.ball.node.position;
        const d = Math.max(0.01, Math.hypot(at.x - this.x, at.z - this.z));
        Object.assign(this.gustAim, { x: (at.x - this.x) / d, z: (at.z - this.z) / d });
        this.ball.body.setLinearVelocity(new Vector3(this.gustAim.x * 7, 3, this.gustAim.z * 7));
        this.gustTime = 0;
        sfx.huff();
        break;
      }
      case "dizzy":
        sfx.dizzy();
        break;
      case "sorry":
        sfx.love();
        break;
      case "cheered":
        this.wobble.kick(4);
        world.befriended(this, "You cheered up a Huffmoth! Step into its breeze for a lift.", H.gift);
        break;
    }
  }

  protected override act(_dt: number, world: EnemyWorld): void {
    const { hero } = world;
    const { feet } = hero;
    if (this.brain.state === "friendly") {
      const below = this.liftTop - feet.y;
      const inside = Math.hypot(feet.x - this.lift.x, feet.z - this.lift.z) < H.liftRadius;
      if (inside && world.heroAwake && below > -0.5 && feet.y > this.lift.y - 1) {
        if (hero.grounded) world.sfx.huff();
        hero.lift = clamp(below * 3, -2, H.liftSpeed);
      }
      return;
    }
    if (this.brain.state !== "huff" || !world.heroAwake || hero.rolling) return;
    if (!this.inCone(feet, this.brain.aim, H.huffRange, H.huffArc) || Math.abs(feet.y - this.position.y) > 2) return;
    if (hero.blocking && hero.isFacing(this.x, this.z, TUNING.block.arc)) {
      this.brain.blocked();
      this.knock(feet, 8);
      world.sfx.block();
      world.puff(this.focus, 6);
      return;
    }
    const d = Math.max(0.3, Math.hypot(feet.x - this.x, feet.z - this.z));
    const power = H.huffPower * (1 - d / (H.huffRange * 1.5));
    hero.wind.x += ((feet.x - this.x) / d) * power;
    hero.wind.z += ((feet.z - this.z) / d) * power;
  }

  bopped(world: EnemyWorld, knock: number): void {
    if (this.brain.bopped()) this.knock(world.hero.feet, knock);
    else this.wobble.kick(4);
  }

  startled(): void {
    if (!this.active) return;
    this.brain.startled();
    this.wobble.kick(4);
  }

  bubble(heroDistance: number): EnemyBubble | null {
    const { state, time } = this.brain;
    if (state === "alert" || state === "inhale" || (state === "seekBall" && time < 0.8)) return { text: "!", height: 2.4, mark: true };
    if (state === "seekBall") return { text: "Stop rolling! Hff!", height: 2.35 };
    if (state === "puffed") return { text: "Hah… hah…", height: 2.1 };
    if (state === "sorry") return { text: "Sorry. I was in a huff. Can I give you a lift?", height: 2.35 };
    if (state === "friendly" && heroDistance < 5) return { text: "Hop into the breeze!", height: 2.35 };
    return null;
  }

  protected watching(heroFace: Vector3): Watch {
    const { state } = this.brain;
    if (state === "seekBall") return this.ball?.node.position ?? "ahead";
    return state === "inhale" || state === "huff" || state === "stunned" || state === "dizzy" ? "ahead" : heroFace;
  }

  protected pose(dt: number): void {
    const { state } = this.brain;
    const calm = !this.active;
    const tired = state === "puffed" || state === "dizzy" || state === "stunned";
    this.flap += dt * (tired ? 9 : state === "seekBall" ? 30 : 19);
    const beat = Math.sin(this.flap);
    const low = state === "puffed" || state === "dizzy" ? -0.45 : 0;
    const bob = Math.sin(this.time * 3) * 0.1 - beat * 0.03;
    this.body.position.y = lerp(this.body.position.y, H.hover + low, damp(5, dt)) + bob * damp(60, dt) * 0.12;
    this.wings.forEach((wing, i) => {
      wing.rotation.z = (i === 0 ? -1 : 1) * (0.25 + beat * (tired ? 0.35 : 0.75));
    });
    const puff = state === "inhale" ? 1 + Math.min(1, this.brain.time / 0.5) * 0.85 : state === "huff" ? 1.1 : calm ? 0.8 : 1;
    for (const cheek of this.cheeks) {
      const size = lerp(cheek.scaling.x, 0.3 * puff, damp(14, dt));
      cheek.scaling.set(size, size * 0.94, size * 0.8);
    }
    this.body.rotation.x = lerp(this.body.rotation.x, state === "inhale" ? -0.3 : state === "huff" ? 0.3 : 0, damp(12, dt));
    this.body.rotation.z = state === "dizzy" ? Math.sin(this.time * 6) * 0.2 : 0;
    const spin = state === "stunned" ? dt * 14 : 0;
    this.body.rotation.y = spin ? this.body.rotation.y + spin : lerp(this.body.rotation.y % (Math.PI * 2), 0, damp(8, dt));

    const happy = state === "friendly" || state === "sorry";
    const open = state === "huff" ? 1.7 : state === "inhale" ? 0.6 : state === "puffed" ? 1.2 : 0.8;
    this.mouth.setEnabled(!happy);
    this.smile.setEnabled(happy);
    this.mouth.scaling.set(0.15 * open, 0.13 * open, 0.08);
    this.brows.forEach((brow, i) => {
      brow.rotation.z = Math.PI / 2 + (i === 0 ? -1 : 1) * (happy ? -0.2 : 0.5);
      brow.position.y = happy ? 0.37 : 0.3;
    });
    for (const lid of this.lids) lid.position.y = happy ? 0.31 : 0.245;
    this.stars.setEnabled(state === "dizzy");
    this.stars.rotation.y = this.time * 4;
    this.drawWind(dt);
  }

  private drawWind(dt: number): void {
    this.gustTime += dt;
    this.gusts.forEach((gust, i) => {
      const t = (this.gustTime - i * 0.12) / 0.6;
      gust.setEnabled(t > 0 && t < 1);
      if (t <= 0 || t >= 1) return;
      const far = 0.6 + t * H.huffRange * 0.85;
      gust.position.set(
        this.root.position.x + this.gustAim.x * far, this.root.position.y + H.hover - t * 0.4, this.root.position.z + this.gustAim.z * far,
      );
      gust.rotation.set(Math.PI / 2, Math.atan2(this.gustAim.x, this.gustAim.z), 0);
      gust.scaling.setAll(0.4 + t * 2);
      gust.visibility = 0.55 * (1 - t);
    });
    const blowing = this.brain.state === "friendly";
    this.updraft.forEach((ring, i) => {
      ring.setEnabled(blowing);
      const t = (this.time * 0.45 + i / this.updraft.length) % 1;
      ring.position.y = this.lift.y + 0.1 + t * (H.liftHeight - 0.4);
      ring.visibility = 0.6 * Math.sin(t * Math.PI);
    });
  }
}
