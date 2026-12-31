import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { clamp } from "../rules/math";

/** Squash and stretch: give it a kick and it wobbles back to normal. */
export class Wobble {
  value = 0;
  private speed = 0;

  kick(speed: number): void {
    this.speed = speed;
  }

  update(dt: number): number {
    const h = Math.min(dt, 0.033);
    this.speed += (-this.value * 320 - this.speed * 15) * h;
    this.value += this.speed * h;
    return clamp(this.value, -0.4, 0.35);
  }

  apply(node: TransformNode, dt: number, size = 1): void {
    const v = this.update(dt);
    node.scaling.set((1 - v * 0.5) * size, (1 + v) * size, (1 - v * 0.5) * size);
  }
}
