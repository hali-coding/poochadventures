import { expect, test, type Page } from "@playwright/test";
import type { TestHook } from "../../src/game";

declare global {
  interface Window {
    __game?: TestHook;
  }
}

export type State = ReturnType<TestHook["state"]>;

export const state = (page: Page): Promise<State> => page.evaluate(() => window.__game!.state());
export const advance = (page: Page, seconds: number): Promise<void> =>
  page.evaluate((s) => window.__game!.advance(s), seconds);
export const give = (page: Page, balls: number, treats: number): Promise<void> =>
  page.evaluate(([b, t]) => window.__game!.give(b!, t!), [balls, treats]);
export const teleport = (page: Page, x: number, y: number, z: number, yaw = 0): Promise<void> =>
  page.evaluate(
    ([a, b, c, d]) => {
      window.__game!.teleport(a!, b!, c!, d!);
      window.__game!.advance(1 / 60); // Lets the game see that no button is held yet.
    },
    [x, y, z, yaw],
  );

/** Waits until the game has looked at its input again, however slow the computer is. */
export const nextFrame = (page: Page): Promise<void> =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/** Runs the game until something is true, or fails after `limit` game seconds. */
export async function until(page: Page, what: string, test: (s: State) => boolean, limit = 12): Promise<State> {
  for (let t = 0; t < limit; t += 1 / 20) {
    const s = await state(page);
    if (test(s)) return s;
    await advance(page, 1 / 20);
  }
  throw new Error(`Timed out waiting until ${what}: ${JSON.stringify((await state(page)).grabbits)}`);
}

/** Opens the practice paddock and stops real time, so tests give the same result every run. */
export async function open(page: Page): Promise<void> {
  await begin(page, "/?debug&level=arena");
}

export interface Save {
  level: "saltwick" | "belfry" | "fort";
  entry?: string;
  flags?: string[];
  keys?: number;
  treats?: number;
  cushion?: number;
}

/** Opens the adventure, from the beginning or from a saved game. */
export async function openStory(page: Page, save?: Save, difficulty?: "Relaxed" | "Adventurous"): Promise<void> {
  if (save) {
    const { level, entry = null, cushion = null, flags = [], keys = 0, treats = 0 } = save;
    const json = JSON.stringify({ version: 1, balls: 0, treats, keys, flags, place: { level, entry, cushion } });
    // Only if there is none yet, so that reloading keeps what the game saved.
    await page.addInitScript((s) => localStorage.getItem("pooch-save-v1") ?? localStorage.setItem("pooch-save-v1", s), json);
  }
  await begin(page, "/?debug", save ? "Continue" : "Play", difficulty);
  expect((await state(page)).level).toBe(save?.level ?? "saltwick");
}

async function begin(page: Page, url: string, button = "Play", difficulty?: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => window.__game?.ready());
  if (difficulty) await page.getByText(difficulty, { exact: true }).click();
  await page.getByRole("button", { name: button, exact: true }).click();
  await page.waitForFunction(() => window.__game!.playing());
  await page.evaluate(() => window.__game!.freeze());
}

/** Walks to a spot as a player would, with no teleporting. */
export async function walkTo(page: Page, x: number, z: number, limit = 20, near = 0.35): Promise<void> {
  const end = await page.evaluate(
    ([x, z, limit, near]) => {
      const g = window.__game!;
      const gap = () => {
        const { feet } = g.state();
        return Math.hypot(feet[0] - x!, feet[2] - z!);
      };
      g.steer({ x: x!, z: z! });
      let t = 0;
      for (; t < limit! && gap() > near! && !g.state().leaving; t += 1 / 20) g.advance(1 / 20);
      g.steer(null);
      const s = g.state();
      return { ok: s.leaving || gap() <= near!, feet: s.feet };
    },
    [x, z, limit, near],
  );
  expect(end.ok, `never reached ${x}, ${z}; got to ${end.feet.map((n) => n.toFixed(1))}`).toBe(true);
}

/** Jumps on the way to a spot. */
export async function hopTo(page: Page, x: number, z: number): Promise<void> {
  await page.evaluate(([x, z]) => window.__game!.steer({ x: x!, z: z! }), [x, z]);
  await page.keyboard.down("Space");
  await advance(page, 0.3);
  await page.keyboard.up("Space");
  await walkTo(page, x, z, 4);
  await until(page, "landed", (s) => s.grounded, 2);
}

/** Uses whatever is on offer, checks that it is the right thing, and reads to the end. */
export async function use(page: Page, label: string): Promise<void> {
  expect((await state(page)).offer).toBe(label);
  await page.keyboard.press("e");
  await advance(page, 0.05);
  for (let i = 0; i < 12 && (await state(page)).talking; i++) {
    await page.keyboard.press("e");
    await advance(page, 0.05);
  }
  expect((await state(page)).talking).toBe(false);
}

export type EnemyState = State["enemies"][number];

export const enemy = async (page: Page, id: string): Promise<EnemyState> => (await state(page)).enemies.find((e) => e.id === id)!;

export const enemyIs = (id: string, ...states: string[]) => (s: State): boolean =>
  states.includes(s.enemies.find((e) => e.id === id)!.state);

const CALM = ["dizzy", "sorry", "friendly"];

/** Walks up to an enemy and bops it until it calms down. */
export async function bopToFriend(page: Page, id: string, limit = 40): Promise<void> {
  for (let t = 0; t < limit; t += 0.1) {
    const s = await state(page);
    const e = s.enemies.find((x) => x.id === id)!;
    if (CALM.includes(e.state)) break;
    const gap = Math.hypot(e.at[0] - s.feet[0], e.at[2] - s.feet[2]);
    await page.evaluate((to) => window.__game!.steer(to), gap > 1.5 ? { x: e.at[0], z: e.at[2] } : null);
    if (gap < 1.9) await page.keyboard.press("f");
    await advance(page, 0.1);
  }
  await page.evaluate(() => window.__game!.steer(null));
  await until(page, `${id} is a friend`, enemyIs(id, "friendly"), 8);
}

export async function readOn(page: Page): Promise<void> {
  for (let i = 0; i < 12 && (await state(page)).talking; i++) {
    await page.keyboard.press("e");
    await advance(page, 0.05);
  }
}

/** Beats the Mayor as a careful player would: dodge, wait for the song, whistle, bop. Returns the naps taken. */
export async function beatMayor(page: Page): Promise<number> {
  let naps = 0;
  let napping = false;
  let ringFor = 0;
  let jumping = 0;
  let seconds = 0;
  const steer = (to: { x: number; z: number } | null) => page.evaluate((t) => window.__game!.steer(t), to);
  for (let t = 0; t < 240; t += 0.05) {
    const s = await state(page);
    const mayor = s.enemies.find((e) => e.id === "bongwell")!;
    if (s.talking) await readOn(page);
    if (mayor.state === "friendly" && !s.talking) break;
    if (s.napping && !napping) naps++;
    napping = s.napping;
    const gap = Math.hypot(mayor.at[0] - s.feet[0], mayor.at[2] - s.feet[2]);
    ringFor = mayor.state === "ring" ? ringFor + 0.05 : 0;
    if (jumping > 0 && (jumping -= 0.05) <= 0) await page.keyboard.up("Space");

    if (mayor.state === "offkey" || mayor.state === "juggle") {
      await steer(gap > 1.9 ? { x: mayor.at[0], z: mayor.at[2] } : null);
      if (gap < 2.4) await page.keyboard.press("f");
    } else if (mayor.state === "sing") {
      await steer(null);
      await page.keyboard.press("t");
    } else if (mayor.state === "slide") {
      // Sideways, out of his path.
      const side = s.feet[0] > 0 ? -1 : 1;
      await steer({ x: s.feet[0] + side * 5, z: s.feet[2] });
      await page.keyboard.press("c");
    } else if (ringFor > 0 && jumping <= 0 && 1 + ringFor * 6 > gap - 1.5 && s.grounded) {
      await page.keyboard.down("Space");
      jumping = 0.3;
    } else if (!CALM.includes(mayor.state)) {
      // Through the door, then keep a little distance.
      await steer(s.feet[2] < 84.5 ? { x: 0, z: 86.5 } : gap < 4 ? { x: s.feet[0] * 0.5, z: 85.6 } : null);
    } else await steer(null);
    await advance(page, 0.05);
    seconds = t;
  }
  await page.keyboard.up("Space");
  await steer(null);
  if (process.env.FIGHT_LOG) console.log(`FIGHT ${seconds.toFixed(0)} s, ${naps} naps, ${(await state(page)).health} health left`);
  expect((await enemy(page, "bongwell")).state).toBe("friendly");
  return naps;
}

/** Waits for the next level after walking into a doorway. */
export async function arrive(page: Page, level: string): Promise<void> {
  await page.waitForFunction((l) => window.__game!.ready() && window.__game!.state().level === l, level);
}

/** Fails any test that logs an error or warning in the browser. */
export function failOnProblems(): void {
  let problems: string[] = [];
  test.beforeEach(({ page }) => {
    problems = [];
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") problems.push(m.text());
    });
  });
  test.afterEach(() => {
    expect(problems.filter((p) => !p.includes("GL Driver Message (OpenGL, Performance"))).toEqual([]);
  });
}
