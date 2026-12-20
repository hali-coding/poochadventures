import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox, PhysicsShapeCylinder, type PhysicsShape } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import { LAYER_WORLD } from "../engine/physics";
import type { Vec3 } from "../levels/types";

/** Makes something the hero, balls and camera bump into. */
export function solid(scene: Scene, node: TransformNode, shape: PhysicsShape): PhysicsBody {
  shape.filterMembershipMask = LAYER_WORLD;
  const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene);
  body.shape = shape;
  return body;
}

/** An unseen upright pillar standing on `at`. */
export function solidPillar(scene: Scene, at: Vector3, radius: number, height: number): void {
  const node = new TransformNode("pillar", scene);
  node.position.copyFrom(at);
  solid(scene, node, new PhysicsShapeCylinder(Vector3.Zero(), new Vector3(0, height, 0), radius, scene));
}

/** A box that the game moves by hand, such as a door or a push block. */
export class MovingBox {
  readonly node: TransformNode;
  readonly body: PhysicsBody;

  constructor(scene: Scene, centre: Vector3, size: Vec3, yaw = 0) {
    this.node = new TransformNode("movingBox", scene);
    this.node.position.copyFrom(centre);
    this.node.rotationQuaternion = Quaternion.RotationYawPitchRoll(yaw, 0, 0);
    const shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(...size), scene);
    shape.filterMembershipMask = LAYER_WORLD;
    this.body = new PhysicsBody(this.node, PhysicsMotionType.ANIMATED, false, scene);
    this.body.shape = shape;
    this.body.disablePreStep = false; // Physics follows the node.
    this.body.disableSync = true;
  }

  get position(): Vector3 {
    return this.node.position;
  }

  dispose(): void {
    this.body.dispose();
    this.node.dispose();
  }
}
