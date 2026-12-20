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
  level: "saltwick" | "belfry";
  entry?: string;
  flags?: string[];
  keys?: number;
  treats?: number;
  cushion?: number;
}

/** Opens the adventure, from the beginning or from a saved game. */
export async function openStory(page: Page, save?: Save): Promise<void> {
  if (save) {
    const { level, entry = null, cushion = null, flags = [], keys = 0, treats = 0 } = save;
    const json = JSON.stringify({ version: 1, balls: 0, treats, keys, flags, place: { level, entry, cushion } });
    // Only if there is none yet, so that reloading keeps what the game saved.
    await page.addInitScript((s) => localStorage.getItem("pooch-save-v1") ?? localStorage.setItem("pooch-save-v1", s), json);
  }
  await begin(page, "/?debug", save ? "Continue" : "Play");
  expect((await state(page)).level).toBe(save?.level ?? "saltwick");
}

async function begin(page: Page, url: string, button = "Play"): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => window.__game?.ready());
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
    expect(problems.filter((p) => !p.includes("GPU stall"))).toEqual([]);
  });
}
