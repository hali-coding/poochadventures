import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Physics } from "../engine/physics";
import { nextTarget, pickTarget } from "../rules/lockOn";
import { TUNING } from "../rules/tuning";

export interface Target {
  x: number;
  z: number;
  /** The point the camera frames and the marker sits on. */
  focus: Vector3;
  /** False when it should not be locked on to, such as a new friend. */
  active: boolean;
}

export class LockOn {
  current: Target | null = null;
  private hiddenFor = 0;

  constructor(private readonly physics: Physics, private readonly targets: readonly Target[]) {}

  /** Returns whether a target is locked afterwards. */
  toggle(eye: Vector3, viewYaw: number): boolean {
    if (this.current) {
      this.current = null;
    } else {
      const visible = this.targets.filter((t) => t.active && this.canSee(eye, t));
      this.current = pickTarget(visible, eye, viewYaw, TUNING.lockOn.acquireRange);
      this.hiddenFor = 0;
    }
    return this.current !== null;
  }

  /** Returns true if the target changed. */
  cycle(eye: Vector3, direction: 1 | -1): boolean {
    if (!this.current) return false;
    const current = this.current;
    const visible = this.targets.filter((t) => t === current || (t.active && this.canSee(eye, t)));
    this.current = nextTarget(visible, current, eye, direction, TUNING.lockOn.acquireRange);
    return this.current !== current;
  }

  /** Lets go of targets that are far away or hidden. Returns true if it did. */
  update(dt: number, eye: Vector3): boolean {
    if (!this.current) return false;
    const tooFar = Math.hypot(this.current.x - eye.x, this.current.z - eye.z) > TUNING.lockOn.releaseRange;
    this.hiddenFor = this.canSee(eye, this.current) ? 0 : this.hiddenFor + dt;
    if (this.current.active && !tooFar && this.hiddenFor < TUNING.lockOn.hiddenTimeout) return false;
    this.current = null;
    return true;
  }

  release(): void {
    this.current = null;
  }

  private canSee(eye: Vector3, t: Target): boolean {
    const hit = this.physics.raycast(eye, t.focus);
    // Hitting the target itself doesn't count as blocked.
    return !hit || Vector3.Distance(hit.point, t.focus) < 0.9;
  }
}
