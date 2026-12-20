import type { HillDef, LevelDef } from "../levels/types";
import { smoothstep } from "../rules/math";

function hillHeight(h: HillDef, x: number, z: number): number {
  const d = Math.hypot(x - h.x, z - h.z) / h.radius;
  return d >= 1 ? 0 : h.height * (1 - smoothstep(0.12, 1, d));
}

/** Ground height at a point. The rim drops away so the arena reads as an island. */
export function groundHeight(level: LevelDef, x: number, z: number): number {
  let y = 0;
  for (const h of level.hills) y += hillHeight(h, x, z);
  const edge = Math.hypot(x, z) / (level.size / 2);
  return y - 14 * smoothstep(0.88, 1, edge);
}
