import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Eyes, type Watch } from "../characters/eyes";
import { Figure } from "../characters/figure";
import type { Physics } from "../engine/physics";
import type { LooseBall } from "../items/tennisBalls";
import type { DifficultyRules } from "../rules/difficulty";
import { approachAngle, lerpAngle, wrapAngle } from "../rules/math";
import type { Enemy, EnemyBubble, EnemyWorld } from "./enemy";
import type { Orders, Senses } from "./grabbitBrain";
import type { CalmEvent, Mood } from "./mood";
import { Walker } from "./walker";
import { Wobble } from "./wobble";

export interface CreatureOptions {
  kind: string;
  id: string;
  at: Vector3;
  yaw: number;
  radius: number;
  /** Height of the point the camera frames. */
  focus: number;
  bulk: number;
  /** Height of the eyes. */
  eyeLevel: number;
  /** How far the head can turn to look at something, in radians. */
  headTurn: number;
}

/** What the newer enemies have in common: senses, walking, turning and wobbling. */
export abstract class Creature<S extends string, E extends string> implements Enemy {
  readonly id: string;
  readonly bulk: number;
  readonly focus = new Vector3();
  readonly walker: Walker;
  yaw: number;
  protected readonly home: Vector3;
  protected readonly root: TransformNode;
  protected readonly parts: Figure;
  protected readonly eyes: Eyes;
  protected readonly wobble = new Wobble();
  protected readonly push = new Vector3();
  protected time = Math.random() * 10;
  /** The ball it currently has its eye on. */
  protected ball: LooseBall | null = null;
  private previousYaw: number;
  private readonly spot = new Vector3();
  private watch: Watch = null;

  constructor(
    protected readonly scene: Scene,
    physics: Physics,
    protected readonly options: CreatureOptions,
    protected readonly brain: Mood<S, E, Senses>,
    addCaster: (mesh: AbstractMesh) => void,
  ) {
    this.id = options.id;
    this.bulk = options.bulk;
    this.home = options.at.clone();
    this.yaw = this.previousYaw = options.yaw;
    this.walker = new Walker(physics, options.at, options.radius);
    this.parts = new Figure(scene, options.kind, addCaster);
    this.eyes = new Eyes(this.parts, options.headTurn);
    this.root = this.parts.node(null);
    this.placeFocus();
  }

  get active(): boolean {
    return !this.brain.cheeredUp;
  }
  get threatening(): boolean {
    return this.active;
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

  reset(): void {
    if (!this.active) return;
    this.brain.reset();
    this.push.setAll(0);
    this.walker.placeAt(this.home);
  }

  protected canReach(world: EnemyWorld): boolean {
    return world.heroAwake && Math.abs(world.hero.feet.y - this.position.y) < 1.8;
  }

  update(dt: number, world: EnemyWorld): void {
    const p = this.position;
    const hero = world.hero.feet;
    this.ball = world.balls.nearestLanded(p.x, p.y, p.z);
    const orders = this.brain.update(dt, {
      self: p,
      hero,
      heroReachable: this.canReach(world),
      ball: this.ball ? this.ball.node.position : null,
    });
    this.move(dt, orders, hero);
    for (const event of this.brain.takeEvents()) this.react(event, world);
    this.act(dt, world);
    this.placeFocus();
    this.watch = this.watching(world.hero.face);
    if (this.watch instanceof Vector3) this.watch = this.spot.copyFrom(this.watch);
  }

  /** What it has its eyes on. Only for looks. */
  protected abstract watching(heroFace: Vector3): Watch;

  protected move(dt: number, orders: Orders, hero: Vector3): void {
    const p = this.position;
    let vx = orders.x * orders.speed + this.push.x;
    let vz = orders.z * orders.speed + this.push.z;
    // Don't stand inside the hero.
    const room = this.options.radius + 0.4;
    const d = Math.hypot(p.x - hero.x, p.z - hero.z);
    if (this.keepsOff && d < room && d > 0.01 && Math.abs(hero.y - p.y) < 1) {
      vx += ((p.x - hero.x) / d) * 3;
      vz += ((p.z - hero.z) / d) * 3;
    }
    const speed = Math.hypot(vx, vz);
    this.walker.move(dt, speed ? vx / speed : 0, speed ? vz / speed : 0, speed);
    this.push.scaleInPlace(Math.exp(-7 * dt));

    this.previousYaw = this.yaw;
    const look = orders.face ? { x: orders.face.x - p.x, z: orders.face.z - p.z } : orders.speed > 0 ? orders : null;
    if (look) this.yaw = approachAngle(this.yaw, Math.atan2(look.x, look.z), 7 * dt);
  }

  protected get keepsOff(): boolean {
    return true;
  }

  protected abstract react(event: E | CalmEvent, world: EnemyWorld): void;

  /** Anything that goes on for a while, such as a huff. */
  protected act(_dt: number, _world: EnemyWorld): void {}

  abstract bopped(world: EnemyWorld, knock: number): void;
  abstract startled(world: EnemyWorld): void;
  abstract bubble(heroDistance: number): EnemyBubble | null;
  protected abstract pose(dt: number): void;

  protected knock(from: { x: number; z: number }, force: number): void {
    const d = Math.max(0.01, Math.hypot(this.x - from.x, this.z - from.z));
    this.push.set(((this.x - from.x) / d) * force, 0, ((this.z - from.z) / d) * force);
    this.wobble.kick(-force * 0.9);
  }

  /** Whether a spot is within `range` and `arc` radians either side of a direction. */
  protected inCone(to: { x: number; z: number }, aim: { x: number; z: number }, range: number, arc: number): boolean {
    const dx = to.x - this.x;
    const dz = to.z - this.z;
    return Math.hypot(dx, dz) < range && Math.abs(wrapAngle(Math.atan2(dx, dz) - Math.atan2(aim.x, aim.z))) < arc;
  }

  private placeFocus(): void {
    const p = this.position;
    this.focus.set(p.x, p.y + this.options.focus, p.z);
  }

  draw(dt: number, alpha: number): void {
    this.time += dt;
    Vector3.LerpToRef(this.walker.previous, this.walker.position, alpha, this.root.position);
    this.root.rotation.y = lerpAngle(this.previousYaw, this.yaw, alpha);
    this.wobble.apply(this.root, dt);
    const { x, y, z } = this.root.position;
    this.eyes.update(dt, { x, y: y + this.options.eyeLevel, z }, this.root.rotation.y, this.watch);
    this.pose(dt);
  }
}
