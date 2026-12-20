import { describe, expect, it } from "vitest";
import { GrabbitBrain, type Senses } from "../../src/enemies/grabbitBrain";
import { Combo } from "../../src/rules/combo";
import { DIFFICULTY } from "../../src/rules/difficulty";
import { Health } from "../../src/rules/health";
import { parseSettings } from "../../src/rules/settings";
import { Basket, aimThrow, pointOnThrow } from "../../src/rules/throwArc";
import { TUNING } from "../../src/rules/tuning";

const DT = 1 / 60;

/** Runs a brain with the crab moving exactly as it asks. */
class Crab {
  readonly brain = new GrabbitBrain({ x: 0, z: 0 }, () => 0.5);
  readonly seen: string[] = [];
  senses: Senses = { self: { x: 0, z: 0 }, hero: { x: 0, z: 50 }, heroReachable: true, ball: null };

  run(seconds: number): this {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      const o = this.brain.update(DT, this.senses);
      this.senses.self.x += o.x * o.speed * DT;
      this.senses.self.z += o.z * o.speed * DT;
      this.seen.push(...this.brain.takeEvents());
    }
    return this;
  }
}

describe("health", () => {
  it("gives a safe moment after a knock", () => {
    const h = new Health(4);
    expect(h.hurt(1, 1)).toBe(true);
    expect(h.hurt(1, 1)).toBe(false);
    h.update(1.1);
    expect(h.hurt(1, 1)).toBe(true);
    expect(h.current).toBe(2);
  });
  it("heals up to the maximum and never drops below zero", () => {
    const h = new Health(4);
    expect(h.heal(1)).toBe(false);
    h.hurt(9, 1);
    expect(h.empty).toBe(true);
    h.heal(2);
    expect(h.current).toBe(2);
  });
  it("keeps its share when the difficulty changes", () => {
    const h = new Health(6);
    h.hurt(3, 0);
    h.setMax(4);
    expect([h.current, h.max]).toEqual([2, 4]);
    h.current = 1;
    h.setMax(2);
    expect(h.current).toBe(1);
  });
});

describe("bedroll combo", () => {
  const swings = (pressEvery: number, seconds: number) => {
    const c = new Combo();
    let count = 0;
    let top = 0;
    for (let i = 0; i < seconds / DT; i++) {
      if (c.update(DT, i % Math.round(pressEvery / DT) === 0)) count++;
      top = Math.max(top, c.stage ?? 0);
    }
    return { count, top };
  };
  it("does one swing for one press", () => expect(swings(10, 2)).toEqual({ count: 1, top: 0 }));
  it("links three swings when pressed again", () => expect(swings(0.15, 1.15)).toEqual({ count: 3, top: 2 }));
  it("can only connect during the swing itself", () => {
    const c = new Combo();
    c.update(DT, true);
    expect(c.hitting).toBe(false);
    c.update(0.1, false);
    expect(c.hitting).toBe(true);
    c.update(0.15, false);
    expect(c.hitting).toBe(false);
  });
});

describe("tennis balls", () => {
  it("land where they are aimed", () => {
    for (const range of [TUNING.ball.minRange, TUNING.ball.maxRange]) {
      const t = aimThrow({ x: 1, y: 1.3, z: 2 }, { x: 1, y: 0.5, z: 2 + range });
      const end = pointOnThrow(t, t.time);
      expect(end.y).toBeCloseTo(0.5);
      expect(end.z).toBeCloseTo(2 + range);
      expect(t.velocity.y).toBeGreaterThan(0);
    }
  });
  it("baskets empty and fill up again", () => {
    const b = new Basket();
    expect([b.take(), b.take(), b.take(), b.take()]).toEqual([true, true, true, false]);
    b.update(TUNING.ball.basketRefill + 0.1);
    expect(b.balls).toBe(1);
    for (let i = 0; i < 100; i++) b.update(1);
    expect(b.balls).toBe(3);
  });
});

describe("Grabbit", () => {
  it("wanders near home until it sees the hero", () => {
    const c = new Crab().run(20);
    expect(c.brain.state).toBe("idle");
    expect(Math.hypot(c.senses.self.x, c.senses.self.z)).toBeLessThan(4);
  });
  it("notices, chases, warns and then lunges", () => {
    const c = new Crab();
    c.senses.hero = { x: 0, z: 6 };
    c.run(3);
    expect(c.seen.slice(0, 2)).toEqual(["noticed", "lunge"]);
  });
  it("ignores a hero it cannot reach", () => {
    const c = new Crab();
    c.senses.hero = { x: 0, z: 3 };
    c.senses.heroReachable = false;
    c.run(5);
    expect(c.seen).toEqual([]);
  });
  it("runs away with treats and drops them when bopped", () => {
    const c = new Crab();
    c.senses.hero = { x: 0, z: 2 };
    c.brain.snatched(3);
    c.run(1);
    expect(c.brain.state).toBe("flee");
    expect(c.senses.self.z).toBeLessThan(-2);
    expect(c.brain.bopped()).toBe(3);
    expect(c.brain.treats).toBe(0);
  });
  it("cheers up for good after enough bops, and says sorry", () => {
    const c = new Crab();
    for (let i = 0; i < DIFFICULTY.relaxed.composure; i++) c.brain.bopped();
    expect(c.brain.state).toBe("dizzy");
    c.senses.hero = { x: 0, z: 2 };
    c.run(6);
    expect(c.seen).toEqual(["dizzy", "sorry", "cheered"]);
    expect(c.brain.state).toBe("friendly");
    expect(c.brain.bopped()).toBeNull();
    c.brain.reset();
    c.run(5);
    expect(c.brain.state).toBe("friendly");
  });
  it("is only made sad by bops once it is a friend, and forgives", () => {
    const c = new Crab();
    for (let i = 0; i < DIFFICULTY.relaxed.composure + 2; i++) c.brain.bopped();
    expect(c.brain.state, "the rest of the combo doesn't count").toBe("dizzy");
    c.run(6);
    c.brain.bopped();
    c.run(1);
    c.brain.bopped();
    c.run(TUNING.grabbit.sadTime - 0.5);
    expect([c.brain.state, c.brain.cheeredUp]).toEqual(["sad", true]);
    c.run(1);
    expect(c.brain.state).toBe("friendly");
    expect(c.seen.filter((e) => e === "sad").length).toBe(1);
  });
  it("drops everything for a tennis ball, then goes home", () => {
    for (const rules of Object.values(DIFFICULTY)) {
      const c = new Crab();
      c.brain.rules = rules;
      c.senses.hero = { x: 0, z: 4 };
      c.run(0.8);
      c.senses.ball = { x: 5, z: 0 };
      c.run(rules.distractTime - 0.5);
      expect(c.brain.distracted).toBe(true);
      expect(c.seen).toContain("hugBall");
      c.senses.hero = { x: 0, z: 50 };
      c.run(1.5);
      expect(c.seen).toContain("dropBall");
      expect(c.brain.distracted).toBe(false); // Still there, but ignored for now.
      c.senses.ball = null;
      c.run(8);
      expect(c.brain.state).toBe("idle");
    }
  });
  it("gives up on a ball that disappears", () => {
    const c = new Crab();
    c.senses.ball = { x: 8, z: 0 };
    c.run(0.2);
    expect(c.brain.state).toBe("seekBall");
    c.senses.ball = null;
    c.run(0.1);
    expect(c.brain.distracted).toBe(false);
  });
  it("is gentler on Relaxed", () => {
    const { relaxed, adventurous } = DIFFICULTY;
    expect(relaxed.chaseSpeed).toBeLessThan(adventurous.chaseSpeed);
    expect(relaxed.windupTime).toBeGreaterThan(adventurous.windupTime);
    expect(relaxed.maxHealth).toBeGreaterThan(adventurous.maxHealth);
    expect(relaxed.distractTime).toBeGreaterThan(adventurous.distractTime);
  });
  it("is distracted long enough to walk past while tired", () => {
    const nook = 10;
    expect(nook / TUNING.move.tiredSpeed).toBeLessThan(DIFFICULTY.adventurous.distractTime);
  });
});

describe("difficulty setting", () => {
  it("defaults to relaxed and ignores unknown values", () => {
    expect(parseSettings(null).difficulty).toBe("relaxed");
    expect(parseSettings('{"difficulty":"adventurous"}').difficulty).toBe("adventurous");
    expect(parseSettings('{"difficulty":"brutal"}').difficulty).toBe("relaxed");
  });
});
