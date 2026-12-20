import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import { LAYER_WORLD } from "../engine/physics";
import type { MoverDef } from "../levels/types";

/** Deep enough that landing on a sleeping platform counts as a fall, so nobody is stranded on it. */
const SLEEP_DEPTH = 6;

/** A platform that glides back and forth, easing at both ends. */
export class Mover {
  readonly body: PhysicsBody;
  /** How far it moved in the latest fixed step. */
  readonly stepDelta = new Vector3();
  private readonly node: TransformNode;
  private readonly base: Vector3;
  private readonly travel: Vector3;
  private readonly previous = new Vector3();
  private time = 0;
  /** How far below its path it rests while asleep. */
  private sunk: number;
  awake: boolean;

  constructor(private readonly def: MoverDef, private readonly mesh: Mesh, scene: Scene) {
    this.awake = !def.wakes;
    this.sunk = this.awake ? 0 : SLEEP_DEPTH;
    this.base = new Vector3(def.at[0], def.at[1] + def.size[1] / 2, def.at[2]);
    this.travel = new Vector3(...def.travel);
    this.node = new TransformNode("mover", scene);
    this.node.position.copyFrom(this.base);
    this.node.position.y -= this.sunk;
    this.node.rotationQuaternion = Quaternion.Identity();
    this.previous.copyFrom(this.node.position);
    mesh.position.copyFrom(this.node.position);

    const shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(...def.size), scene);
    shape.filterMembershipMask = LAYER_WORLD;
    this.body = new PhysicsBody(this.node, PhysicsMotionType.ANIMATED, false, scene);
    this.body.shape = shape;
    this.body.disablePreStep = false; // Physics follows the node we move.
    this.body.disableSync = true;
  }

  update(dt: number): void {
    if (this.awake) {
      this.sunk = Math.max(0, this.sunk - 2.4 * dt);
      if (this.sunk === 0) this.time += dt;
    }
    const t = (1 - Math.cos((this.time / this.def.period) * 2 * Math.PI)) / 2;
    this.previous.copyFrom(this.node.position);
    this.base.addToRef(this.travel.scale(t), this.node.position);
    this.node.position.y -= this.sunk;
    this.node.computeWorldMatrix(true);
    this.node.position.subtractToRef(this.previous, this.stepDelta);
  }

  draw(alpha: number): void {
    Vector3.LerpToRef(this.previous, this.node.position, alpha, this.mesh.position);
  }

  /** The flag that wakes it, if it starts asleep. */
  get wakes(): string | undefined {
    return this.def.wakes;
  }

  /** Skip the waking-up, for saved games. */
  wakeNow(): void {
    this.awake = true;
    this.sunk = 0;
  }

  get position(): Vector3 {
    return this.node.position;
  }
}
