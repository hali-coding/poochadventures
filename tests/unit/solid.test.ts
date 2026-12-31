import { describe, expect, it } from "vitest";
import { ballOutline, drumOutline, ellipsoid, limbOutline, melt, turn, turned } from "../../src/characters/solid";

describe("soft shapes", () => {
  it("measure distance from their surface", () => {
    const limb = turned(limbOutline(-0.5, 0.2, 0.5, 0.2, 24));
    expect(limb(0.5, 0, 0)).toBeCloseTo(0.3, 3);
    expect(limb(0, 1, 0)).toBeCloseTo(0.3, 3);
    expect(limb(0, 0, 0)).toBeCloseTo(-0.2, 3);
    expect(ellipsoid([1, 2, 1])(0, 1.5, 0)).toBeCloseTo(0.5, 3);
  });

  it("face outwards all round", () => {
    for (const outline of [ballOutline(10), limbOutline(-1, 0.2, 1, 0.1), drumOutline(1, 0, 0.4), drumOutline(0.1, 0.5, 0.5)]) {
      const { positions, normals, indices } = turn(outline, 16);
      expect(positions.every(Number.isFinite) && normals.every(Number.isFinite)).toBe(true);
      const at = (list: number[], i: number): number[] => list.slice(i * 3, i * 3 + 3);
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at(positions, indices[i + k]!)) as [number[], number[], number[]];
        const u = b.map((v, k) => v - a[k]!);
        const v = c.map((w, k) => w - a[k]!);
        const across = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        const n = [0, 1, 2].map((k) => at(normals, indices[i + k]!)).reduce((s, m) => s.map((w, k) => w + m[k]!), [0, 0, 0]);
        expect(across[0]! * n[0]! + across[1]! * n[1]! + across[2]! * n[2]!).toBeLessThan(1e-9);
      }
    }
  });
});

describe("melting", () => {
  const left = ellipsoid([1, 1, 1]);
  const right = (x: number, y: number, z: number): number => left(x - 0.8, y, z);

  it("leaves points alone that are far from the other shape, or deep inside it", () => {
    expect(melt([-0.5, 0, 0], 0, [left, right], 0.1, 0.05)).toBeNull();
    expect(melt([0.5, 0, 0], 0, [left, right], 0.1, 0.05)).toBeNull();
  });

  it("fills the crease and mixes the colours evenly there", () => {
    const found = melt([0.4, 0.3, 0], 0, [left, right], 0.1, 0.05)!;
    expect(found.at[1]).toBeGreaterThan(0.305);
    expect(found.normal[1]).toBeCloseTo(1, 2);
    expect(found.share[0]).toBeCloseTo(0.5, 1);
    expect(found.share[0]! + found.share[1]!).toBeCloseTo(1);
  });
});
