import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { EyeShape, Watch } from "../characters/eyes";
import { cloth, fur, INK, leather, metal, plain, shell } from "../characters/look";
import type { Physics } from "../engine/physics";
import { matte } from "../engine/shapes";
import { makeBallMesh } from "../items/tennisBalls";
import { MAYOR_LINES } from "../levels/story";
import { damp, lerp } from "../rules/math";
import { TUNING } from "../rules/tuning";
import { BongwellBrain, type BongwellEvent, type BongwellState } from "./bongwellBrain";
import { Creature } from "./creature";
import type { EnemyBubble, EnemyWorld } from "./enemy";
import type { CalmEvent } from "./mood";

const W = TUNING.bongwell;
const HIDE = fur("#a98478");
const HIDE_DARK = fur("#8c685f");
const MUZZLE = fur("#e8cdb8");
const NAVY = cloth("#3c4a7a");
const GOLD = metal("#f0c04f");
const RED = cloth("#c8474f");
const WHISKER = fur("#7a5548");
const TUSK = shell("#fffaf0");
const HATBAND = cloth("#f0c04f");

export interface Room {
  x: readonly [number, number];
  z: readonly [number, number];
}

/** A big, pompous walrus who silenced the bell so that everyone would listen to him instead. */
export class Bongwell extends Creature<BongwellState, BongwellEvent> {
  private readonly body: TransformNode;
  private readonly head: TransformNode;
  private readonly flippers: TransformNode[] = [];
  private readonly brows: Mesh[] = [];
  private readonly mouth: Mesh;
  private readonly moustache: TransformNode;
  private readonly hat: TransformNode;
  private readonly boast: Mesh;
  private readonly heldBall: Mesh;
  private readonly stars: TransformNode;
  /** Rings of noise that roll out along the floor. */
  private readonly rings: { mesh: Mesh; at: Vector3; radius: number; spent: boolean }[] = [];
  private sliding = 0;
  private struck = false;

  constructor(
    scene: Scene,
    physics: Physics,
    id: string,
    at: Vector3,
    yaw: number,
    private readonly room: Room,
    addCaster: (mesh: AbstractMesh) => void,
    protected override readonly brain: BongwellBrain,
  ) {
    super(scene, physics, { kind: "bongwell", id, at, yaw, radius: W.radius, focus: 1.35, bulk: 0.8, eyeLevel: 2.2, headTurn: 0.45 }, brain, addCaster);
    const { parts } = this;
    this.body = parts.node(this.root, 0, 1, 0);
    const skin = [
      parts.ball(this.body, [2, 1.95, 1.8], HIDE),
      parts.ball(this.body, [1.6, 1.55, 1.1], MUZZLE, 0, -0.1, 0.42),
      parts.ball(this.body, [1.3, 0.75, 1.5], HIDE, 0, -0.62, -0.7),
    ];
    for (const side of [-1, 1]) {
      const fin = parts.ball(this.body, [0.5, 0.16, 0.75], HIDE_DARK, side * 0.36, -0.86, -1.45);
      fin.rotation.y = side * 0.5;
      const flipper = parts.node(this.body, side * 0.92, 0.3, 0.15);
      const paddle = parts.ball(flipper, [0.3, 0.95, 0.5], HIDE_DARK, side * 0.1, -0.42, 0.05);
      paddle.rotation.z = side * 0.25;
      // The flippers wave, so they stay separate: melted in, a raised one would leave a dent behind.
      skin.push(fin);
      this.flippers.push(flipper);
    }
    const sash = parts.ring(this.body, 1.98, 0.2, RED, 0, 0.05, 0.02);
    sash.scaling.z = 0.93;
    sash.rotation.set(0.1, 0, 0.72);
    // The mayor's medal.
    parts.tube(this.body, 0.07, 0.42, 0.42, GOLD, -0.4, -0.3, 0.97).rotation.x = Math.PI / 2 - 0.15;
    parts.ball(this.body, [0.2, 0.2, 0.08], metal("#fff1c4"), -0.4, -0.3, 1.01);

    this.head = parts.node(this.body, 0, 1.02, 0.18);
    skin.push(parts.ball(this.head, [1.2, 1.05, 1.05], HIDE));
    this.mouth = parts.moving(parts.ball(this.head, [0.3, 0.1, 0.12], INK, 0, -0.34, 0.5));
    this.moustache = parts.node(this.head, 0, -0.1, 0.46);
    const jowls: Mesh[] = [];
    for (const side of [-1, 1]) {
      jowls.push(parts.ball(this.moustache, [0.5, 0.4, 0.4], MUZZLE, side * 0.2, 0, 0));
      const curl = parts.rod(this.moustache, 0.075, 0.56, WHISKER, side * 0.34, 0.07, 0.17);
      curl.rotation.z = Math.PI / 2 + side * 0.35;
      parts.ball(this.moustache, [0.15, 0.15, 0.15], WHISKER, side * 0.6, 0.2, 0.15);
      parts.limb(this.head, -0.215, 0.035, 0.18, 0.072, TUSK, side * 0.2, -0.48, 0.52);
      const look: EyeShape = { size: [0.21, 0.24, 0.1], pupil: [0.11, 0.13, 0.05], rest: [side * -0.015, -0.01, 0.05], glint: [0.04, 0.04, 0.02], shine: [0.025, 0.04, 0.022] };
      this.eyes.add(this.head, look, side * 0.24, 0.2, 0.45, HIDE);
      this.brows.push(parts.moving(parts.rod(this.head, 0.05, 0.32, WHISKER, side * 0.25, 0.4, 0.46)));
    }
    parts.ball(this.head, [0.26, 0.18, 0.18], leather("#5f4038"), 0, 0.07, 0.62);
    parts.ring(this.head, 0.32, 0.035, GOLD, 0.24, 0.2, 0.52).rotation.x = Math.PI / 2;
    this.hat = parts.node(this.head, 0.06, 0.5, -0.02);
    parts.tube(this.hat, 0.07, 1.15, 1.15, NAVY, 0, 0, 0);
    parts.tube(this.hat, 0.62, 0.74, 0.66, NAVY, 0, 0.32, 0);
    parts.tube(this.hat, 0.14, 0.7, 0.69, HATBAND, 0, 0.11, 0);

    parts.melt([...skin], 0.16, 0.035);
    parts.melt(jowls, 0.12);

    this.boast = parts.moving(parts.ball(this.root, [3.5, 3.7, 3.5], plain("#ffd9f2"), 0, 1.35, 0));
    this.boast.visibility = 0.3;
    this.heldBall = makeBallMesh(scene);
    this.heldBall.parent = this.head;
    addCaster(this.heldBall);
    this.stars = parts.stars(this.head, 1.25, 0.6);
    parts.finish();
    for (let i = 0; i < 3; i++) {
      const mesh = CreateTorus("noiseRing", { diameter: 2, thickness: 0.22, tessellation: 64 }, scene);
      mesh.material = matte(scene, "#ffcf5a", 0.6);
      mesh.setEnabled(false);
      this.rings.push({ mesh, at: new Vector3(), radius: 0, spent: true });
    }
  }

  get phase(): number {
    return this.brain.phase;
  }

  override get threatening(): boolean {
    return this.active && this.brain.state !== "waiting";
  }

  protected override canReach(world: EnemyWorld): boolean {
    const { x, z } = world.hero.feet;
    const { room } = this;
    return world.heroAwake && x > room.x[0] && x < room.x[1] && z > room.z[0] && z < room.z[1];
  }

  override reset(): void {
    super.reset();
    for (const ring of this.rings) ring.mesh.setEnabled(false);
  }

  protected react(event: BongwellEvent | CalmEvent, world: EnemyWorld): void {
    const { sfx } = world;
    switch (event) {
      case "challenge":
        if (world.remember("met:bongwell")) world.say("Mayor Bongwell", MAYOR_LINES.hello, this.focus);
        break;
      case "ringUp":
        sfx.inhale();
        break;
      case "ring": {
        const ring = this.rings.find((r) => !r.mesh.isEnabled()) ?? this.rings[0]!;
        ring.at.copyFrom(this.position);
        ring.radius = 1;
        ring.spent = false;
        ring.mesh.setEnabled(true);
        this.wobble.kick(-6);
        sfx.boom();
        world.tip("noise", "Jump over the ring of noise, or block it!");
        break;
      }
      case "slideUp":
        sfx.notice();
        world.tip("slide", "He's about to slide! Step or roll out of the way.");
        break;
      case "slide":
        this.struck = false;
        sfx.dash();
        break;
      case "sing":
        sfx.sing();
        world.tip("sing", `He's singing! Play the Echo Whistle (${world.keyName("T", "top button")}) to spoil his tune.`);
        break;
      case "offkey":
        sfx.offkey();
        this.wobble.kick(-7);
        world.tip("offkey", "His bubble popped! Bop him now!");
        break;
      case "juggle":
        if (this.ball) world.balls.remove(this.ball);
        sfx.love();
        world.tip("juggle", "He can't resist showing off, and his bubble is gone. Bop him!");
        break;
      case "dropBall":
        world.balls.spawn(this.position.add(new Vector3(Math.sin(this.yaw) * 1.6, 1.5, Math.cos(this.yaw) * 1.6)), new Vector3(Math.sin(this.yaw) * 3, 4, Math.cos(this.yaw) * 3));
        break;
      case "phase":
        sfx.cheer();
        world.treats.scatter(this.position, 3);
        world.toast(this.brain.phase === 1 ? "That knocked some of the puff out of him!" : "Nearly there! One more time!");
        break;
      case "dizzy":
        for (const ring of this.rings) ring.mesh.setEnabled(false);
        sfx.dizzy();
        break;
      case "sorry":
        sfx.love();
        break;
      case "cheered":
        world.befriended(this, "You cheered up Mayor Bongwell!", W.gift);
        world.say("Mayor Bongwell", MAYOR_LINES.sorry, this.focus);
        break;
    }
  }

  protected override act(dt: number, world: EnemyWorld): void {
    const { feet } = world.hero;
    for (const ring of this.rings) {
      if (!ring.mesh.isEnabled()) continue;
      ring.radius += W.ringSpeed * dt;
      if (ring.radius > W.ringReach) ring.mesh.setEnabled(false);
      const gap = Math.abs(Math.hypot(feet.x - ring.at.x, feet.z - ring.at.z) - ring.radius);
      if (ring.spent || gap > 0.3 || feet.y - ring.at.y > 0.35 || !this.active) continue;
      ring.spent = true;
      if (world.meetHero(this) === "hit") world.hurtHero(ring.at);
    }
    if (this.brain.state !== "slide") return;
    if (this.walker.speed === 0 && this.brain.time > 0.1) {
      this.brain.bumped();
      this.wobble.kick(-6);
      world.sfx.boing();
      world.puff(this.focus, 8);
      return;
    }
    if (this.struck) return;
    const reach = world.reachHero(this, W.touchRange);
    if (reach === "miss") return;
    this.struck = true;
    if (reach === "hit") world.hurtHero(this);
    if (reach === "blocked") this.brain.bumped();
  }

  bopped(world: EnemyWorld, knock: number): void {
    const result = this.brain.bopped();
    if (result === "felt") {
      this.wobble.kick(-5);
      this.push.setAll(0);
    } else if (result === "friend") {
      this.wobble.kick(3);
    } else {
      this.wobble.kick(2);
      world.sfx.boing();
      world.hero.stagger(this.x, this.z, Math.min(6, knock));
      if (this.brain.bubble) world.tip("bubble", "His boasting bubble bounces everything off. Wait for his song, or tempt him with a ball.");
    }
  }

  startled(world: EnemyWorld): void {
    if (!this.active) return;
    if (!this.brain.whistled() && this.brain.bubble) {
      world.tip("early", "He covered his ears! Wait until he sings, then whistle.");
      this.wobble.kick(2);
    }
  }

  bubble(heroDistance: number): EnemyBubble | null {
    const { state, time } = this.brain;
    const height = 3.6;
    if (state === "ringUp" || state === "slideUp") return { text: "!", height, mark: true };
    if (state === "sing") return { text: "♪ Me, me, meeee! ♪", height };
    if (state === "offkey") return { text: "Squawk?! My voice!", height };
    if (state === "seekBall") return { text: "Ooh! Watch this!", height };
    if (state === "juggle") return { text: "Ta-daa! Are you watching?", height: 4.2 };
    if (state === "flustered") return { text: "Hmph! I meant to do that.", height };
    if (state === "strut" && time < 1) return { text: this.brain.phase === 0 ? "Behold! Me!" : "Where was I? Ah yes. Me!", height };
    if (state === "sorry") return { text: "Oh dear. I got carried away…", height };
    if (state === "friendly" && heroDistance < 5) return { text: "After you, my friend!", height };
    return null;
  }

  protected watching(heroFace: Vector3): Watch {
    const { state } = this.brain;
    if (state === "juggle") return this.heldBall.getAbsolutePosition();
    if (state === "seekBall") return this.ball?.node.position ?? "ahead";
    return state === "waiting" || state === "strut" || state === "flustered" || state === "sorry" || state === "friendly" ? heroFace : "ahead";
  }

  protected pose(dt: number): void {
    const { state } = this.brain;
    const k = damp(9, dt);
    const singing = state === "sing";
    const slide = state === "slide" ? 1 : state === "slideUp" ? -0.25 : 0;
    this.sliding = lerp(this.sliding, slide, damp(11, dt));
    const walk = this.walker.speed > 0.3 && state !== "slide" ? Math.sin(this.time * 7) : 0;
    this.body.rotation.x = this.sliding * 1.15 + (state === "ringUp" ? -0.2 : 0);
    this.body.rotation.z = walk * 0.1 + (state === "dizzy" ? Math.sin(this.time * 5) * 0.15 : 0) + (singing ? Math.sin(this.time * 4) * 0.08 : 0);
    this.body.position.y = 1 + Math.abs(walk) * 0.08 + Math.sin(this.time * 2) * 0.02 - Math.max(0, this.sliding) * 0.1;
    this.head.rotation.x = lerp(this.head.rotation.x, singing ? -0.35 : state === "juggle" ? -0.6 : state === "sorry" ? 0.35 : -this.sliding * 0.9, k);
    this.head.rotation.y = this.eyes.head;
    const wide = singing ? 3 + Math.sin(this.time * 9) : state === "ring" ? 4 : state === "offkey" ? 2 : 0.8;
    this.mouth.scaling.y = lerp(this.mouth.scaling.y, 0.1 * wide, damp(16, dt));
    this.moustache.rotation.z = Math.sin(this.time * (singing ? 12 : 2)) * 0.05;
    this.hat.rotation.z = -0.12 + walk * 0.08 + (state === "offkey" ? 0.35 : 0);
    this.flippers.forEach((flipper, i) => {
      const side = i === 0 ? -1 : 1;
      const raise =
        singing ? 1.5 + Math.sin(this.time * 4 + i) * 0.3
        : state === "ringUp" ? 2.3
        : state === "juggle" ? 1.1
        : state === "offkey" ? 2.5
        : state === "strut" || state === "waiting" ? 0.5
        : state === "friendly" && side > 0 ? 2 + Math.sin(this.time * 6) * 0.3
        : 0.1;
      flipper.rotation.z = lerp(flipper.rotation.z, side * raise, k);
    });
    const calm = state === "friendly" || state === "sorry";
    this.brows.forEach((brow, i) => {
      brow.rotation.z = Math.PI / 2 + (i === 0 ? -1 : 1) * (calm ? -0.35 : state === "offkey" ? -0.5 : 0.25);
    });

    this.boast.setEnabled(this.brain.bubble);
    const shine = 1 + Math.sin(this.time * 3) * 0.02;
    this.boast.scaling.set(3.5 * shine, 3.7 / shine, 3.5 * shine);
    this.heldBall.setEnabled(state === "juggle");
    this.heldBall.position.set(Math.sin(this.time * 5) * 0.04, 0.42 + Math.abs(Math.sin(this.time * 5)) * 0.5, 0.85);
    this.stars.setEnabled(state === "dizzy" || state === "offkey");
    this.stars.rotation.y = this.time * 4;
    for (const ring of this.rings) {
      if (!ring.mesh.isEnabled()) continue;
      ring.mesh.position.set(ring.at.x, ring.at.y + 0.14, ring.at.z);
      ring.mesh.scaling.set(ring.radius, 1, ring.radius);
      ring.mesh.visibility = ring.spent ? 0.35 : 1;
    }
  }
}
