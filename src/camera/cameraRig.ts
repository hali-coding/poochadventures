import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import type { Scene } from "@babylonjs/core/scene";
import type { Physics } from "../engine/physics";
import type { Stick } from "../input/input";
import { clamp, damp, lerp, lerpAngle, wrapAngle } from "../rules/math";
import { TUNING } from "../rules/tuning";
import type { Target } from "./lockOn";

export interface CameraView {
  feet: Vector3;
  heroYaw: number;
  velocity: Vector3;
  dashing: boolean;
  target: Target | null;
  /** Someone close by worth keeping in view, when not locked on. */
  nearby: { x: number; z: number } | null;
  look: Stick;
  reduceMotion: boolean;
}

const C = TUNING.camera;

/** Third-person camera: follows by itself, can be steered, and never enters walls. */
export class CameraRig {
  readonly camera: FreeCamera;
  yaw = 0;
  private pitch: number = C.defaultPitch;
  private distance: number = C.distance;
  private wantedDistance: number = C.distance;
  private pivotY = 0;
  private sinceManual = 99;
  private recenterTo: number | null = null;

  constructor(scene: Scene, private readonly physics: Physics, private readonly heroBody: PhysicsBody) {
    this.camera = new FreeCamera("camera", Vector3.Zero(), scene);
    this.camera.minZ = 0.1;
    this.camera.maxZ = 400;
    this.camera.fov = C.fov;
  }

  /** Jump straight behind the hero, for spawning and after a fall. */
  snapBehind(feet: Vector3, yaw: number): void {
    this.yaw = yaw;
    this.pitch = C.defaultPitch;
    this.pivotY = feet.y + C.pivotHeight;
    this.distance = this.wantedDistance = C.distance;
    this.recenterTo = null;
  }

  recenter(heroYaw: number): void {
    this.recenterTo = heroYaw;
  }

  get distanceToHero(): number {
    return this.distance;
  }

  update(dt: number, v: CameraView): void {
    this.steer(dt, v);

    const dashing = v.dashing && !v.reduceMotion;
    this.wantedDistance = lerp(this.wantedDistance, dashing ? C.dashDistance : C.distance, damp(4, dt));
    this.camera.fov = lerp(this.camera.fov, dashing ? C.dashFov : C.fov, damp(5, dt));

    // Height follows softly, so jumps and bumps don't shake the view.
    const goalY = v.feet.y + C.pivotHeight;
    this.pivotY = lerp(this.pivotY, goalY, damp(9, dt));
    this.pivotY = clamp(this.pivotY, goalY - 1, goalY + 1.2);
    const pivot = new Vector3(v.feet.x, this.pivotY, v.feet.z);

    const back = new Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    const wanted = pivot.add(back.scale(this.wantedDistance));
    const free = this.physics.probeFraction(pivot, wanted, this.heroBody) * this.wantedDistance;
    // Come in at once when blocked; ease back out when clear.
    this.distance = free < this.distance ? free : lerp(this.distance, free, damp(5, dt));

    this.camera.position.copyFrom(pivot.add(back.scale(Math.max(0.15, this.distance))));
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  /** Rises and slides sideways when the hero is hiding someone close by. */
  private keepInView(dt: number, v: CameraView, who: { x: number; z: number }): void {
    const off = wrapAngle(Math.atan2(who.x - v.feet.x, who.z - v.feet.z) - this.yaw);
    this.pitch = lerp(this.pitch, 0.5, damp(2.2, dt));
    if (Math.abs(off) < 0.4) this.yaw -= (off >= 0 ? 1 : -1) * (0.4 - Math.abs(off)) * damp(2.2, dt);
  }

  private steer(dt: number, v: CameraView): void {
    const manual = Math.abs(v.look.x) + Math.abs(v.look.y) > 1e-4;
    this.sinceManual = manual ? 0 : this.sinceManual + dt;
    if (manual) this.recenterTo = null;

    if (v.target) {
      const dx = v.target.x - v.feet.x;
      const dz = v.target.z - v.feet.z;
      // Sit slightly to one side so the hero doesn't hide the target.
      const near = clamp(1 - Math.hypot(dx, dz) / 12, 0, 1);
      this.yaw = lerpAngle(this.yaw, Math.atan2(dx, dz) + 0.42 * near, damp(6, dt));
      this.pitch = lerp(this.pitch, 0.28 + 0.2 * near, damp(5, dt));
      return;
    }

    this.yaw += v.look.x;
    this.pitch += v.look.y;

    if (this.recenterTo !== null) {
      this.yaw = lerpAngle(this.yaw, this.recenterTo, damp(10, dt));
      this.pitch = lerp(this.pitch, C.defaultPitch, damp(10, dt));
      if (Math.abs(wrapAngle(this.recenterTo - this.yaw)) < 0.02) this.recenterTo = null;
    } else if (this.sinceManual > C.autoFollowDelay) {
      const speed = Math.hypot(v.velocity.x, v.velocity.z);
      if (speed > 1) {
        // Strongest when moving sideways, none when running at the camera.
        const off = wrapAngle(Math.atan2(v.velocity.x, v.velocity.z) - this.yaw);
        const strength = C.autoFollowSpeed * Math.min(1.3, speed / TUNING.move.runSpeed);
        this.yaw += Math.sin(off) * strength * dt;
        if (!v.nearby) this.pitch = lerp(this.pitch, C.defaultPitch, damp(0.8, dt));
      }
      if (v.nearby) this.keepInView(dt, v, v.nearby);
    }
    this.pitch = clamp(this.pitch, C.minPitch, C.maxPitch);
    this.yaw = wrapAngle(this.yaw);
  }
}
