import { expect, test } from "@playwright/test";
import {
  advance, beatMayor, bopToFriend, enemy, enemyIs, failOnProblems, give, openStory, readOn, state, teleport, until, use, walkTo, type Save,
} from "./helpers";

failOnProblems();

const WITH_WHISTLE = ["met:crumb", "bridge", "doorA", "blockB", "key:belfryKey", "open:doorC", "whistle", "chest:whistle", "chimeD"];
const AT_THE_MAYOR = [...WITH_WHISTLE, "glassE", "blockE", "chimeE"];
const SALTWICK: Save = { level: "saltwick", flags: ["met:crumb"], treats: 5 };
const BELFRY: Save = { level: "belfry", entry: "door", flags: WITH_WHISTLE, treats: 5 };
const MAYOR: Save = { level: "belfry", entry: "door", flags: AT_THE_MAYOR, treats: 5 };
const MOTH = "huffmoth:hill";

test.describe("Huffmoth", () => {
  test("huffs the hero away without hurting", async ({ page }) => {
    await openStory(page, SALTWICK);
    await teleport(page, 26, 0.6, -12);
    await until(page, "it huffs", enemyIs(MOTH, "huff"), 12);
    const before = await state(page);
    const from = await enemy(page, MOTH);
    const gap = (at: number[]) => Math.hypot(at[0]! - from.at[0], at[2]! - from.at[2]);
    await advance(page, 0.7);
    const after = await state(page);
    expect(gap(after.feet) - gap(before.feet)).toBeGreaterThan(1.5);
    expect([after.health, after.treats]).toEqual([before.health, before.treats]);
  });

  test("a huff bounces back off the bedroll", async ({ page }) => {
    await openStory(page, SALTWICK);
    await teleport(page, 26, 0.6, -12);
    await until(page, "it has noticed", enemyIs(MOTH, "circle"), 8);
    await page.keyboard.down("v");
    await until(page, "it spins", enemyIs(MOTH, "stunned"), 12);
    await page.keyboard.up("v");
  });

  test("chases a tennis ball instead", async ({ page }) => {
    await openStory(page, SALTWICK);
    await teleport(page, 26, 0.6, -13.5);
    await give(page, 1, 0);
    await page.keyboard.press("e");
    await until(page, "it goes for the ball", enemyIs(MOTH, "seekBall"), 4);
    await until(page, "it gives up", (s) => !enemyIs(MOTH, "seekBall")(s), 12);
  });

  test("becomes a friend whose breeze reaches the ledge, and stays one after a reload", async ({ page }) => {
    await openStory(page, SALTWICK);
    // The ledge is out of reach before that, even with a dash and a jump.
    for (const z of [-9.5, -8.5]) {
      await teleport(page, 27, 0.6, z, Math.PI / 2);
      await page.keyboard.down("Shift");
      await page.evaluate((z) => window.__game!.steer({ x: 34, z }), z);
      await advance(page, 0.2);
      await page.keyboard.down("Space");
      for (let i = 0; i < 12; i++) {
        await advance(page, 0.1);
        expect((await state(page)).feet[1]).toBeLessThan(3.9);
      }
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
    }
    await teleport(page, 26, 0.6, -12);
    await bopToFriend(page, MOTH);
    await walkTo(page, 27, -9, 8);
    const before = (await state(page)).treats;
    await page.evaluate(() => window.__game!.steer({ x: 29.7, z: -9 }));
    await until(page, "lifted high enough", (s) => s.feet[1] > 4.4, 5);
    await walkTo(page, 33, -9, 4);
    await walkTo(page, 33, -8.2, 4);
    const s = await state(page);
    expect(s.feet[1]).toBeGreaterThan(4);
    expect(s.treats).toBeGreaterThan(before);

    await page.reload();
    await page.waitForFunction(() => window.__game?.ready());
    expect((await enemy(page, MOTH)).state).toBe("friendly");
  });
});

for (const { level, x, z, top } of [
  { level: "hill", x: 29.7, z: -9, top: [33, -9] },
  { level: "tower", x: 11.7, z: 58, top: [15, 58] },
] as const) {
  test(`the breeze by the ${level} lifts you onto its ledge`, async ({ page }) => {
    await openStory(page, { ...SALTWICK, flags: [`friend:saltwick:huffmoth:${level}`] });
    await page.evaluate(([x, z]) => window.__game!.teleport(x!, window.__game!.groundAt(x!, z!) + 0.1, z!, Math.PI / 2), [x, z]);
    const start = (await state(page)).feet[1];
    await until(page, "lifted", (s) => s.feet[1] > start + 4.4, 5);
    await walkTo(page, top[0], top[1], 4);
    await advance(page, 0.5);
    const s = await state(page);
    expect(s.grounded).toBe(true);
    expect(s.feet[1]).toBeGreaterThan(start + 3.8);
  });
}

test.describe("Snoozle", () => {
  test("sleeps through bops and stays in the way", async ({ page }) => {
    await openStory(page, BELFRY);
    await teleport(page, 0, 0.1, 62.5);
    await page.evaluate(() => window.__game!.steer({ x: 0, z: 75 }));
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("f");
      await advance(page, 0.5);
    }
    const s = await state(page);
    expect(enemyIs("snoozle:door", "asleep")(s)).toBe(true);
    expect(s.feet[2]).toBeLessThan(65);
    await expect(page.getByText("Try the Echo Whistle", { exact: false })).toBeVisible();
  });

  test("a ball lures it away for long enough to walk past", async ({ page }) => {
    await openStory(page, BELFRY);
    await teleport(page, 0, 0.1, 62.6, -Math.PI / 2);
    await give(page, 1, 5);
    await page.keyboard.press("e");
    await until(page, "it cuddles the ball", enemyIs("snoozle:door", "cuddle"), 10);
    await walkTo(page, 0, 64);
    await walkTo(page, 0, 70, 5);
    await until(page, "it goes back to sleep", enemyIs("snoozle:door", "asleep"), 25);
  });

  test("never lies down on somebody standing in the doorway", async ({ page }) => {
    await openStory(page, BELFRY);
    await teleport(page, 0, 0.1, 62.6, -Math.PI / 2);
    await give(page, 1, 5);
    await page.keyboard.press("e");
    await until(page, "it cuddles the ball", enemyIs("snoozle:door", "cuddle"), 10);
    await walkTo(page, 0, 64);
    await walkTo(page, 0, 65.5);
    await advance(page, 25);
    expect((await enemy(page, "snoozle:door")).state).toBe("return");
    await walkTo(page, 0, 70, 5);
  });

  test("its yawns are catching, but only make the hero tired", async ({ page }) => {
    await openStory(page, BELFRY);
    await teleport(page, 0, 0.1, 62.6);
    await page.keyboard.press("t");
    const before = await state(page);
    const s = await until(page, "tired", (q) => q.stamina === "tired", 12);
    expect([s.health, s.treats]).toEqual([before.health, before.treats]);
  });

  test("the one in Saltwick guards a nook that cannot be entered any other way", async ({ page }) => {
    await openStory(page, { ...SALTWICK, flags: WITH_WHISTLE });
    for (const [x, z] of [[22, 0], [17, 5.8], [27, 5.8], [22, 10.4]] as const) {
      await teleport(page, x, 0.5, z);
      await page.evaluate(() => window.__game!.steer({ x: 22, z: 6 }));
      await advance(page, 0.2);
      await page.keyboard.down("Space");
      await advance(page, 1.2);
      await page.keyboard.up("Space");
      const { feet } = await state(page);
      const inside = feet[0] > 19.2 && feet[0] < 24.8 && feet[2] > 3.4 && feet[2] < 8;
      expect(inside, `got in from ${x}, ${z}`).toBe(false);
    }
    await teleport(page, 22, 0.5, -0.5);
    await page.keyboard.press("t");
    await bopToFriend(page, "snoozle:nook");
    await advance(page, 4);
    await walkTo(page, 22, 1.5);
    await walkTo(page, 22, 7, 5);
  });
});

test.describe("Mayor Bongwell", () => {
  test("his bubble bounces bops, and the bell has to wait", async ({ page }) => {
    await openStory(page, MAYOR);
    await teleport(page, 0, 0.1, 94.3);
    await advance(page, 0.1);
    await readOn(page);
    await advance(page, 0.1);
    expect((await state(page)).offer).toBeNull();
    await until(page, "he is strutting", enemyIs("bongwell", "strut"), 6);
    const { at } = await enemy(page, "bongwell");
    await teleport(page, at[0], 0.1, at[2] - 2);
    await page.keyboard.press("f");
    await advance(page, 0.4);
    const s = await state(page);
    expect(Math.hypot(s.feet[0] - at[0], s.feet[2] - at[2])).toBeGreaterThan(2.1);
    expect(s.enemies.find((e) => e.id === "bongwell")!.phase).toBe(0);
  });

  test("a ball tempts him into showing off", async ({ page }) => {
    await openStory(page, MAYOR);
    await teleport(page, -3, 0.1, 85.5);
    await advance(page, 0.1);
    await readOn(page);
    await give(page, 1, 5);
    await page.keyboard.press("e");
    await until(page, "he balances the ball", enemyIs("bongwell", "juggle"), 10);
  });

  test("a ring of noise can be blocked or jumped, and hurts otherwise", async ({ page }) => {
    await openStory(page, MAYOR);
    const results: number[] = [];
    for (const way of ["stand", "block", "jump"]) {
      await teleport(page, 0, 0.1, 80);
      await until(page, "he waits", enemyIs("bongwell", "waiting"), 8);
      await advance(page, 2);
      await teleport(page, 0, 0.1, 85.5);
      await advance(page, 0.1);
      await readOn(page);
      await until(page, "he is about to", enemyIs("bongwell", "ringUp"), 8);
      const before = (await state(page)).health;
      if (way === "block") await page.keyboard.down("v");
      await until(page, "the ring", enemyIs("bongwell", "ring"), 3);
      const s = await state(page);
      const { at } = await enemy(page, "bongwell");
      const gap = Math.hypot(at[0] - s.feet[0], at[2] - s.feet[2]);
      await advance(page, Math.max(0, (gap - 1) / 6 - 0.25));
      if (way === "jump") await page.keyboard.down("Space");
      await advance(page, 0.6);
      await page.keyboard.up("Space");
      await page.keyboard.up("v");
      results.push(before - (await state(page)).health);
    }
    expect(results).toEqual([1, 0, 0]);
  });

  test("a nap keeps the phases already won", async ({ page }) => {
    await openStory(page, { ...MAYOR, cushion: 4 });
    await teleport(page, 0, 0.1, 85.5);
    await advance(page, 0.1);
    await readOn(page);
    for (let t = 0; t < 40 && (await enemy(page, "bongwell")).phase === 0; t += 0.1) {
      const s = await state(page);
      const mayor = s.enemies.find((e) => e.id === "bongwell")!;
      if (mayor.state === "sing") await page.keyboard.press("t");
      if (mayor.state === "offkey") {
        await teleport(page, mayor.at[0], 0.1, mayor.at[2] - 2);
        await page.keyboard.press("f");
        await advance(page, 0.4);
      }
      await advance(page, 0.1);
    }
    expect((await enemy(page, "bongwell")).phase).toBe(1);
    // Stand still until it all gets too much.
    for (let t = 0; t < 120 && !(await state(page)).napping; t += 0.25) {
      if ((await state(page)).feet[2] < 85) await teleport(page, 0, 0.1, 85.5);
      await advance(page, 0.25);
    }
    expect((await state(page)).napping).toBe(true);
    const s = await until(page, "awake again", (q) => !q.napping, 6);
    expect(s.feet[2]).toBeLessThan(82);
    expect(s.enemies.find((e) => e.id === "bongwell")).toMatchObject({ phase: 1, state: "waiting" });
  });

  test("is already a friend in games finished before he moved in", async ({ page }) => {
    await openStory(page, { ...MAYOR, flags: [...AT_THE_MAYOR, "bellRung"] });
    expect((await enemy(page, "bongwell")).state).toBe("friendly");
    await teleport(page, 0, 0.1, 94.3);
    await advance(page, 0.1);
    await use(page, "Ring the bell");
  });

  test("gives in, says sorry and lets you ring the bell", async ({ page }) => {
    test.setTimeout(60_000);
    await openStory(page, MAYOR);
    await teleport(page, 0, 0.1, 84.8);
    await beatMayor(page);
    expect((await state(page)).flags).toContain("friend:belfry:bongwell");
    await walkTo(page, 0, 91);
    await walkTo(page, 0, 94.6);
    await use(page, "Ring the bell");
    await expect(page.getByText("You did it!")).toBeVisible();
  });
});
