import type { HillDef, LevelDef } from "../levels/types";
import { smoothstep } from "../rules/math";

function hillHeight(h: HillDef, x: number, z: number): number {
  const d = Math.hypot(x - h.x, z - h.z) / h.radius;
  return d >= 1 ? 0 : h.height * (1 - smoothstep(h.flat ?? 0.12, 1, d));
}

/** Ground height at a point. The rim drops away so the arena reads as an island. */
export function groundHeight(level: LevelDef, x: number, z: number): number {
  if (level.indoor) return 0;
  let y = 0;
  for (const h of level.hills) y += hillHeight(h, x, z);
  for (const c of level.channels ?? []) {
    const d = Math.abs(z - c.z + Math.sin(x * 0.07) * 1.2 * Math.min(1, Math.abs(x) / 12));
    y -= (c.depth + Math.max(0, y)) * (1 - smoothstep(c.halfWidth - 1.8, c.halfWidth, d));
  }
  const edge = Math.hypot(x, z) / (level.size / 2);
  return y - 14 * smoothstep(0.88, 1, edge);
}
