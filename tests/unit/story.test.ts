import { describe, expect, it } from "vitest";
import { arena } from "../../src/levels/arena";
import { belfry } from "../../src/levels/belfry";
import { saltwick } from "../../src/levels/saltwick";
import { ENDING_LINES, MAYOR_LINES, NAMES, WHISTLE_LINES, currentGoal, talk } from "../../src/levels/story";
import type { LevelDef, NpcId } from "../../src/levels/types";
import { Progress, parseSave } from "../../src/rules/progress";
import { TUNING } from "../../src/rules/tuning";
import { groundHeight } from "../../src/world/terrain";

const levels: LevelDef[] = [arena, saltwick, belfry];
const byId = Object.fromEntries(levels.map((l) => [l.id, l])) as Record<string, LevelDef>;

/** Every flag in the order a player sets them. */
const JOURNEY = [
  "met:crumb", "bridge", "doorA", "blockB", "open:doorC", "whistle", "chimeD", "glassE", "blockE", "chimeE", "friend:belfry:bongwell", "bellRung",
];

describe("saving", () => {
  it("brings everything back", () => {
    const p = new Progress();
    Object.assign(p, { balls: 2, treats: 17, keys: 1, place: { level: "belfry", entry: "door", cushion: 2 } });
    p.set("whistle");
    const q = parseSave(p.toSave())!;
    expect([q.balls, q.treats, q.keys, q.place, q.hasWhistle]).toEqual([2, 17, 1, p.place, true]);
  });
  it("ignores missing, damaged or unknown saves", () => {
    const good = JSON.parse(new Progress().toSave());
    expect(parseSave(JSON.stringify(good))).not.toBeNull();
    const broken = [null, "", "{", "null", "[]", { ...good, version: 99 }, { ...good, treats: -1 }, { ...good, flags: [1] }, { ...good, place: { level: "moon" } }];
    for (const b of broken) expect(parseSave(b === null || typeof b === "string" ? b : JSON.stringify(b))).toBeNull();
  });
  it("only counts a flag as new once", () => {
    const p = new Progress();
    expect([p.set("a"), p.set("a"), p.has("a")]).toEqual([true, false, true]);
  });
});

describe("story", () => {
  it("always has a clear goal and something to say, in short sentences", () => {
    const p = new Progress();
    const goals = new Set<string>();
    for (const flag of [null, ...JOURNEY]) {
      if (flag) p.set(flag);
      goals.add(currentGoal(p, "saltwick")).add(currentGoal(p, "belfry"));
      for (const id of Object.keys(NAMES) as NpcId[]) {
        const lines = talk(id, p);
        expect(lines.length).toBeGreaterThan(0);
        for (const line of lines) expect(line.length).toBeLessThan(130);
      }
    }
    for (const goal of goals) expect(goal.length).toBeLessThan(60);
    expect(goals.size).toBeGreaterThan(8);
    for (const line of [...WHISTLE_LINES("T"), ...ENDING_LINES, ...MAYOR_LINES.hello, ...MAYOR_LINES.sorry]) expect(line.length).toBeLessThan(130);
  });
});

describe("levels", () => {
  it("can open every door and wake every platform", () => {
    for (const level of levels) {
      const signals = new Set([
        ...(level.plates ?? []).map((p) => p.signal),
        ...(level.blocks ?? []).map((b) => b.signal),
        ...(level.chimes ?? []).map((c) => c.signal),
        ...(level.glass ?? []).map((g) => g.signal),
        "bridge", // Set by talking to Nettie.
      ]);
      for (const d of level.doors ?? []) for (const need of d.needs ?? []) expect(signals).toContain(need);
      for (const m of level.movers) if (m.wakes) expect(signals).toContain(m.wakes);
      expect((level.doors ?? []).filter((d) => d.locked).length).toBe((level.keys ?? []).length);
    }
  });
  it("ends every block's rail on its plate", () => {
    for (const level of levels) {
      for (const b of level.blocks ?? []) {
        const plate = level.plates!.find((p) => p.signal === b.signal)!;
        expect(b.x + (b.axis === "x" ? b.travel : 0)).toBeCloseTo(plate.x);
        expect(b.z + (b.axis === "z" ? b.travel : 0)).toBeCloseTo(plate.z);
      }
    }
  });
  it("never reorders anything that saved games remember by number", () => {
    const start = (spots: readonly { x: number; z: number }[], n: number) => spots.slice(0, n).map((s) => `${s.x},${s.z}`).join(" ");
    expect(start(belfry.cushions, 4)).toBe("-5,-3 3,28.5 3,45 5,68.5");
    expect(start(belfry.treats, 9)).toBe("-6,12 -6,22 -6,30 6,40 -5,63 5,63 5.5,72 -5,88 5,88");
    expect(start(belfry.grabbits, 1)).toBe("3,36");
    expect(start(saltwick.cushions, 3)).toBe("-4,-56 -2,-30 5,46");
    expect(start(saltwick.grabbits, 2)).toBe("9,-2 -26,-46");
    expect(start(saltwick.treats, 18)).toBe(
      "0,-50 1,-44 -1,-38 17,-50 37,-32 38,-30 -34,-36 -44,0 -43,2 44,2 22,-31 -19,-30 0,0 0,38 0,43 -38,46 -8,64 8,64",
    );
  });
  it("keeps Huffmoths well away from the water, so a huff cannot push anyone in", () => {
    const { leash, huffRange } = TUNING.huffmoth;
    const water = saltwick.channels![0]!;
    for (const h of saltwick.huffmoths!) {
      expect(Math.abs(h.z - water.z) - water.halfWidth).toBeGreaterThan(leash);
      expect(Math.hypot(h.x, h.z)).toBeLessThan(70 - huffRange);
    }
  });
  it("leads every portal to a real place that is clear of other portals", () => {
    for (const level of levels) {
      for (const p of level.portals ?? []) {
        const to = byId[p.to]!;
        const entry = to.entries![p.entry]!;
        for (const other of to.portals ?? []) {
          expect(Math.hypot(entry.at[0] - other.x, entry.at[2] - other.z)).toBeGreaterThan(other.radius + 1);
        }
      }
    }
  });
  it("cannot skip the gaps that need a platform, even with a dash jump", () => {
    const { height, gravityUp, gravityDown } = TUNING.jump;
    const air = Math.sqrt((2 * height) / gravityUp) + Math.sqrt((2 * height) / gravityDown);
    const longest = air * TUNING.move.dashSpeed + 1;
    expect(60.5 - 50).toBeGreaterThan(longest);
    const farShore = saltwick.channels![0]!.z + saltwick.channels![0]!.halfWidth - 1.5;
    expect(farShore - 16.4).toBeGreaterThan(longest);
  });
  it("puts everyone and everything in Saltwick on dry land", () => {
    const spots = [...saltwick.huffmoths!, ...saltwick.huffmoths!.map((h) => h.lift), ...saltwick.snoozles!, ...saltwick.npcs!, ...saltwick.signs!, ...saltwick.grabbits, ...saltwick.baskets, ...saltwick.cushions, ...saltwick.treats, ...saltwick.trees];
    for (const s of spots) expect(groundHeight(saltwick, s.x, s.z), `${s.x},${s.z}`).toBeGreaterThan(-0.4);
  });
  it("has gentle slopes away from the water in Saltwick", () => {
    const e = 0.05;
    let steepest = 0;
    for (let x = -60; x <= 60; x += 1) {
      for (let z = -60; z <= 60; z += 1) {
        if (Math.hypot(x, z) > 66 || Math.abs(z - 22) < 14) continue;
        const dx = (groundHeight(saltwick, x + e, z) - groundHeight(saltwick, x - e, z)) / (2 * e);
        const dz = (groundHeight(saltwick, x, z + e) - groundHeight(saltwick, x, z - e)) / (2 * e);
        steepest = Math.max(steepest, (Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI);
      }
    }
    expect(steepest).toBeLessThan(36);
  });
});
