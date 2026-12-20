import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PhysicsCharacterController } from "@babylonjs/core/Physics/v2/characterController";
import type { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import type { Scene } from "@babylonjs/core/scene";
import { LAYER_HERO, LAYER_WORLD } from "../engine/physics";
import { TUNING } from "../rules/tuning";

const STEP_REACH = 0.32;

/**
 * Babylon's character controller, set up for this game.
 *
 * The stock version works out moving-platform speed once per rendered frame,
 * which is wrong when the game runs zero or several fixed steps per frame.
 * We ignore that speed here and carry the hero along in HeroController.
 */
export class HeroBody extends PhysicsCharacterController {
  constructor(feet: Vector3, scene: Scene) {
    const { height, radius, stepHeight, maxSlopeDegrees } = TUNING.body;
    super(feet.add(new Vector3(0, height / 2, 0)), { capsuleHeight: height, capsuleRadius: radius }, scene);
    this.shape.filterMembershipMask = LAYER_HERO;
    this.shape.filterCollideMask = LAYER_WORLD;
    this.maxCharacterSpeedForSolver = 40; // The default of 10 would cap the dash.
    this.maxSlopeCosine = Math.cos((maxSlopeDegrees * Math.PI) / 180);
    this.maxStepHeight = stepHeight;
    this.staticFriction = 0;
    this.dynamicFriction = 0;
  }

  protected override _createSurfaceConstraint(
    ...args: Parameters<PhysicsCharacterController["_createSurfaceConstraint"]>
  ): ReturnType<PhysicsCharacterController["_createSurfaceConstraint"]> {
    const constraint = super._createSurfaceConstraint(...args);
    constraint.velocity.setAll(0);
    return constraint;
  }

  /**
   * The stock step-up looks ahead only as far as one step of movement, which is
   * too short for the round capsule to land on top. Look a fixed distance instead.
   */
  protected override _tryStepUp(
    ...[time, velocity, output, constraints]: Parameters<PhysicsCharacterController["_tryStepUp"]>
  ): number {
    const reach = Math.hypot(velocity.x, velocity.z) * time;
    if (reach < 1e-4) return -1;
    return super._tryStepUp(time, velocity.scale(Math.max(1, STEP_REACH / reach)), output, constraints);
  }

  /** The physics body, so that queries can ignore it. */
  get body(): PhysicsBody {
    return (this as unknown as { _body: PhysicsBody })._body;
  }
}
