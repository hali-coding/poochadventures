import { expect, test, type Page } from "@playwright/test";
import { advance, arrive, failOnProblems, hopTo, openStory, state, teleport, until, use, walkTo } from "./helpers";

failOnProblems();

const OPEN = ["fort:plate", "fort:block", "fort:high", "fort:low"];
const CARRYING = [...OPEN, "fort:taken"];

/** A Grabbit may knock Tumble off course, so try the last step a few times. */
async function stepOn(page: Page, x: number, z: number, flag: string): Promise<void> {
  for (let i = 0; i < 8 && !(await state(page)).flags.includes(flag); i++) {
    await walkTo(page, x, z);
    await advance(page, 0.1);
  }
  expect((await state(page)).flags).toContain(flag);
}

async function ride(page: Page, to: "there" | "back"): Promise<void> {
  const [near, far, off] = to === "there" ? [35, 41.4, 45] : [41.4, 35, 31.5];
  const at = (z: number) => (s: { movers: [number, number, number][] }) => Math.abs(s.movers[0]![2] - z) < 0.2;
  await walkTo(page, 0, to === "there" ? 32 : 44.5);
  await until(page, "the platform is near", at(near), 12);
  await walkTo(page, 0, near, 3, 0.8);
  await until(page, "the platform is across", at(far), 12);
  await walkTo(page, 0, off, 4);
}

async function placeFlag(page: Page): Promise<void> {
  const { treats } = await state(page);
  await walkTo(page, 2.2, 2.6);
  await walkTo(page, 2.5, 3);
  await use(page, "Place the flag");
  const s = await state(page);
  expect([s.flags.includes("fort:placed"), s.flagShown, s.flagRaised]).toEqual([true, false, true]);
  expect(s.goal).toContain("flying");
  expect(s.treats - treats).toBe(12);
}

for (const difficulty of ["Relaxed", "Adventurous"] as const) test(`the flag can be captured on foot in a new game (${difficulty})`, async ({ page }) => {
  test.setTimeout(180_000); // Quick on a desktop, but GitHub's computers are far slower.
  await openStory(page, undefined, difficulty);

  await test.step("from the village to the fort", async () => {
    await walkTo(page, 0, -34);
    await walkTo(page, -5, -20);
    await walkTo(page, -24, -19);
    await walkTo(page, -30, -21.5);
    await walkTo(page, -44, -20);
    await walkTo(page, -51, -16);
    await walkTo(page, -56, -16);
    await arrive(page, "fort");
  });

  await test.step("room 1: the empty pole and a plate", async () => {
    await walkTo(page, 2.5, 3);
    await use(page, "Look");
    await walkTo(page, -4, 3);
    await walkTo(page, 0, 6.5);
    await walkTo(page, 0, 11);
  });

  await test.step("room 2: a block to push", async () => {
    await walkTo(page, -6, 13.5);
    for (let i = 0; i < 6 && !(await state(page)).flags.includes("fort:block"); i++) {
      // Round the block to its west side, then push east.
      const block = (await state(page)).blocks[0]![0];
      await walkTo(page, block - 1.6, 14.5);
      await walkTo(page, block - 1.6, 17);
      await page.evaluate(() => window.__game!.steer({ x: 7, z: 17 }));
      for (let t = 0; t < 6 && !(await state(page)).flags.includes("fort:block"); t += 0.1) await advance(page, 0.1);
      await page.evaluate(() => window.__game!.steer(null));
    }
    expect((await state(page)).flags).toContain("fort:block");
    await walkTo(page, 0, 20);
    await advance(page, 1.4);
    await walkTo(page, 0, 28);
  });

  await test.step("room 3: a platform over the gap", () => ride(page, "there"));

  await test.step("room 4: two plates", async () => {
    await walkTo(page, 0, 50);
    await stepOn(page, 5.4, 61, "fort:low");
    await walkTo(page, 0, 51);
    await walkTo(page, -6, 49.7);
    await hopTo(page, -6, 52.4);
    await hopTo(page, -6, 56.7);
    await hopTo(page, -6, 61.2);
    expect((await state(page)).flags).toContain("fort:high");
    await walkTo(page, -2, 61.3);
    await advance(page, 1.4);
    await walkTo(page, 0, 63);
    await walkTo(page, 0, 67.5);
  });

  await test.step("room 5: the flag", async () => {
    await walkTo(page, 5, 67.6);
    await hopTo(page, 5, 70.4);
    await hopTo(page, 5, 74.9);
    await hopTo(page, 1.4, 77.8);
    await walkTo(page, 0.6, 78.2);
    await use(page, "Take the flag");
    const s = await state(page);
    expect([s.flagShown, s.goal]).toEqual([true, "Take the flag back to the pole in the first room"]);
  });

  await test.step("the run back", async () => {
    await walkTo(page, -3.6, 77);
    await walkTo(page, 0, 70);
    await walkTo(page, 0, 47);
    await ride(page, "back");
    await walkTo(page, 0, 7);
    await placeFlag(page);
  });

  expect((await state(page)).flags).not.toContain("whistle");
});

test("the flag stays with Tumble through a fall, a reload and a trip outside", async ({ page }) => {
  await openStory(page, { level: "fort", entry: "door", flags: CARRYING });
  expect((await state(page)).flagShown).toBe(true);

  await walkTo(page, 0, 32);
  await until(page, "the platform is away", (s) => s.movers[0]![2] > 40, 12);
  await page.evaluate(() => window.__game!.steer({ x: 0, z: 37 }));
  await until(page, "Tumble falls", (s) => s.feet[1] < -2, 5);
  await page.evaluate(() => window.__game!.steer(null));
  await until(page, "Tumble is back on safe ground", (s) => s.grounded && s.feet[1] > -0.2, 5);
  expect((await state(page)).flagShown).toBe(true);

  await walkTo(page, 0, -7.4);
  await arrive(page, "saltwick");
  expect(await state(page)).toMatchObject({ flagShown: true, goal: "Take the flag back to its pole in Bunting Fort" });
  await page.reload();
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForFunction(() => window.__game!.playing());
  await page.evaluate(() => window.__game!.freeze());
  expect(await state(page)).toMatchObject({ level: "saltwick", flagShown: true });
  await walkTo(page, -56, -16);
  await arrive(page, "fort");
  await placeFlag(page);
});

test("a nap keeps the flag, and nobody can take it", async ({ page }) => {
  test.setTimeout(60_000);
  await openStory(page, { level: "fort", entry: "door", flags: CARRYING, treats: 5 });
  // Standing next to a Grabbit until it wears Tumble out.
  await teleport(page, 3.5, 0.1, 20.5);
  await page.evaluate(() => window.__game!.give(0, 0));
  for (let t = 0; t < 90 && !(await state(page)).napping; t += 0.25) {
    const s = await state(page);
    const crab = s.grabbits[0]!.at;
    if (s.feet[2] < 8 || Math.hypot(crab[0] - s.feet[0], crab[2] - s.feet[2]) > 6) await teleport(page, crab[0], 0.1, crab[2] - 2);
    await advance(page, 0.25);
  }
  expect((await state(page)).napping).toBe(true);
  const s = await until(page, "awake again", (q) => !q.napping, 6);
  expect([s.flagShown, s.flags.includes("fort:taken"), s.flags.includes("fort:placed")]).toEqual([true, true, false]);
});

test("a placed flag keeps flying, and there is nothing left to do at the pole", async ({ page }) => {
  await openStory(page, { level: "fort", entry: "door", flags: [...CARRYING, "fort:placed", "bellRung"] });
  await walkTo(page, 2.5, 3);
  await advance(page, 0.1);
  expect(await state(page)).toMatchObject({ flagRaised: true, flagShown: false, offer: null });
});

/** Closes the page and comes back, as a player would. */
async function reopen(page: Page): Promise<void> {
  await page.reload();
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForFunction(() => window.__game!.playing());
  await page.evaluate(() => window.__game!.freeze());
}

test("the reward for the flag is counted once, even when leaving straight away", async ({ page }) => {
  await openStory(page, { level: "fort", entry: "door", flags: CARRYING, treats: 3 });
  await placeFlag(page);
  await reopen(page);
  expect((await state(page)).treats).toBe(15);
  await walkTo(page, 2.5, 3);
  await advance(page, 3);
  expect((await state(page)).treats).toBe(15);
});

test("treats that are only for show are not counted again", async ({ page }) => {
  await openStory(page, { level: "fort", entry: "door", flags: CARRYING });
  await placeFlag(page);
  await walkTo(page, 2.2, 5.5);
  await walkTo(page, 5.4, 5);
  await advance(page, 3);
  expect((await state(page)).treats).toBe(12);
});

for (const room of [
  { level: "fort", flags: ["fort:plate"], signal: "fort:block", from: [-6, 17], push: { x: 9, z: 17 }, axis: 0, stop: 2.95, bed: [4, 28] },
  { level: "belfry", flags: ["doorA"], signal: "blockB", from: [4.5, 11.4], push: { x: 4.5, z: 24 }, axis: 2, stop: 19.65, bed: [3, 28.5] },
] as const) {
  test(`a block left partway onto its plate never shuts Tumble in (${room.level})`, async ({ page }) => {
    await openStory(page, { level: room.level, entry: "door", flags: [...room.flags] });
    await teleport(page, room.from[0], 0.1, room.from[1]);
    await page.evaluate((to) => window.__game!.steer(to), room.push);
    await until(page, "the block touches the plate", (s) => s.blocks[0]![room.axis]! >= room.stop, 10);
    await page.evaluate(() => window.__game!.steer(null));
    await advance(page, 2);
    const s = await state(page);
    expect([s.doors[1], s.flags.includes(room.signal)]).toEqual([true, false]);
    await walkTo(page, 0, 19.5);
    await walkTo(page, 0, 27);
    await walkTo(page, room.bed[0], room.bed[1], 20, 0.8);
    await advance(page, 0.2);
    await reopen(page);
    expect(await state(page)).toMatchObject({ level: room.level, cushion: 1 });
    await walkTo(page, 0, 27);
    await walkTo(page, 0, 20); // Back out again.
  });
}

test("dashing through before the door shuts leaves it open for the way back", async ({ page }) => {
  await openStory(page, { level: "fort", entry: "door", flags: ["fort:plate"] });
  await teleport(page, 3.2, 0.1, 17.8);
  await advance(page, 2.5);
  await page.keyboard.down("Shift");
  await page.evaluate(() => window.__game!.steer({ x: 0, z: 29 }));
  await until(page, "the door is near", (s) => s.feet[2] > 22.5, 3);
  await page.keyboard.down("Space");
  await until(page, "Tumble is through", (s) => s.feet[2] > 27, 3);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await advance(page, 2);
  const s = await state(page);
  expect([s.doors[1], s.flags.includes("fort:block")]).toEqual([true, false]);
  await walkTo(page, 0, 20);
});
