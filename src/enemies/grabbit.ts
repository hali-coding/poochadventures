import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Eyes, type EyeShape, type Watch } from "../characters/eyes";
import { Figure } from "../characters/figure";
import { cloth, eye, EYE_WHITE, INK, plain, shell } from "../characters/look";
import type { Physics } from "../engine/physics";
import { makeBallMesh, type LooseBall } from "../items/tennisBalls";
import { makeTreat } from "../items/treats";
import type { DifficultyRules } from "../rules/difficulty";
import { approachAngle, clamp, damp, lerp, lerpAngle } from "../rules/math";
import { TUNING } from "../rules/tuning";
import type { Enemy, EnemyBubble, EnemyWorld } from "./enemy";
import { GrabbitBrain, type GrabbitEvent } from "./grabbitBrain";
import { Walker } from "./walker";

const SHELL = shell("#ef7f5b");
const SHELL_DARK = shell("#d4603f");
const BELLY = shell("#fde3c0");
const DENIM = cloth("#5477b0");

/** A round, greedy crab in a bucket hat that is much too small. */
export class Grabbit implements Enemy {
  readonly bulk = 0;
  readonly brain: GrabbitBrain;
  readonly walker: Walker;
  readonly focus = new Vector3();
  yaw = 0;
  private previousYaw = 0;
  private readonly home: Vector3;
  private readonly push = new Vector3();

  private readonly parts: Figure;
  private readonly eyes: Eyes;
  private readonly spot = new Vector3();
  private watch: Watch = null;
  private readonly root: TransformNode;
  private readonly body: TransformNode;
  /** What melts together into one shell. */
  private readonly skin: Mesh[] = [];
  private readonly claws: TransformNode[] = [];
  private readonly legs: TransformNode[] = [];
  private readonly brows: Mesh[] = [];
  private readonly lids: Mesh[] = [];
  private readonly hat: TransformNode;
  private readonly smile: Mesh;
  private readonly frown: Mesh;
  private tooth!: Mesh;
  private readonly tears: Mesh[] = [];
  private readonly cheeks: Mesh[] = [];
  private readonly sack: TransformNode;
  private readonly heldBall: Mesh;
  private readonly stars: TransformNode;
  private time = Math.random() * 10;
  private legPhase = 0;
  private squash = 0;
  private squashSpeed = 0;
  private mood = 0;

  constructor(
    scene: Scene,
    physics: Physics,
    readonly id: string,
    at: Vector3,
    addCaster: (mesh: AbstractMesh) => void,
  ) {
    this.home = at.clone();
    this.brain = new GrabbitBrain({ x: at.x, z: at.z });
    this.walker = new Walker(physics, at, TUNING.grabbit.radius);

    const parts = (this.parts = new Figure(scene, "grabbit", addCaster));
    this.eyes = new Eyes(parts);
    this.root = parts.node(null);
    this.body = this.parts.node(this.root, 0, 0.46, 0);
    this.skin.push(parts.ball(this.body, [0.98, 0.7, 0.8], SHELL), parts.ball(this.body, [0.76, 0.42, 0.62], BELLY, 0, -0.14, 0.12));
    for (const [x, y, z, d] of [[-0.26, 0.24, -0.16, 0.13], [0.3, 0.2, -0.12, 0.1], [0.05, 0.3, -0.2, 0.09]] as const) {
      this.parts.ball(this.body, [d, d * 0.5, d], SHELL_DARK, x, y, z);
    }
    for (const side of [-1, 1]) this.buildSide(side);
    this.smile = this.mouth(false);
    this.frown = this.mouth(true);
    this.hat = this.parts.node(this.body, 0, 0.36, -0.04);
    this.buildHat();

    this.sack = this.parts.node(this.body, 0, 0.16, -0.46);
    this.parts.ball(this.sack, [0.42, 0.4, 0.34], cloth("#cdb38a"));
    const poking = makeTreat(scene, addCaster);
    poking.parent = this.sack;
    poking.position.set(0.04, 0.24, 0);
    poking.rotation.z = 1.2;

    this.heldBall = makeBallMesh(scene);
    this.heldBall.parent = this.body;
    this.heldBall.position.set(0, -0.06, 0.56);
    addCaster(this.heldBall);

    this.stars = parts.stars(this.root, 1.35, 0.4, 0.12);
    parts.melt(this.skin, 0.07, 0.035);
    parts.finish();
    this.draw(0.001, 1);
  }

  private buildSide(side: number): void {
    const { parts } = this;
    const x = side * 0.17;
    this.skin.push(parts.limb(this.body, 0.2, 0.05, 0.5, 0.042, SHELL, x * 1.15, 0, 0.2));
    const look: EyeShape = { size: [0.23, 0.25, 0.2], pupil: [0.115, 0.14, 0.06], rest: [x * -0.08, 0, 0.087], glint: [0.04, 0.045, 0.02], shine: [0.025, 0.04, 0.029] };
    this.eyes.add(this.body, look, x * 1.25, 0.54, 0.22);
    this.lids.push(parts.moving(parts.dome(this.body, [0.25, 0.28, 0.275], SHELL_DARK, x * 1.25, 0.54, 0.22)));
    this.brows.push(parts.moving(parts.rod(this.body, 0.028, 0.22, INK, x * 1.2, 0.7, 0.28)));
    this.cheeks.push(parts.moving(parts.ball(this.body, [0.15, 0.09, 0.05], shell("#f9a19a"), side * 0.31, 0.02, 0.345)));

    this.tears.push(parts.moving(parts.ball(this.body, [0.07, 0.1, 0.06], eye("#8fd0f0"), x * 1.35, 0.42, 0.32)));

    const claw = this.parts.node(this.body, side * 0.46, -0.02, 0.16);
    const arm = parts.rod(claw, 0.055, 0.3, SHELL_DARK, side * 0.06, 0.02, 0.07);
    arm.rotation.set(1, 0, side * -0.5);
    const palm = parts.ball(claw, [0.3, 0.26, 0.32], SHELL, side * 0.12, 0.07, 0.24);
    const top = parts.ball(claw, [0.17, 0.13, 0.26], SHELL, side * 0.17, 0.14, 0.42);
    top.rotation.x = -0.35;
    const thumb = parts.ball(claw, [0.12, 0.1, 0.2], SHELL_DARK, side * 0.05, 0.02, 0.41);
    thumb.rotation.x = 0.3;
    parts.melt([arm, palm, top, thumb], 0.035);
    this.claws.push(claw);

    for (let i = 0; i < 3; i++) {
      const leg = this.parts.node(this.body, side * 0.32, -0.2, 0.14 - i * 0.17);
      const upper = parts.rod(leg, 0.048, 0.27, SHELL_DARK, side * 0.1, -0.02, 0);
      upper.rotation.z = side * 1.15;
      const foot = parts.limb(leg, -0.099, 0.026, 0.08, 0.045, SHELL_DARK, side * 0.22, -0.14, 0);
      foot.rotation.z = side * 0.22;
      parts.melt([upper, foot], 0.03);
      this.legs.push(leg);
    }
  }

  /** A curved line; the frown also gets one greedy tooth. */
  private mouth(frown: boolean): Mesh {
    // Keep only half the ring by sinking the rest into the shell.
    const arc = this.parts.moving(this.parts.ring(this.body, 0.26, 0.035, INK, 0, frown ? 0.0 : 0.09, 0.375));
    arc.rotation.x = frown ? Math.PI / 2 + 0.75 : Math.PI / 2 - 0.75;
    if (frown) {
      this.tooth = this.parts.moving(this.parts.ball(this.body, [0.07, 0.09, 0.04], EYE_WHITE, 0.05, 0.05, 0.41));
      this.tooth.setParent(arc);
    }
    return arc;
  }

  private buildHat(): void {
    this.parts.lathe(
      this.hat,
      [[0.27, -0.05], [0.225, -0.015], [0.18, 0.02], [0.158, 0.045], [0.146, 0.12], [0.132, 0.19], [0.112, 0.216], [0.06, 0.222], [0, 0.222]],
      DENIM,
    );
    this.parts.ring(this.hat, 0.31, 0.03, cloth("#f3efe2"), 0, 0.05, 0);
    const daisy = this.parts.node(this.hat, 0.1, 0.12, 0.13);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      this.parts.ball(daisy, [0.065, 0.065, 0.025], plain("#fffaf0"), Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0);
    }
    this.parts.ball(daisy, [0.055, 0.055, 0.04], plain("#f0c04f"), 0, 0, 0.012);
  }

  get active(): boolean {
    return !this.brain.cheeredUp;
  }
  get threatening(): boolean {
    return this.active && this.brain.state !== "idle";
  }
  get state(): string {
    return this.brain.state;
  }
  get position(): Vector3 {
    return this.walker.position;
  }
  get x(): number {
    return this.walker.position.x;
  }
  get z(): number {
    return this.walker.position.z;
  }

  setRules(rules: DifficultyRules): void {
    this.brain.rules = rules;
  }

  befriend(): void {
    this.brain.befriend();
  }

  update(dt: number, world: EnemyWorld): void {
    const p = this.walker.position;
    const ball = world.balls.nearestLanded(p.x, p.y, p.z);
    this.move(dt, world.hero.feet, world.heroAwake, ball);
    for (const event of this.brain.takeEvents()) this.react(event, world, ball);
    if (this.brain.state === "lunge") this.resolveLunge(world);
    this.watch = this.watching(world.hero.face, ball);
    if (this.watch instanceof Vector3) this.watch = this.spot.copyFrom(this.watch);
  }

  /** What it has its eyes on. Only for looks. */
  private watching(heroFace: Vector3, ball: LooseBall | null): Watch {
    const { state } = this.brain;
    if (state === "hugBall") return this.heldBall.getAbsolutePosition();
    if (state === "seekBall") return ball?.node.position ?? "ahead";
    return state === "flee" || state === "stunned" || state === "dizzy" ? "ahead" : heroFace;
  }

  private react(event: GrabbitEvent, world: EnemyWorld, ball: LooseBall | null): void {
    const { sfx, balls } = world;
    switch (event) {
      case "noticed":
        sfx.notice();
        this.hop();
        world.tip(
          "grabbit",
          `A Grabbit! It wants your treats. Bop it with ${world.keyName("a click or F", "the left button")}, or throw it a ball.`,
        );
        break;
      case "lunge":
        sfx.swing();
        break;
      case "sawBall":
        sfx.notice();
        this.hop();
        break;
      case "hugBall":
        if (ball) balls.remove(ball);
        sfx.love();
        break;
      case "dropBall":
        balls.spawn(this.position.add(new Vector3(0, 0.8, 0)), new Vector3(Math.sin(this.yaw) * 2, 4, Math.cos(this.yaw) * 2));
        break;
      case "dizzy":
        sfx.dizzy();
        break;
      case "sorry":
        sfx.love();
        break;
      case "sad":
        sfx.sad();
        break;
      case "cheered":
        this.hop();
        world.befriended(this, "You cheered up a Grabbit!", TUNING.grabbit.gift);
        break;
    }
  }

  private resolveLunge(world: EnemyWorld): void {
    const { feet } = world.hero;
    const reach = world.reachHero(this, TUNING.grabbit.touchRange);
    if (reach === "blocked") {
      this.brain.blocked();
      this.knock(feet.x, feet.z, 7);
    }
    if (reach !== "hit") return;
    const stolen = world.stealTreats(this, TUNING.grabbit.stealAmount);
    if (stolen > 0) {
      this.brain.snatched(stolen);
      world.tip("snatched", "It took your treats! Catch it with a dash and bop it to get them back.");
    } else {
      this.brain.pinched();
      world.hurtHero(this);
    }
  }

  bopped(world: EnemyWorld, knock: number): void {
    const dropped = this.brain.bopped();
    if (dropped === null) {
      if (this.brain.state === "sad") this.squashSpeed = -3;
      return;
    }
    this.knock(world.hero.feet.x, world.hero.feet.z, knock);
    if (dropped > 0) world.treats.scatter(this.position, dropped);
  }

  startled(): void {
    if (!this.active) return;
    this.brain.startled();
    this.hop();
  }

  bubble(heroDistance: number): EnemyBubble | null {
    const { state, time } = this.brain;
    if (state === "alert" || (state === "seekBall" && time < 0.8) || state === "windup") return { text: "!", height: 1.5, mark: true };
    if (state === "hugBall") return { text: "Mine! So bouncy!", height: 1.45 };
    if (state === "sorry") return { text: "Sorry! I got greedy. Please have some treats.", height: 1.45 };
    if (state === "sad") return { text: "But we are friends!", height: 1.45 };
    if (state === "friendly" && heroDistance < 4) return { text: "Hello, friend!", height: 1.45 };
    return null;
  }

  private move(dt: number, hero: Vector3, heroAwake: boolean, ball: LooseBall | null): void {
    const p = this.walker.position;
    const orders = this.brain.update(dt, {
      self: p,
      hero,
      heroReachable: heroAwake && Math.abs(hero.y - p.y) < 1.5,
      ball: ball ? ball.node.position : null,
    });

    let vx = orders.x * orders.speed + this.push.x;
    let vz = orders.z * orders.speed + this.push.z;
    // Don't stand inside the hero.
    const dx = p.x - hero.x;
    const dz = p.z - hero.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.8 && d > 0.01 && Math.abs(hero.y - p.y) < 1) {
      vx += (dx / d) * 3;
      vz += (dz / d) * 3;
    }
    const speed = Math.hypot(vx, vz);
    this.walker.move(dt, speed ? vx / speed : 0, speed ? vz / speed : 0, speed);
    this.push.scaleInPlace(Math.exp(-7 * dt));

    this.previousYaw = this.yaw;
    if (orders.face) this.yaw = approachAngle(this.yaw, Math.atan2(orders.face.x - p.x, orders.face.z - p.z), 9 * dt);
    else if (orders.speed > 0) {
      // Crabs run sideways when they are in a hurry.
      const heading = Math.atan2(orders.x, orders.z) + (this.brain.state === "flee" ? Math.PI / 2 : 0);
      this.yaw = approachAngle(this.yaw, heading, 9 * dt);
    }
    this.focus.set(p.x, p.y + 0.7, p.z);
  }

  private knock(fromX: number, fromZ: number, force: number): void {
    const dx = this.x - fromX;
    const dz = this.z - fromZ;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    this.push.set((dx / d) * force, 0, (dz / d) * force);
    this.squashSpeed = -force * 0.9;
  }

  private hop(): void {
    this.squashSpeed = 4;
  }

  reset(): void {
    if (this.brain.cheeredUp) return;
    this.brain.reset();
    this.push.setAll(0);
    this.walker.placeAt(this.home);
  }

  draw(dt: number, alpha: number): void {
    this.time += dt;
    const { state } = this.brain;
    const p = this.root.position;
    Vector3.LerpToRef(this.walker.previous, this.walker.position, alpha, p);
    this.root.rotation.y = lerpAngle(this.previousYaw, this.yaw, alpha);

    // Springy body: squashes when bopped and stretches when it hops.
    const h = Math.min(dt, 0.033);
    this.squashSpeed += (-this.squash * 320 - this.squashSpeed * 15) * h;
    this.squash += this.squashSpeed * h;
    const sq = clamp(this.squash, -0.4, 0.35);
    this.root.scaling.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);

    this.eyes.update(dt, { x: p.x, y: p.y + 1, z: p.z }, this.root.rotation.y, this.watch);
    const sad = state === "sad";
    const drooping = sad || state === "sorry";
    const friendly = state === "friendly" || drooping;
    const dizzy = state === "dizzy";
    this.mood = lerp(this.mood, friendly ? 1 : 0, damp(6, dt));
    const pace = this.walker.speed;
    this.legPhase += dt * pace * 7;
    const scurry = Math.min(1, pace / 2);
    const breath = Math.sin(this.time * 2.6);

    this.body.position.y = 0.46 + breath * 0.012 + Math.abs(Math.sin(this.legPhase)) * 0.05 * scurry - (dizzy || drooping ? 0.1 : 0);
    const shiver = state === "windup" ? Math.sin(this.time * 55) * 0.035 : 0;
    this.body.position.x = shiver;
    this.body.rotation.x = state === "windup" ? -0.28 : state === "lunge" ? 0.3 : drooping ? 0.16 : 0;
    this.body.rotation.z = dizzy ? Math.sin(this.time * 6) * 0.14 : Math.sin(this.legPhase) * 0.05 * scurry;

    this.legs.forEach((leg, i) => {
      const side = i < 3 ? -1 : 1;
      const wave = this.legPhase + (i % 3) * 2.1 + (side > 0 ? Math.PI : 0);
      leg.rotation.y = Math.sin(wave) * 0.45 * scurry;
      leg.rotation.z = side * Math.max(0, Math.cos(wave)) * 0.35 * scurry;
    });

    this.claws.forEach((claw, i) => {
      const side = i === 0 ? -1 : 1;
      let lift = 0.05 + breath * 0.05;
      let inward = 0;
      if (state === "windup") lift = 1.25;
      else if (state === "lunge") { lift = 0.15; inward = 0.5; }
      else if (state === "alert") lift = 0.8;
      else if (state === "hugBall") { lift = -0.05 + Math.sin(this.time * 5) * 0.05; inward = 0.95; }
      else if (state === "flee") lift = 0.9 + Math.sin(this.time * 18) * 0.25;
      else if (drooping) inward = 0.8;
      else if (state === "friendly" && side > 0) lift = 1.1 + Math.sin(this.time * 7) * 0.3;
      const k = damp(16, dt);
      claw.rotation.x = lerp(claw.rotation.x, -lift, k);
      claw.rotation.y = lerp(claw.rotation.y, side * -inward, k);
    });

    this.brows.forEach((brow, i) => {
      const side = i === 0 ? -1 : 1;
      const worried = drooping ? 1 : 0;
      brow.rotation.z = Math.PI / 2 + side * (lerp(0.42, -0.3, this.mood) - worried * 0.3);
      brow.position.y = lerp(0.685, 0.765, this.mood);
    });
    const asleep = dizzy ? 0.65 : Math.sin(this.time * 0.9) > 0.985 ? 1 : 0;
    const content = state === "hugBall" ? 0.85 : asleep;
    for (const lid of this.lids) lid.rotation.x = lerp(-1.35, 1.1, content);
    const happy = (friendly && !sad) || state === "hugBall";
    this.smile.setEnabled(happy);
    this.frown.setEnabled(!happy);
    this.tooth.setEnabled(!sad);
    this.tears.forEach((tear, i) => {
      tear.setEnabled(sad);
      tear.position.y = 0.42 - ((this.time * 0.6 + i * 0.5) % 1) * 0.3;
    });
    for (const cheek of this.cheeks) cheek.setEnabled(happy);
    this.hat.rotation.set(-0.12, 0, 0.2 + Math.sin(this.legPhase) * 0.08 * scurry);
    this.hat.position.y = 0.36 + Math.max(0, sq) * 0.5;

    this.sack.setEnabled(this.brain.treats > 0);
    this.heldBall.setEnabled(state === "hugBall");
    this.stars.setEnabled(dizzy);
    this.stars.rotation.y = this.time * 4;
  }
}
