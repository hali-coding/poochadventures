import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { EyeShape, Watch } from "../characters/eyes";
import { fur, INK, metal, plain, shell } from "../characters/look";
import type { Physics } from "../engine/physics";
import { makeBallMesh } from "../items/tennisBalls";
import { damp, lerp } from "../rules/math";
import { TUNING } from "../rules/tuning";
import { MovingBox } from "../world/solid";
import { Creature } from "./creature";
import type { EnemyBubble, EnemyWorld } from "./enemy";
import type { CalmEvent } from "./mood";
import { SnoozleBrain, type SnoozleEvent, type SnoozleState } from "./snoozleBrain";

const Z = TUNING.snoozle;
const FUR = fur("#b08d74");
const FUR_DARK = fur("#8d6c56");
const CREAM = fur("#f4e3cc");
const BRASS = metal("#e9b84d");
const BRASS_DARK = metal("#c98f34");
const LOOK: EyeShape = { size: [0.2, 0.22, 0.1], pupil: [0.11, 0.13, 0.05], rest: [0, -0.01, 0.045], glint: [0.036, 0.038, 0.016], shine: [0.02, 0.035, 0.022] };
/** Where the blocker waits while it isn't needed. */
const AWAY = -60;

/** A plump dormouse in a bell for a helmet, fast asleep exactly where you want to go. */
export class Snoozle extends Creature<SnoozleState, SnoozleEvent> {
  private readonly body: TransformNode;
  private readonly head: TransformNode;
  private readonly arms: TransformNode[] = [];
  private readonly sockets: TransformNode[] = [];
  private readonly lids: Mesh[] = [];
  private readonly mouth: Mesh;
  private readonly tail: TransformNode;
  private readonly helmet: TransformNode;
  private readonly heldBall: Mesh;
  private readonly stars: TransformNode;
  private readonly sleepyRings: Mesh[] = [];
  /** Taller than it looks, so nobody can climb over. */
  private readonly blocker: MovingBox;
  private lying = 1;
  private yawnTime = 9;

  constructor(
    scene: Scene,
    physics: Physics,
    id: string,
    at: Vector3,
    yaw: number,
    addCaster: (mesh: AbstractMesh) => void,
    protected override readonly brain: SnoozleBrain,
  ) {
    super(scene, physics, { kind: "snoozle", id, at, yaw, radius: Z.radius, focus: 1.1, bulk: 0.5, eyeLevel: 1.7, headTurn: 0.5 }, brain, addCaster);
    const { parts } = this;
    this.blocker = new MovingBox(scene, at.add(new Vector3(0, 3, 0)), [3, 7, 1.5], yaw);
    this.body = parts.node(this.root, 0, 0.8, 0);
    const skin = [parts.ball(this.body, [1.75, 1.55, 1.5], FUR), parts.ball(this.body, [1.35, 1.2, 0.9], CREAM, 0, -0.08, 0.38)];
    for (const side of [-1, 1]) {
      const arm = parts.node(this.body, side * 0.74, 0.22, 0.2);
      const sleeve = parts.rod(arm, 0.14, 0.6, FUR_DARK, side * 0.04, -0.2, 0.05);
      sleeve.rotation.z = side * 0.25;
      parts.melt([sleeve, parts.ball(arm, [0.25, 0.22, 0.25], CREAM, side * 0.1, -0.46, 0.07)], 0.06);
      this.arms.push(arm);
      skin.push(parts.ball(this.body, [0.46, 0.28, 0.62], CREAM, side * 0.48, -0.68, 0.45));
    }
    this.tail = parts.node(this.body, 0.2, -0.35, -0.65);
    parts.melt(
      [0, 1, 2, 3, 4].map((i) => parts.ball(this.tail, [0.3 + i * 0.06, 0.3 + i * 0.06, 0.32 + i * 0.05], i % 2 ? FUR : FUR_DARK, i * 0.12, i * 0.14, -0.12 - i * 0.16)),
      0.12,
    );

    this.head = parts.node(this.body, 0, 0.72, 0.3);
    const face = [parts.ball(this.head, [1.1, 0.9, 0.92], FUR), parts.ball(this.head, [0.7, 0.5, 0.46], CREAM, 0, -0.12, 0.3)];
    parts.ball(this.head, [0.17, 0.12, 0.12], shell("#e58f8a"), 0, 0, 0.53);
    for (const side of [-1, 1]) {
      face.push(parts.ball(this.head, [0.42, 0.42, 0.14], FUR_DARK, side * 0.5, 0.32, -0.08));
      parts.ball(this.head, [0.28, 0.28, 0.1], fur("#f2b9ad"), side * 0.5, 0.32, -0.02);
      const socket = parts.node(this.head, side * 0.24, 0.12, 0.4);
      this.eyes.add(socket, LOOK, 0, 0, 0, FUR_DARK);
      this.sockets.push(socket);
      this.lids.push(parts.moving(parts.rod(this.head, 0.026, 0.22, INK, side * 0.24, 0.08, 0.455)));
      for (const y of [-0.09, -0.16]) parts.rod(this.head, 0.011, 0.34, plain("#fff6e8"), side * 0.36, y, 0.4).rotation.z = Math.PI / 2 + side * (y + 0.12) * 3;
      parts.ball(this.head, [0.16, 0.1, 0.05], fur("#f3a7a0"), side * 0.38, -0.05, 0.41);
    }
    parts.melt(skin, 0.14, 0.03);
    parts.melt(face, 0.1, 0.03);
    this.mouth = parts.moving(parts.ball(this.head, [0.14, 0.1, 0.08], INK, 0, -0.2, 0.5));
    this.helmet = parts.node(this.head, 0, 0.36, -0.02);
    parts.lathe(this.helmet, [[0, 0.46], [0.09, 0.458], [0.17, 0.44], [0.225, 0.4], [0.265, 0.33], [0.29, 0.23], [0.308, 0.13], [0.335, 0.05], [0.39, -0.02], [0.45, -0.08], [0.485, -0.12], [0.49, -0.15]], BRASS);
    parts.ring(this.helmet, 0.97, 0.07, BRASS_DARK, 0, -0.14, 0);
    parts.ring(this.helmet, 0.18, 0.05, BRASS_DARK, 0, 0.52, 0).rotation.x = Math.PI / 2;

    this.heldBall = makeBallMesh(scene);
    this.heldBall.parent = this.body;
    this.heldBall.position.set(0, -0.3, 0.92);
    addCaster(this.heldBall);
    this.stars = parts.stars(this.body, 1.75, 0.55);
    for (let i = 0; i < 3; i++) {
      const ring = parts.moving(parts.ring(parts.node(null), 1, 0.08, plain("#cdb9f0")));
      ring.rotation.x = Math.PI / 2;
      ring.setEnabled(false);
      this.sleepyRings.push(ring);
    }
    parts.finish();
    this.placeBlocker();
  }

  private placeBlocker(): void {
    const wanted = this.brain.plugging ? this.home.y + 3 : AWAY;
    if (this.blocker.position.y === wanted) return;
    this.blocker.position.y = wanted;
    this.blocker.node.computeWorldMatrix(true);
  }

  override get active(): boolean {
    return this.brain.awake;
  }
  override get threatening(): boolean {
    return this.brain.awake;
  }
  protected override get keepsOff(): boolean {
    return !this.brain.plugging;
  }

  override befriend(): void {
    super.befriend();
    this.placeBlocker();
  }

  override reset(): void {
    if (this.brain.cheeredUp) return;
    this.brain.reset();
    this.push.setAll(0);
    this.walker.placeAt(this.home);
  }

  protected override act(dt: number, world: EnemyWorld): void {
    this.yawnTime += dt;
    if (this.brain.state === "asleep") {
      this.walker.placeAt(this.home);
      this.yaw = this.options.yaw;
    }
    this.placeBlocker();
    const { hero } = world;
    if (this.brain.state !== "yawn") return;
    if (!this.inCone(hero.feet, this.brain.aim, Z.yawnRange, Z.yawnArc)) return;
    const reach = world.reachHero(this, Z.yawnRange);
    if (reach === "blocked") this.brain.blocked();
    if ((reach === "hit" || reach === "safe") && hero.stamina.state !== "tired") {
      hero.tire();
      world.tip("yawn", "Yawns are catching! Tumble feels sleepy. Step aside, roll or block when a Snoozle breathes in.");
    }
  }

  protected react(event: SnoozleEvent | CalmEvent, world: EnemyWorld): void {
    const { sfx } = world;
    switch (event) {
      case "stir":
        sfx.snore();
        break;
      case "cuddle":
        if (this.ball) world.balls.remove(this.ball);
        sfx.love();
        break;
      case "dropBall":
        world.balls.spawn(this.position.add(new Vector3(Math.sin(this.yaw) * 0.9, 1, Math.cos(this.yaw) * 0.9)), new Vector3(Math.sin(this.yaw) * 2, 3, Math.cos(this.yaw) * 2));
        break;
      case "woke":
        sfx.notice();
        this.wobble.kick(6);
        world.tip("woke", "The whistle woke it! Now it will notice your bops.");
        break;
      case "inhale":
        sfx.inhale();
        break;
      case "yawn":
        sfx.yawn();
        this.yawnTime = 0;
        break;
      case "dozed":
        sfx.snore();
        break;
      case "dizzy":
        sfx.dizzy();
        break;
      case "sorry":
        sfx.love();
        break;
      case "cheered":
        this.wobble.kick(4);
        world.befriended(this, "You cheered up a Snoozle! It will move aside for you.", Z.gift);
        break;
    }
  }

  bopped(world: EnemyWorld, knock: number): void {
    const result = this.brain.bopped();
    this.wobble.kick(result === "felt" ? -4 : 3);
    if (result === "felt") this.knock(world.hero.feet, knock * 0.5);
    if (result !== "ignored") return;
    world.sfx.boing();
    world.toast(
      world.hasWhistle
        ? `Fast asleep! Bops don't wake it. Try the Echo Whistle (${world.keyName("T", "top button")}).`
        : "Fast asleep! Bops don't wake it. Maybe a tennis ball would tempt it, or something very loud.",
    );
  }

  startled(): void {
    if (this.brain.cheeredUp) this.wobble.kick(4);
    else this.brain.startled();
  }

  bubble(heroDistance: number): EnemyBubble | null {
    const { state } = this.brain;
    if (state === "asleep") return heroDistance < 12 ? { text: "z z z", height: 2.5, mark: true } : null;
    if (state === "startled" || state === "inhale") return { text: "!", height: 2.7, mark: true };
    if (state === "shuffle") return { text: "Zzz… ball… zzz…", height: 2.5 };
    if (state === "cuddle") return { text: "Mmm… mine… zzz…", height: 2.2 };
    if (state === "grumble") return { text: "Five more minutes!", height: 2.6 };
    if (state === "sorry") return { text: "Oh! Was I in the way? Sorry!", height: 2.6 };
    if (state === "friendly" && heroDistance < 5) return { text: "After you!", height: 2.6 };
    return null;
  }

  protected watching(heroFace: Vector3): Watch {
    const { state } = this.brain;
    return state === "grumble" || state === "sorry" || state === "friendly" ? heroFace : "ahead";
  }

  protected pose(dt: number): void {
    const { state } = this.brain;
    const down = state === "asleep" || state === "cuddle" || state === "dizzy";
    const dozy = down || state === "shuffle" || state === "return";
    this.lying = lerp(this.lying, down ? 1 : 0, damp(7, dt));
    const breath = Math.sin(this.time * (dozy ? 1.7 : 3));
    const walk = this.walker.speed > 0.2 ? Math.sin(this.time * 8) : 0;
    this.body.position.y = lerp(0.82, 0.66, this.lying) + breath * 0.02 + Math.abs(walk) * 0.05;
    this.body.scaling.set(1 + this.lying * 0.1 + breath * 0.02, 1 - this.lying * 0.1 + breath * 0.03, 1 + this.lying * 0.06);
    this.body.rotation.z = walk * 0.07 + (state === "dizzy" ? Math.sin(this.time * 5) * 0.12 : 0);
    const inhale = state === "inhale" ? 1 : 0;
    const yawn = state === "yawn" ? 1 : 0;
    this.body.rotation.x = lerp(this.body.rotation.x, inhale * -0.22 + yawn * 0.18, damp(9, dt));
    this.head.rotation.x = lerp(this.head.rotation.x, this.lying * 0.3 - inhale * 0.45, damp(8, dt));
    this.head.rotation.y = this.eyes.head;
    this.head.position.y = lerp(0.74, 0.5, this.lying);
    this.helmet.rotation.z = Math.sin(this.time * 1.7) * 0.04 + walk * 0.1;
    const wide = inhale ? 2.4 : yawn ? 3.2 : down ? 1 + Math.max(0, breath) * 0.7 : 0.8;
    const size = lerp(this.mouth.scaling.y, 0.1 * wide, damp(12, dt));
    this.mouth.scaling.set(0.1 + size * 0.7, size, 0.08);
    for (const eye of this.sockets) {
      eye.setEnabled(!dozy);
      eye.scaling.y = yawn ? 0.3 : state === "grumble" ? 0.75 : 1;
    }
    this.lids.forEach((lid, i) => {
      const side = i === 0 ? -1 : 1;
      lid.rotation.z = Math.PI / 2 + side * (dozy ? -0.12 : this.brain.cheeredUp ? -0.2 : 0.35);
      lid.position.y = dozy ? 0.08 : 0.28;
    });
    this.arms.forEach((arm, i) => {
      const waving = state === "friendly" && i === 1;
      arm.rotation.z = lerp(arm.rotation.z, waving ? 2.4 + Math.sin(this.time * 7) * 0.3 : 0, damp(8, dt));
      arm.rotation.x = lerp(arm.rotation.x, state === "cuddle" ? -1.1 : inhale ? -2.2 : walk * (i ? 0.3 : -0.3), damp(8, dt));
    });
    this.tail.rotation.y = Math.sin(this.time * 1.4) * 0.25;
    this.heldBall.setEnabled(state === "cuddle");
    this.stars.setEnabled(state === "dizzy");
    this.stars.rotation.y = this.time * 4;

    const { aim } = this.brain;
    this.sleepyRings.forEach((ring, i) => {
      const t = (this.yawnTime - i * 0.18) / 0.8;
      ring.setEnabled(t > 0 && t < 1);
      if (t <= 0 || t >= 1) return;
      const far = 0.9 + t * (Z.yawnRange - 1);
      ring.position.set(this.root.position.x + aim.x * far, this.root.position.y + 1.1, this.root.position.z + aim.z * far);
      ring.rotation.y = Math.atan2(aim.x, aim.z);
      ring.scaling.setAll(0.6 + t * 2.2);
      ring.visibility = 0.7 * (1 - t);
    });
  }
}
