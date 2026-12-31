import { describe, expect, it } from "vitest";
import { catchesTheEye, Gaze, pupilStep, type Sight, sightOf } from "../../src/rules/gaze";

const face = { x: 0, y: 1, z: 0 };
const run = (gaze: Gaze, seconds: number, attention: Sight | "ahead" | null): number => {
  let largest = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const before = gaze.turn;
    gaze.update(1 / 60, attention);
    largest = Math.max(largest, Math.abs(gaze.turn - before));
  }
  return largest;
};

describe("sight", () => {
  it("knows left from right, whichever way the face points", () => {
    expect(sightOf(face, 0, { x: 2, y: 1, z: 2 }).turn).toBeCloseTo(Math.PI / 4);
    expect(sightOf(face, Math.PI, { x: 2, y: 1, z: -2 }).turn).toBeCloseTo(-Math.PI / 4);
    expect(sightOf(face, 3, { x: 0, y: 1, z: -4 }).turn).toBeCloseTo(Math.PI - 3);
    expect(sightOf(face, 0, { x: 0, y: 3, z: 2 }).lift).toBeCloseTo(Math.PI / 4);
  });

  it("copes with a target right on top of the face", () => {
    expect(sightOf(face, 1, face)).toEqual({ distance: 0, turn: 0, lift: 0 });
  });

  it("lets go later than it notices, so it never flickers at the edge", () => {
    const edge = { distance: 8.7, turn: 0, lift: 0 };
    expect(catchesTheEye(edge, false)).toBe(false);
    expect(catchesTheEye(edge, true)).toBe(true);
    const side = { distance: 3, turn: -1.9, lift: 0 };
    expect(catchesTheEye(side, false)).toBe(false);
    expect(catchesTheEye(side, true)).toBe(true);
    expect(catchesTheEye({ distance: 3, turn: 3, lift: 0 }, true)).toBe(false);
    expect(catchesTheEye({ distance: 12, turn: 0, lift: 0 }, true)).toBe(false);
  });
});

describe("gaze", () => {
  it("turns smoothly towards the hero and back again", () => {
    const gaze = new Gaze(0.5, () => 0.5);
    expect(run(gaze, 2, { distance: 4, turn: 0.9, lift: 0.2 })).toBeLessThan(0.25);
    expect(gaze.looking).toBe(true);
    expect(gaze.head).toBeCloseTo(0.495, 1);
    expect(gaze.head + gaze.turn * 0.75).toBeCloseTo(0.9, 1);
    expect(run(gaze, 2, { distance: 4, turn: 3, lift: 0 })).toBeLessThan(0.25);
    expect(gaze.looking).toBe(false);
    expect(gaze.turn).toBeCloseTo(0, 1);
    expect(gaze.head).toBeCloseTo(0, 1);
  });

  it("looks straight ahead while busy, without glancing about", () => {
    const gaze = new Gaze(0.5, () => 0.9);
    expect(run(gaze, 20, "ahead")).toBe(0);
  });

  it("glances about when there is nothing to see", () => {
    expect(run(new Gaze(0, () => 0.9), 20, null)).toBeGreaterThan(0.01);
  });

  it("blinks now and then, and briefly", () => {
    const gaze = new Gaze(0, () => 0.5);
    let shut = 0;
    for (let i = 0; i < 60 * 30; i++) {
      gaze.update(1 / 60, null);
      if (gaze.shut > 0) shut++;
    }
    expect(shut / 60).toBeGreaterThan(0.5);
    expect(shut / 60).toBeLessThan(3);
  });
});

describe("pupils", () => {
  const eye = [0.2, 0.24, 0.1] as const;
  const pupil = [0.11, 0.13, 0.05] as const;

  it("rest where they belong", () => {
    expect(pupilStep(eye, pupil, [0.015, -0.01, 0.05], 0, 0)).toEqual([0, 0, 0]);
  });

  it("never leave the eye, and sink back as they near its edge", () => {
    const rest = [0.015, -0.01, 0.05] as const;
    for (let turn = -1; turn <= 1; turn += 0.25) {
      for (let lift = -1; lift <= 1; lift += 0.25) {
        const [x, y, z] = pupilStep(eye, pupil, rest, turn, lift);
        expect(Math.abs(rest[0] + x) + pupil[0] / 2).toBeLessThanOrEqual(eye[0] / 2 + 1e-9);
        expect(Math.abs(rest[1] + y) + pupil[1] / 2).toBeLessThanOrEqual(eye[1] / 2 + 1e-9);
        expect(Number.isFinite(z)).toBe(true);
      }
    }
    expect(pupilStep(eye, pupil, [0, 0, 0.05], 1, 0)[2]).toBeLessThan(0);
  });
});
