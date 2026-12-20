import HavokPhysics from "@babylonjs/havok";
import wasmUrl from "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PhysicsRaycastResult } from "@babylonjs/core/Physics/physicsRaycastResult";
import { ShapeCastResult } from "@babylonjs/core/Physics/shapeCastResult";
import type { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import type { PhysicsEngine } from "@babylonjs/core/Physics/v2/physicsEngine";
import { PhysicsShapeSphere, type PhysicsShape } from "@babylonjs/core/Physics/v2/physicsShape";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import type { Scene } from "@babylonjs/core/scene";

export const LAYER_WORLD = 1;
export const LAYER_HERO = 2;
export const LAYER_BALL = 4;

export interface RayHit {
  point: Vector3;
  normal: Vector3;
  body: PhysicsBody | undefined;
}

let havokModule: ReturnType<typeof HavokPhysics> | null = null;

/** Owns the Havok world. Stepped by the game's fixed loop, never by rendering. */
export class Physics {
  private readonly rayResult = new PhysicsRaycastResult();
  private readonly castInput = new ShapeCastResult();
  private readonly castHit = new ShapeCastResult();
  private readonly probe: PhysicsShapeSphere;

  private constructor(
    private readonly scene: Scene,
    private readonly plugin: HavokPlugin,
    probeRadius: number,
  ) {
    this.probe = new PhysicsShapeSphere(Vector3.Zero(), probeRadius, scene);
    this.probe.filterMembershipMask = LAYER_WORLD;
    this.probe.filterCollideMask = LAYER_WORLD;
  }

  static async create(scene: Scene, probeRadius: number): Promise<Physics> {
    havokModule ??= HavokPhysics({ locateFile: () => wasmUrl }); // Loaded once, shared by every level.
    const havok = await havokModule;
    const plugin = new HavokPlugin(true, havok);
    scene.enablePhysics(new Vector3(0, -24, 0), plugin);
    scene.physicsEnabled = false; // No automatic stepping inside scene.render().
    return new Physics(scene, plugin, probeRadius);
  }

  step(dt: number): void {
    (this.scene.getPhysicsEngine() as PhysicsEngine)._step(dt);
  }

  /** First solid thing between two points, ignoring the hero. */
  raycast(from: Vector3, to: Vector3): RayHit | null {
    this.plugin.raycast(from, to, this.rayResult, { membership: LAYER_WORLD, collideWith: LAYER_WORLD });
    if (!this.rayResult.hasHit) return null;
    return {
      point: this.rayResult.hitPointWorld.clone(),
      normal: this.rayResult.hitNormalWorld.clone(),
      body: this.rayResult.body,
    };
  }

  /** Slides a shape along a path and reports the first thing it touches. */
  sweep(
    shape: PhysicsShape,
    from: Vector3,
    to: Vector3,
    ignoreBody: PhysicsBody,
  ): { fraction: number; normal: Vector3; body: PhysicsBody | undefined } | null {
    this.plugin.shapeCast(
      { shape, rotation: Quaternion.Identity(), startPosition: from, endPosition: to, shouldHitTriggers: false, ignoreBody },
      this.castInput,
      this.castHit,
    );
    if (!this.castHit.hasHit) return null;
    return { fraction: this.castHit.hitFraction, normal: this.castHit.hitNormal.clone(), body: this.castHit.body };
  }

  /** How far along the path (0 to 1) the camera probe can travel before it hits something. */
  probeFraction(from: Vector3, to: Vector3, ignoreBody: PhysicsBody): number {
    return this.sweep(this.probe, from, to, ignoreBody)?.fraction ?? 1;
  }
}
