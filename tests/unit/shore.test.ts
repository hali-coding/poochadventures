import { describe, expect, it } from "vitest";
import { shoreDistances } from "../../src/world/shore";

describe("shore distances", () => {
  const points = 41;
  const at = (map: Float32Array, x: number, z: number) => map[(z + 20) * points + x + 20]!;

  it("are zero on land and grow with the way to a straight shore", () => {
    const map = shoreDistances(points, 40, (x) => x - 0.5);
    expect(at(map, -5, 3)).toBe(0);
    expect(at(map, 1, 0)).toBeCloseTo(0.5);
    expect(at(map, 11, -7)).toBeCloseTo(10.5);
  });

  it("are nearly round around an island", () => {
    const map = shoreDistances(points, 40, (x, z) => Math.hypot(x, z) - 5);
    expect(at(map, 15, 0)).toBeCloseTo(10, 0);
    expect(Math.abs(at(map, 9, 12) - 10)).toBeLessThan(1.2);
  });

  it("have no shore to measure from on open sea", () => {
    expect(shoreDistances(5, 4, () => 1).every((d) => d === Infinity)).toBe(true);
  });
});
