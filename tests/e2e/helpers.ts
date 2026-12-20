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

/** Opens the game and stops real time, so tests give the same result every run. */
export async function open(page: Page): Promise<void> {
  await page.goto("/?debug");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForFunction(() => window.__game!.playing());
  await page.evaluate(() => window.__game!.freeze());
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
