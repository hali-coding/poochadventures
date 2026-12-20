import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Physics } from "../engine/physics";
import { damp, lerp } from "../rules/math";

const TURNS = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9];

/** Simple ground movement for enemies: steers round walls and never walks off edges. */
export class Walker {
  readonly position: Vector3;
  readonly previous: Vector3;
  /** Actual movement in the latest step, metres per second. */
  speed = 0;

  constructor(private readonly physics: Physics, at: Vector3, private readonly radius: number) {
    this.position = at.clone();
    this.previous = at.clone();
  }

  move(dt: number, x: number, z: number, speed: number): void {
    this.previous.copyFrom(this.position);
    this.speed = 0;
    const step = speed * dt;
    if (step > 1e-5) {
      const heading = Math.atan2(x, z);
      for (const turn of TURNS) {
        const to = this.tryStep(heading + turn, step);
        if (!to) continue;
        this.position.x = to.x;
        this.position.z = to.z;
        this.speed = speed;
        break;
      }
    }
    const floor = this.floorAt(this.position.x, this.position.z);
    if (floor !== null) this.position.y = lerp(this.position.y, floor, damp(22, dt));
  }

  private floorAt(x: number, z: number): number | null {
    const y = this.position.y;
    return this.physics.raycast(new Vector3(x, y + 1, z), new Vector3(x, y - 1.4, z))?.point.y ?? null;
  }

  private tryStep(heading: number, step: number): { x: number; z: number } | null {
    const dx = Math.sin(heading);
    const dz = Math.cos(heading);
    const p = this.position;
    const reach = this.radius + step + 0.12;
    // Feel ahead with both shoulders, so corners count too.
    for (const side of [-0.8, 0.8]) {
      const from = new Vector3(p.x + dz * side * this.radius, p.y + 0.45, p.z - dx * side * this.radius);
      const hit = this.physics.raycast(from, new Vector3(from.x + dx * reach, from.y, from.z + dz * reach));
      if (hit && hit.normal.y < 0.6) return null;
    }
    const x = p.x + dx * step;
    const z = p.z + dz * step;
    const floor = this.floorAt(x + dx * this.radius, z + dz * this.radius);
    if (floor === null || floor < -0.6 || Math.abs(floor - p.y) > 0.5) return null;
    return { x, z };
  }

  placeAt(at: Vector3): void {
    this.position.copyFrom(at);
    this.previous.copyFrom(at);
  }
}
