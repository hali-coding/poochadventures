import { describe, expect, it } from "vitest";
import { arena } from "../../src/levels/arena";
import { saltwick } from "../../src/levels/saltwick";
import { groundTone, growthOf, wornAt } from "../../src/world/meadow";
import { groundHeight } from "../../src/world/terrain";

describe("meadow", () => {
  const growth = growthOf(saltwick);

  it("grows on open ground", () => {
    expect(growth(6, -48)).toBeGreaterThan(0.9);
    expect(growthOf(arena)(-20, 0)).toBeGreaterThan(0.9);
  });

  it("keeps clear of the water, the beach and the top of the banks", () => {
    for (let x = -78; x <= 78; x += 1) {
      for (let z = -78; z <= 78; z += 1) {
        if (groundHeight(saltwick, x, z) < -0.3) expect(growth(x, z)).toBe(0);
      }
    }
  });

  it("never hangs over a ledge, even with the widest tufts", () => {
    const reach = 0.55;
    for (let x = -40; x <= 40; x += 0.7) {
      for (let z = 8; z <= 36; z += 0.1) {
        if (growth(x, z) < 0.05) continue;
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          expect(groundHeight(saltwick, x + Math.sin(a) * reach, z + Math.cos(a) * reach)).toBeGreaterThan(-0.4);
        }
      }
    }
  });

  it("keeps clear of everything that stands on the ground", () => {
    for (const def of [arena, saltwick]) {
      const at = growthOf(def);
      const spots = [...def.cushions, ...def.baskets, ...def.trees, ...(def.houses ?? []), ...(def.portals ?? []), ...(def.signs ?? [])];
      for (const s of spots) expect(at(s.x, s.z)).toBe(0);
      for (const b of def.boxes) expect(at(b.at[0], b.at[2])).toBe(0);
    }
    expect(growth(0, 60)).toBe(0);
  });

  it("leaves paths bare, and paths never run into houses or boxes", () => {
    expect(wornAt(saltwick, 0, 4)).toBe(1);
    expect(growth(0, 4)).toBe(0);
    for (const { points } of saltwick.paths!) {
      for (const [x, z] of points) {
        for (const b of saltwick.boxes) {
          expect(Math.abs(x - b.at[0]) < b.size[0] / 2 && Math.abs(z - b.at[2]) < b.size[2] / 2).toBe(false);
        }
      }
    }
  });

  it("goes from green grass to pale sand", () => {
    const [r, g] = groundTone(saltwick, 6, -48, 0);
    expect(g).toBeGreaterThan(r);
    const [sr, sg] = groundTone(saltwick, 6, -48, -1);
    expect(sr).toBeGreaterThan(sg);
  });
});
