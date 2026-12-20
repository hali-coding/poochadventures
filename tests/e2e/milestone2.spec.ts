import { expect, test, type Page } from "@playwright/test";
import { advance, failOnProblems, give, open, state, teleport, until } from "./helpers";

failOnProblems();

const EAST = Math.PI / 2;

/** Stands the hero just in front of the first Grabbit and bops until it is cheered up. */
async function bopUntilDizzy(page: Page): Promise<number> {
  for (let bops = 1; bops <= 12; bops++) {
    const { at } = (await state(page)).grabbits[0]!;
    await teleport(page, at[0] - 1.3, at[1] + 0.05, at[2], EAST);
    await page.keyboard.press("KeyF");
    await advance(page, 0.45);
    if ((await state(page)).grabbits[0]!.state === "dizzy") return bops;
  }
  throw new Error("The Grabbit never got dizzy");
}

test("three presses make a three-swing combo", async ({ page }) => {
  await open(page);
  const seen = new Set<number>();
  for (let i = 0; i < 24; i++) {
    if (i % 4 === 0) await page.keyboard.press("KeyF");
    await advance(page, 0.05);
    const { swing } = await state(page);
    if (swing !== null) seen.add(swing);
  }
  expect([...seen]).toEqual([0, 1, 2]);
});

test("bopping cheers a Grabbit up, and it becomes a friend", async ({ page }) => {
  await open(page);
  expect(await bopUntilDizzy(page)).toBeLessThanOrEqual(4);
  await until(page, "it says sorry", (s) => s.grabbits[0]!.state === "sorry");
  await expect(page.getByText("Sorry! I got greedy.")).toBeVisible();
  const before = (await state(page)).treats;
  await until(page, "it is friendly", (s) => s.grabbits[0]!.state === "friendly");
  await advance(page, 3);
  const after = await state(page);
  expect(after.grabbits[0]!.state).toBe("friendly");
  expect(after.health).toBe(after.maxHealth);
  expect(after.treats).toBeGreaterThanOrEqual(before);

  // Friends can't be locked on to.
  const { at } = after.grabbits[0]!;
  await teleport(page, at[0] - 3, 0.05, at[2], EAST);
  await page.keyboard.press("KeyQ");
  await advance(page, 0.1);
  expect((await state(page)).locked).toBeNull();
});

test("bopping a Grabbit that is already a friend makes it sad for a moment", async ({ page }) => {
  await open(page);
  await bopUntilDizzy(page);
  await until(page, "it is friendly", (s) => s.grabbits[0]!.state === "friendly");
  const before = await state(page);
  const { at } = before.grabbits[0]!;
  await teleport(page, at[0] - 1.3, at[1] + 0.05, at[2], EAST);
  await page.keyboard.press("KeyF");
  await advance(page, 0.45);
  expect((await state(page)).grabbits[0]!.state).toBe("sad");
  await expect(page.getByText("But we are friends!")).toBeVisible();
  const after = await until(page, "it forgives", (s) => s.grabbits[0]!.state === "friendly", 5);
  expect(after.health).toBe(before.health);
});

test("a Grabbit snatches treats, and bopping it gets them back", async ({ page }) => {
  await open(page);
  await give(page, 0, 5);
  await teleport(page, 18, 0.1, -17, EAST);
  const robbed = await until(page, "it snatches treats", (s) => s.grabbits[0]!.state === "flee");
  expect(robbed.treats).toBe(2);
  expect(robbed.grabbits[0]!.treats).toBe(3);
  expect(robbed.health).toBe(robbed.maxHealth);
  const { at } = robbed.grabbits[0]!;
  await teleport(page, at[0] - 1.3, 0.05, at[2], EAST);
  await page.keyboard.press("KeyF");
  await advance(page, 0.3);
  expect((await state(page)).grabbits[0]!.treats).toBe(0);
});

test("without treats it only pinches, with a safe moment afterwards", async ({ page }) => {
  await open(page);
  await teleport(page, 18, 0.1, -17, EAST);
  const hurt = await until(page, "it pinches", (s) => s.health < s.maxHealth);
  expect(hurt.health).toBe(hurt.maxHealth - 1);
  await advance(page, 1.2);
  expect((await state(page)).health).toBe(hurt.health);
});

test("blocking with the bedroll stops the lunge", async ({ page }) => {
  await open(page);
  await give(page, 0, 5);
  await teleport(page, 18, 0.1, -17, EAST);
  await page.keyboard.down("KeyV");
  await until(page, "it lunges", (s) => s.grabbits[0]!.state === "lunge");
  await until(page, "it bounces off", (s) => s.grabbits[0]!.state === "recover");
  const s = await state(page);
  expect(s.blocking).toBe(true);
  expect(s.treats).toBe(5);
  expect(s.health).toBe(s.maxHealth);
});

test("balls come from baskets, fly, bounce, settle and can be picked up again", async ({ page }) => {
  await open(page);
  await teleport(page, 4, 0.1, -13.2);
  await advance(page, 1);
  expect((await state(page)).balls).toBe(3);

  await teleport(page, 0, 0.1, -14);
  await page.keyboard.press("KeyE");
  await advance(page, 0.1);
  expect((await state(page)).balls).toBe(2);
  let highest = 0;
  for (let i = 0; i < 30; i++) {
    await advance(page, 0.1);
    const ball = (await state(page)).looseBalls[0]!;
    highest = Math.max(highest, ball[1]);
    expect(ball[1]).toBeGreaterThan(0);
  }
  expect(highest).toBeGreaterThan(1.5);
  const rest = (await state(page)).looseBalls[0]!;
  expect(rest[2]).toBeGreaterThan(-9);
  await teleport(page, rest[0], 0.1, rest[2]);
  await advance(page, 0.1);
  expect((await state(page)).balls).toBe(3);
});

const throwSpots: [string, number, number, number, number][] = [
  ["the start", 0, 0.1, -14, 0],
  ["the big hill", 16, 4.2, 14, 2],
  ["the steps", -12, 1.5, 4, 0],
  ["the ramp deck", 10, 2, -3, 3],
  ["the alley", -24.7, 0.1, 2, 0],
  ["the small hill", -20, 2.8, -20, 4],
  ["the nook", 26, 0.1, -17, EAST],
];
for (const [place, x, y, z, yaw] of throwSpots) {
  test(`balls never fall through the ground, thrown from ${place}`, async ({ page }) => {
    await open(page);
    await give(page, 3, 0);
    await teleport(page, x, y, z, yaw);
    await page.keyboard.down("KeyE");
    await advance(page, 1);
    expect((await state(page)).aiming).toBe(true);
    await page.keyboard.up("KeyE");
    for (let i = 0; i < 16; i++) {
      await advance(page, 0.25);
      for (const ball of (await state(page)).looseBalls) {
        const ground = await page.evaluate(([a, b]) => window.__game!.groundAt(a!, b!), [ball[0], ball[2]]);
        expect(ball[1] - ground, `thrown from ${x},${z}`).toBeGreaterThan(-0.1);
      }
    }
  });
}

for (const difficulty of ["relaxed", "adventurous"]) {
  test(`a thrown ball lets even a tired hero walk past unharmed (${difficulty})`, async ({ page }) => {
    await page.addInitScript((d) => localStorage.setItem("pooch-settings-v1", JSON.stringify({ difficulty: d })), difficulty);
    await open(page);
    await give(page, 1, 5);
    await teleport(page, 14.6, 0.1, -17, EAST);
    await page.keyboard.press("KeyQ");
    await advance(page, 0.1);
    expect((await state(page)).locked).toBe(3);
    await page.keyboard.press("KeyE");
    await until(page, "it goes for the ball", (s) => s.grabbits[0]!.state === "seekBall", 3);
    await page.keyboard.press("KeyQ");

    // A quick tap of dash makes the hero tired, then walk to the stash.
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ShiftLeft");
    await advance(page, 0.1);
    await page.keyboard.up("ShiftLeft");
    await advance(page, 0.1);
    expect((await state(page)).stamina).toBe("tired");
    const arrived = await until(page, "the hero reaches the stash", (s) => s.feet[0] > 27.5, 8);
    expect(arrived.health).toBe(arrived.maxHealth);
    expect(arrived.treats).toBeGreaterThanOrEqual(5);
  });
}

test("a distracted Grabbit hugs the ball, gives it back and goes home", async ({ page }) => {
  await open(page);
  await give(page, 1, 0);
  await teleport(page, 14.6, 0.1, -17, EAST);
  await page.keyboard.press("KeyQ");
  await advance(page, 0.1);
  await page.keyboard.press("KeyE");
  await until(page, "it hugs the ball", (s) => s.grabbits[0]!.state === "hugBall", 5);
  expect((await state(page)).looseBalls).toHaveLength(0);
  await teleport(page, 0, 0.1, -14);
  await until(page, "it lets go", (s) => s.grabbits[0]!.state === "return");
  expect((await state(page)).looseBalls).toHaveLength(1);
  // It may hear the same ball again later, but must always settle in the end.
  const settled = await until(page, "it is home again", (s) => s.grabbits[0]!.state === "idle", 60);
  expect(Math.hypot(settled.grabbits[0]!.at[0] - 23, settled.grabbits[0]!.at[2] + 17)).toBeLessThan(1.5);
});

test("running out of health means a nap on the last cushion, with treats kept", async ({ page }) => {
  await open(page);
  await teleport(page, 13, 0.1, -20);
  await advance(page, 0.2);
  await teleport(page, 18, 0.1, -17, EAST);
  const napping = await until(page, "the hero naps", (s) => s.napping, 60);
  expect(napping.health).toBe(0);
  const awake = await until(page, "the hero wakes", (s) => !s.napping, 5);
  expect(awake.health).toBe(awake.maxHealth);
  expect(awake.feet[0]).toBeCloseTo(13, 0);
  expect(awake.feet[2]).toBeCloseTo(-20, 0);
  expect(awake.grabbits[0]!.at[0]).toBeCloseTo(23, 0);
});

test("difficulty can be chosen at the start and changed while paused", async ({ page }) => {
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  expect((await state(page)).maxHealth).toBe(6);
  await page.getByRole("radio", { name: /Adventurous/ }).check();
  expect((await state(page)).maxHealth).toBe(4);
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForTimeout(200);
  await page.keyboard.press("KeyP");
  await page.getByRole("radio", { name: /Relaxed/ }).check();
  expect((await state(page)).maxHealth).toBe(6);
  expect((await state(page)).health).toBe(6);
});

test("the mouse bops and blocks", async ({ page }) => {
  await open(page);
  await page.mouse.move(640, 300);
  await page.mouse.down();
  await page.mouse.up();
  await advance(page, 0.1);
  expect((await state(page)).swing).toBe(0);
  await advance(page, 0.5);
  await page.mouse.down({ button: "right" });
  await advance(page, 0.1);
  expect((await state(page)).blocking).toBe(true);
  await page.mouse.up({ button: "right" });
  await advance(page, 0.1);
  expect((await state(page)).blocking).toBe(false);
});
