import { describe, expect, it } from "vitest";
import { BongwellBrain } from "../../src/enemies/bongwellBrain";
import type { Orders, Senses } from "../../src/enemies/grabbitBrain";
import { HuffmothBrain } from "../../src/enemies/huffmothBrain";
import { SnoozleBrain } from "../../src/enemies/snoozleBrain";
import { DIFFICULTY } from "../../src/rules/difficulty";
import { Stamina } from "../../src/rules/stamina";
import { TUNING } from "../../src/rules/tuning";

const DT = 1 / 60;

interface Brain {
  state: string;
  update(dt: number, s: Senses): Orders;
  takeEvents(): string[];
}

/** Runs a brain with the enemy moving exactly as it asks. */
class Stage<B extends Brain> {
  readonly seen: string[] = [];
  readonly states = new Set<string>();
  readonly senses: Senses = { self: { x: 0, z: 0 }, hero: { x: 0, z: 40 }, heroReachable: true, ball: null };
  constructor(readonly brain: B) {}

  run(seconds: number, stop: () => boolean = () => false): this {
    for (let i = 0; i < Math.round(seconds / DT) && !stop(); i++) {
      const o = this.brain.update(DT, this.senses);
      const self = this.senses.self as { x: number; z: number };
      self.x += o.x * o.speed * DT;
      self.z += o.z * o.speed * DT;
      this.seen.push(...this.brain.takeEvents());
      this.states.add(this.brain.state);
    }
    return this;
  }

  until(state: string, limit = 15): this {
    this.run(limit, () => this.brain.state === state);
    expect(this.brain.state).toBe(state);
    return this;
  }
}

describe("Huffmoth", () => {
  const moth = () => new Stage(new HuffmothBrain({ x: 0, z: 0 }, () => 0.5));

  it("warns before every huff, then needs to catch its breath", () => {
    const s = moth();
    s.senses.hero = { x: 0, z: 4 };
    s.until("inhale").until("huff").until("puffed");
    expect(s.seen).toEqual(["noticed", "inhale", "huff"]);
  });
  it("keeps its distance while circling", () => {
    const s = moth();
    s.senses.hero = { x: 0, z: 4 };
    s.until("circle");
    s.run(1.2);
    const gap = Math.hypot(s.senses.self.x, s.senses.self.z - 4);
    expect(gap).toBeGreaterThan(2.5);
    expect(gap).toBeLessThan(5);
  });
  it("chases a ball, then forgets it and goes home", () => {
    const s = moth();
    s.senses.ball = { x: 5, z: 0 };
    s.run(DIFFICULTY.relaxed.distractTime + 0.5);
    expect(s.seen).toContain("blowBall");
    expect(s.brain.state).toBe("return");
    s.until("idle");
    expect(s.seen.filter((e) => e === "sawBall").length).toBe(1);
  });
  it("cheers up after a few bops, on either difficulty", () => {
    for (const rules of Object.values(DIFFICULTY)) {
      const s = moth();
      s.brain.rules = rules;
      let bops = 0;
      while (s.brain.bopped()) bops++;
      expect(bops).toBe(rules.composure - 1);
      s.until("friendly");
      expect(s.seen).toEqual(["dizzy", "sorry", "cheered"]);
    }
  });
});

describe("Snoozle", () => {
  const mouse = () => new Stage(new SnoozleBrain({ x: 0, z: 0 }, { x: 3, z: 2 }));

  it("ignores bops until the whistle wakes it", () => {
    const s = mouse();
    s.senses.hero = { x: 0, z: 3 };
    for (let i = 0; i < 10; i++) expect(s.brain.bopped()).toBe("ignored");
    s.run(5);
    expect(s.brain.state).toBe("asleep");
    s.brain.startled();
    for (let i = 0; i < DIFFICULTY.relaxed.composure; i++) expect(s.brain.bopped()).toBe("felt");
    s.until("friendly");
    s.run(8);
    expect(Math.hypot(s.senses.self.x - 3, s.senses.self.z - 2)).toBeLessThan(0.4);
    expect(s.brain.plugging).toBe(false);
  });
  it("yawns with a warning, and dozes off again if left alone", () => {
    const s = mouse();
    s.senses.hero = { x: 0, z: 3 };
    s.brain.startled();
    s.until("inhale").until("yawn").until("recover");
    s.senses.hero = { x: 0, z: 40 };
    s.until("asleep");
  });
  it("follows a ball out of the way for long enough to pass", () => {
    const s = mouse();
    s.senses.hero = { x: 0, z: -5 };
    s.senses.ball = { x: 4, z: -4 };
    s.until("cuddle");
    s.senses.ball = null;
    expect(s.brain.plugging).toBe(false);
    s.run(6);
    expect(s.brain.state).toBe("cuddle");
  });
  it("never lies down on top of someone in the doorway", () => {
    const s = mouse();
    s.senses.ball = { x: 4, z: -4 };
    s.until("cuddle");
    s.senses.ball = null;
    s.senses.hero = { x: 0, z: 0 };
    s.run(40);
    expect(s.brain.state).toBe("return");
    s.senses.hero = { x: 0, z: 9 };
    s.until("asleep");
  });
});

describe("Mayor Bongwell", () => {
  const mayor = () => {
    const s = new Stage(new BongwellBrain({ x: 0, z: 0 }, { x: 4, z: 0 }));
    s.senses.hero = { x: 0, z: -6 };
    return s;
  };
  const winPhase = (s: ReturnType<typeof mayor>) => {
    s.until("sing", 30);
    expect(s.brain.whistled()).toBe(true);
    for (let i = 0; i < s.brain.rules.composure; i++) expect(s.brain.bopped()).toBe("felt");
  };

  it("can only be bopped after his song is spoiled", () => {
    const s = mayor();
    for (let t = 0; t < 12; t += DT) {
      s.run(DT);
      if (s.brain.state !== "sing") expect(s.brain.whistled()).toBe(false);
      expect(s.brain.bopped()).toBe("bounced");
    }
    s.until("sing");
    s.brain.whistled();
    expect([s.brain.open, s.brain.bubble]).toEqual([true, false]);
  });
  it("gives in after three phases, each with its own tricks", () => {
    for (const rules of Object.values(DIFFICULTY)) {
      const s = mayor();
      s.brain.rules = rules;
      const tricks: string[][] = [];
      for (let phase = 0; phase < 3; phase++) {
        s.states.clear();
        winPhase(s);
        tricks.push(["ring", "slide"].filter((t) => s.states.has(t)));
      }
      expect(tricks).toEqual([["ring"], ["slide"], ["ring", "slide"]]);
      s.until("friendly");
    }
  });
  it("stops to show off with a ball, which is a chance to bop him", () => {
    const s = mayor();
    s.until("strut");
    s.senses.ball = { x: 3, z: 0 };
    s.until("juggle");
    s.senses.ball = null;
    expect(s.brain.open).toBe(true);
    s.until("strut");
    expect(s.seen).toContain("dropBall");
    s.senses.ball = { x: 0, z: 0 };
    s.run(2);
    expect(s.brain.state, "not twice in a row").not.toBe("juggle");
  });
  it("keeps the phases you have won when you take a nap", () => {
    const s = mayor();
    winPhase(s);
    s.brain.reset();
    expect([s.brain.phase, s.brain.state]).toEqual([1, "waiting"]);
  });
  it("waits politely when the hero leaves the room", () => {
    const s = mayor();
    s.until("strut");
    s.senses.heroReachable = false;
    s.run(6);
    expect(s.brain.state).toBe("waiting");
  });
});

describe("catching yawns", () => {
  it("tires the hero like a dash does, and it wears off", () => {
    const st = new Stamina(0.7);
    st.tire();
    expect(st.state).toBe("tired");
    for (let t = 0; t < TUNING.dash.tiredMax; t += DT) st.update(DT, false, true);
    expect(st.state).toBe("ready");
  });
});
