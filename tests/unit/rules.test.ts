import { describe, expect, it } from "vitest";
import { arena } from "../../src/levels/arena";
import { JumpTimer } from "../../src/rules/jumpTimer";
import { nextTarget, pickTarget } from "../../src/rules/lockOn";
import { approachAngle, wrapAngle } from "../../src/rules/math";
import { DEFAULT_SETTINGS, parseSettings } from "../../src/rules/settings";
import { mayLower, SlowWatch } from "../../src/rules/slowWatch";
import { Stamina } from "../../src/rules/stamina";
import { TUNING } from "../../src/rules/tuning";
import { groundHeight } from "../../src/world/terrain";

const DT = 1 / 60;
const run = (s: Stamina, seconds: number, held: boolean, moving = true) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) s.update(DT, held, moving);
};
/** Seconds until the hero has recovered. */
const restTime = (s: Stamina) => {
  let t = 0;
  while (s.state === "tired" && t < 20) {
    s.update(DT, false, true);
    t += DT;
  }
  return t;
};

describe("Greyhound Dash", () => {
  it("runs out after the maximum time and leaves the hero tired", () => {
    const s = new Stamina();
    run(s, 2.9, true);
    expect(s.state).toBe("dashing");
    run(s, 0.2, true);
    expect(s.state).toBe("tired");
  });

  it("rests longer after a longer dash", () => {
    const short = new Stamina();
    run(short, 0.3, true);
    short.update(DT, false, true);
    const long = new Stamina();
    run(long, 3.1, true);
    const a = restTime(short);
    const b = restTime(long);
    expect(a).toBeGreaterThan(1.4);
    expect(a).toBeLessThan(1.8);
    expect(b).toBeGreaterThan(2.7);
    expect(b).toBeLessThan(3.1);
  });

  it("cannot dash while tired, or restart without letting go", () => {
    const s = new Stamina();
    run(s, 8, true);
    expect(s.state).toBe("ready");
    s.update(DT, false, true);
    s.update(DT, true, true);
    expect(s.state).toBe("dashing");
  });

  it("does not start when standing still, and ends when stopping", () => {
    const s = new Stamina();
    run(s, 0.5, true, false);
    expect(s.state).toBe("ready");
    run(s, 0.5, true);
    s.update(DT, true, false);
    expect(s.state).toBe("tired");
  });

  it("drains, refills, and resets", () => {
    const s = new Stamina();
    run(s, 1.5, true);
    expect(s.energy).toBeCloseTo(0.5, 1);
    s.update(DT, false, true);
    const low = s.energy;
    run(s, 0.5, false);
    expect(s.energy).toBeGreaterThan(low);
    s.reset();
    expect(s.state).toBe("ready");
    expect(s.energy).toBe(1);
  });

  it("can be made easier", () => {
    const s = new Stamina(0.5);
    run(s, 3.1, true);
    expect(restTime(s)).toBeLessThan(1.6);
  });
});

describe("jump timing", () => {
  it("remembers a press made just before landing", () => {
    const j = new JumpTimer();
    j.update(DT, true, false);
    j.update(0.1, false, true);
    expect(j.tryJump()).toBe(true);
    expect(j.tryJump()).toBe(false);
  });
  it("allows a jump just after leaving a ledge, but not later", () => {
    const j = new JumpTimer();
    j.update(DT, false, true);
    j.update(0.1, true, false);
    expect(j.tryJump()).toBe(true);
    j.update(DT, false, true);
    j.update(0.2, true, false);
    expect(j.tryJump()).toBe(false);
  });
});

describe("lock-on", () => {
  const hero = { x: 0, z: 0 };
  const left = { x: -4, z: 6 };
  const mid = { x: 0, z: 6 };
  const right = { x: 4, z: 6 };
  const all = [left, mid, right];

  it("prefers the target in the middle of the view", () => {
    expect(pickTarget(all, hero, 0, 15)).toBe(mid);
    expect(pickTarget(all, hero, 0.8, 15)).toBe(right);
  });
  it("ignores targets that are too far or behind", () => {
    expect(pickTarget([{ x: 0, z: 30 }], hero, 0, 15)).toBeNull();
    expect(pickTarget([{ x: 0, z: -8 }], hero, 0, 15)).toBeNull();
  });
  it("switches left and right, wrapping round", () => {
    expect(nextTarget(all, mid, hero, 1, 15)).toBe(right);
    expect(nextTarget(all, mid, hero, -1, 15)).toBe(left);
    expect(nextTarget(all, right, hero, 1, 15)).toBe(left);
    expect(nextTarget([mid], mid, hero, 1, 15)).toBe(mid);
  });
});

describe("settings", () => {
  it("survives missing and damaged data", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("{oops")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"cameraSpeed":99,"invertY":"yes"}')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"dashToggle":true}').dashToggle).toBe(true);
  });
  it("keeps the graphics choice, and gives High to settings saved before there was one", () => {
    expect(parseSettings('{"graphics":"low"}').graphics).toBe("low");
    expect(parseSettings('{"graphics":"high"}').graphics).toBe("high");
    expect(parseSettings('{"graphics":"ultra"}').graphics).toBe("high");
    const old = '{"difficulty":"adventurous","dashToggle":true,"invertY":true,"reduceMotion":true,"sound":false,"cameraSpeed":1.4}';
    expect(parseSettings(old)).toEqual({ ...JSON.parse(old), graphics: "high", graphicsChosen: false });
  });
  it("remembers whether the player chose the graphics", () => {
    expect(parseSettings('{"graphics":"high","graphicsChosen":true}').graphicsChosen).toBe(true);
    expect(parseSettings('{"graphics":"high","graphicsChosen":"yes"}').graphicsChosen).toBe(false);
  });
});

describe("slow watch", () => {
  /** Plays for some seconds at a steady speed. Returns true if the watch ever asked for Low. */
  const play = (watch: SlowWatch, fps: number, seconds: number): boolean => {
    let asked = false;
    for (let i = 0; i < fps * seconds; i++) asked = watch.frame(1 / fps) || asked;
    return asked;
  };

  it("asks for Low after several slow seconds, but not at once", () => {
    for (const fps of [1.5, 10, 30, 44, 50]) {
      const watch = new SlowWatch();
      expect(play(watch, fps, 7), `${fps} fps, early`).toBe(false);
      expect(play(watch, fps, 5), `${fps} fps`).toBe(true);
    }
  });
  it("is happy with 60 frames a second, more, or slightly fewer", () => {
    for (const fps of [56, 60, 144]) expect(play(new SlowWatch(), fps, 120)).toBe(false);
  });
  it("ignores brief stutters, however many", () => {
    const watch = new SlowWatch();
    for (let i = 0; i < 40; i++) {
      expect(play(watch, 20, 2)).toBe(false);
      expect(play(watch, 60, 4)).toBe(false);
    }
  });
  it("ignores breaks and starts afresh after a menu", () => {
    const watch = new SlowWatch();
    for (let i = 0; i < 50; i++) expect(watch.frame(2)).toBe(false);
    for (let i = 0; i < 10; i++) {
      expect(play(watch, 30, 7)).toBe(false);
      watch.reset();
    }
  });
  it("never overrides the player, and has nothing to lower from Low", () => {
    expect(mayLower(DEFAULT_SETTINGS)).toBe(true);
    expect(mayLower({ ...DEFAULT_SETTINGS, graphicsChosen: true })).toBe(false);
    expect(mayLower({ ...DEFAULT_SETTINGS, graphics: "low" })).toBe(false);
  });
});

describe("angles", () => {
  it("wraps and turns the short way round", () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(-Math.PI);
    expect(approachAngle(3, -3, 0.1)).toBeCloseTo(3.1);
  });
});

describe("arena", () => {
  it("has hills gentle enough to walk up everywhere inside the rim", () => {
    const e = 0.05;
    let steepest = 0;
    for (let x = -36; x <= 36; x += 0.5) {
      for (let z = -36; z <= 36; z += 0.5) {
        if (Math.hypot(x, z) > 38) continue;
        const dx = (groundHeight(arena, x + e, z) - groundHeight(arena, x - e, z)) / (2 * e);
        const dz = (groundHeight(arena, x, z + e) - groundHeight(arena, x, z - e)) / (2 * e);
        steepest = Math.max(steepest, Math.atan(Math.hypot(dx, dz)));
      }
    }
    expect((steepest * 180) / Math.PI).toBeLessThan(35);
  });
  it("lets a tired hero clear a 2.5 m gap", () => {
    const { height, gravityUp, gravityDown } = TUNING.jump;
    const air = Math.sqrt((2 * height) / gravityUp) + Math.sqrt((2 * height) / gravityDown);
    expect(air * TUNING.move.tiredAirSpeed).toBeGreaterThan(2.5);
  });
});
