import { expect, test, type Page } from "@playwright/test";
import { nextFrame, state, type Save } from "./helpers";

// These tests run in real time, because the menus do nothing while `freeze` is on.

const SAVE = "pooch-save-v1";
const FLAGS = ["met:crumb", "bridge", "doorA", "blockB", "key:belfryKey", "open:doorC", "whistle", "chest:whistle", "chimeD"];
const MID_ADVENTURE: Save = { level: "belfry", entry: "door", flags: FLAGS, treats: 9, keys: 1 };

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const askToRestart = (page: Page) => button(page, "Start a new game");
const yes = (page: Page) => button(page, "Yes, start again");
const no = (page: Page) => button(page, "No, keep my game");
const saved = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), SAVE);
const playing = (page: Page) => page.waitForFunction(() => window.__game!.ready() && window.__game!.playing());

async function start(page: Page, save: Save, balls = 0): Promise<void> {
  const { level, entry = null, cushion = null, flags = [], keys = 0, treats = 0 } = save;
  const json = JSON.stringify({ version: 1, balls, treats, keys, flags, place: { level, entry, cushion } });
  await page.addInitScript(([key, s]) => localStorage.getItem(key!) ?? localStorage.setItem(key!, s!), [SAVE, json]);
  await page.goto("/?debug");
  await page.waitForFunction(() => window.__game?.ready());
}

async function pause(page: Page): Promise<void> {
  await page.keyboard.press("p");
  await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();
}

async function restart(page: Page): Promise<void> {
  await askToRestart(page).click();
  await yes(page).click();
  await playing(page);
}

/** What the player would lose. */
async function belongings(page: Page) {
  const { level, treats, keys, balls, flags, feet } = await state(page);
  return { level, treats, keys, balls, flags, feet };
}

async function expectFreshGame(page: Page): Promise<void> {
  const s = await state(page);
  expect([s.level, s.treats, s.keys, s.balls, s.flags, s.talking, s.napping]).toEqual(["saltwick", 0, 0, 0, [], false, false]);
  expect(s.health).toBe(s.maxHealth);
}

async function expectClearScreen(page: Page): Promise<void> {
  await expect(page.locator(".dialogue")).toBeHidden();
  await expect(page.locator(".fade")).not.toHaveClass(/\bon\b/);
  await expect(page.locator(".fade")).toHaveCSS("opacity", "0");
  await expect(page.locator(".panel-wrap")).toBeHidden();
}

async function expectHeroWalks(page: Page): Promise<void> {
  const before = (await state(page)).feet;
  await page.keyboard.down("KeyW");
  await page.waitForFunction(([x, z]) => {
    const { feet } = window.__game!.state();
    return Math.hypot(feet[0] - x!, feet[2] - z!) > 1.5;
  }, [before[0], before[2]], { timeout: 4000 });
  await page.keyboard.up("KeyW");
}

const [BOTTOM, START, RIGHT] = [0, 9, 15];

/** Plugs in a pretend gamepad. */
async function plugIn(page: Page) {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { id: "Test pad (STANDARD GAMEPAD)", index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons };
    (window as unknown as { pad: typeof pad }).pad = pad;
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
  type Pad = { pad: { axes: number[]; buttons: object[] } };
  const tap = async (b: number) => {
    await nextFrame(page);
    for (const value of [1, 0]) {
      await page.evaluate(([b, v]) => Object.assign((window as unknown as Pad).pad.buttons[b!]!, { pressed: v === 1, value: v }), [b, value]);
      await page.waitForTimeout(90);
      await nextFrame(page);
    }
  };
  const pushStick = async (x: number) => {
    for (const value of [x, 0]) {
      await page.evaluate((v) => void ((window as unknown as Pad).pad.axes[0] = v), value);
      await page.waitForTimeout(90);
      await nextFrame(page);
    }
  };
  const hold = (x: number) => page.evaluate((v) => void ((window as unknown as Pad).pad.axes[0] = v), x);
  return { tap, pushStick, hold };
}

test("the pause menu can start a new game, but asks first", async ({ page }) => {
  await start(page, MID_ADVENTURE, 2);
  await button(page, "Continue").click();
  await playing(page);
  await pause(page);
  const before = await belongings(page);
  const savedBefore = await saved(page);
  expect(before).toMatchObject({ level: "belfry", treats: 9, keys: 1, balls: 2 });
  expect(before.flags).toContain("whistle");

  await askToRestart(page).click();
  await expect(page.getByRole("heading", { name: "Start a new game?" })).toBeVisible();
  await expect(no(page)).toBeFocused();
  await no(page).click();
  await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();
  await expect(button(page, "Keep playing")).toBeVisible();
  await expect(page.getByText("Camera speed")).toBeVisible();
  expect(await page.evaluate(() => window.__game!.playing())).toBe(false);
  expect(await belongings(page)).toEqual(before);
  expect(await saved(page)).toEqual(savedBefore);

  await restart(page);
  await expectFreshGame(page);
  await expectClearScreen(page);
  const fresh = { version: 1, balls: 0, treats: 0, keys: 0, flags: [], place: { level: "saltwick", entry: null, cushion: null } };
  expect(await saved(page)).toEqual(fresh);

  await page.reload();
  await page.waitForFunction(() => window.__game?.ready());
  await button(page, "Continue").click();
  await playing(page);
  await expectFreshGame(page);
});

test("after saying no, the game carries on", async ({ page }) => {
  await start(page, MID_ADVENTURE);
  await button(page, "Continue").click();
  await playing(page);
  await pause(page);
  await askToRestart(page).click();
  await no(page).click();
  await button(page, "Keep playing").click();
  await playing(page);
  expect(await belongings(page)).toMatchObject({ level: "belfry", treats: 9, flags: FLAGS });
  await expectHeroWalks(page);
});

test("a double click doesn't wipe the game", async ({ page }) => {
  await start(page, MID_ADVENTURE);
  for (const where of ["title", "pause"]) {
    if (where === "pause") {
      await button(page, "Continue").click();
      await playing(page);
      await pause(page);
    }
    const before = await belongings(page);
    const savedBefore = await saved(page);
    // At one spot, as a real double click: the buttons may change under the mouse.
    const box = (await askToRestart(page).boundingBox())!;
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(300);
    expect(await belongings(page), where).toEqual(before);
    expect(await saved(page), where).toEqual(savedBefore);
    expect(await page.evaluate(() => window.__game!.playing())).toBe(false);
    if (await no(page).isVisible()) await no(page).click();
  }
});

test("restarting in the middle of a conversation closes it", async ({ page }) => {
  await start(page, { level: "saltwick", treats: 3 });
  await button(page, "Continue").click();
  await playing(page);
  await page.evaluate(() => window.__game!.teleport(6.8, window.__game!.groundAt(6.8, -22.5) + 0.1, -22.5, 0.9));
  await expect(page.getByText("Talk", { exact: false }).first()).toBeVisible();
  await page.waitForFunction(() => window.__game!.state().offer === "Talk");
  await page.keyboard.press("e");
  await expect(page.locator(".dialogue")).toBeVisible();
  await pause(page);
  await restart(page);
  await expectFreshGame(page);
  await expectClearScreen(page);
  await expectHeroWalks(page);
});

test("restarting while the screen is dark for a nap brings the picture back", async ({ page }) => {
  await start(page, { level: "belfry", entry: "door", cushion: 4, flags: [...FLAGS, "glassE", "blockE", "chimeE"], treats: 5 });
  await button(page, "Continue").click();
  await playing(page);
  // In one go, because the screen is only dark for a moment before Tumble wakes.
  const dark = await page.evaluate(() => {
    const g = window.__game!;
    const key = (code: string) => ["keydown", "keyup"].forEach((type) => window.dispatchEvent(new KeyboardEvent(type, { code })));
    const fade = document.querySelector(".fade")!;
    for (let t = 0; t < 120 && !fade.classList.contains("on"); t += 0.05) {
      const s = g.state();
      if (s.talking) key("KeyE");
      // Stand in front of the Mayor until it all gets too much.
      else if (!s.napping && s.feet[2] < 85) g.teleport(0, 0.1, 85.5);
      g.advance(0.05);
    }
    key("KeyP");
    return fade.classList.contains("on") && g.state().napping;
  });
  expect(dark).toBe(true);
  await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();
  await expect(page.locator(".fade")).toHaveClass(/\bon\b/);
  await restart(page);
  await expectFreshGame(page);
  await expectClearScreen(page);
  await expectHeroWalks(page);
});

test("the chosen difficulty is kept for the new game", async ({ page }) => {
  await start(page, MID_ADVENTURE);
  await page.getByText("Adventurous", { exact: true }).click();
  await button(page, "Continue").click();
  await playing(page);
  const { maxHealth } = await state(page);
  expect(maxHealth).toBe(4);
  await pause(page);
  await restart(page);
  await expectFreshGame(page);
  expect((await state(page)).maxHealth).toBe(maxHealth);
  await pause(page);
  await expect(page.getByRole("radio", { name: "Adventurous" })).toBeChecked();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("pooch-settings-v1")!).difficulty)).toBe("adventurous");
});

test("a gamepad can start a new game, and a hasty second press is safe", async ({ page }) => {
  const { tap, pushStick } = await plugIn(page);
  await start(page, MID_ADVENTURE);
  await tap(BOTTOM);
  await playing(page);
  await tap(START);
  await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();

  await tap(RIGHT);
  await expect(askToRestart(page)).toBeFocused();
  await tap(BOTTOM);
  await expect(no(page)).toBeFocused();
  await tap(BOTTOM);
  await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();
  expect(await belongings(page)).toMatchObject({ level: "belfry", treats: 9, flags: FLAGS });

  await pushStick(1);
  await expect(askToRestart(page)).toBeFocused();
  await tap(BOTTOM);
  await pushStick(-1);
  await expect(yes(page)).toBeFocused();
  await tap(BOTTOM);
  await playing(page);
  await expectFreshGame(page);
  await expectClearScreen(page);
});

test("the practice paddock has no adventure to restart", async ({ page }) => {
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  await button(page, "Play").click();
  await playing(page);
  await pause(page);
  await expect(button(page, "Keep playing")).toBeVisible();
  await expect(askToRestart(page)).toBeHidden();
});

test("a gamepad touched after the keyboard doesn't say yes by itself", async ({ page }) => {
  const { tap } = await plugIn(page);
  await start(page, MID_ADVENTURE);
  await askToRestart(page).focus();
  await page.keyboard.press("Space");
  await expect(no(page)).toBeFocused();
  await tap(RIGHT);
  await expect(yes(page)).toBeFocused();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__game!.playing())).toBe(false);
  expect((await saved(page)).treats).toBe(9);
});

test("a gamepad player can see the chosen button, even after using the mouse", async ({ page }) => {
  const { tap } = await plugIn(page);
  await start(page, MID_ADVENTURE);
  await askToRestart(page).click();
  await tap(RIGHT);
  await expect(yes(page)).toBeFocused();
  await expect(yes(page)).toHaveCSS("outline-style", "solid");
});

test("pausing while running sideways keeps the main button chosen", async ({ page }) => {
  const { tap, hold } = await plugIn(page);
  await start(page, MID_ADVENTURE);
  await tap(BOTTOM);
  await playing(page);
  await hold(1);
  await page.waitForTimeout(100);
  await tap(START);
  await expect(button(page, "Keep playing")).toBeFocused();
  await hold(0);
  await page.waitForTimeout(90);
  await hold(1);
  await expect(askToRestart(page)).toBeFocused();
});

test("Escape on the question means no", async ({ page }) => {
  await start(page, MID_ADVENTURE);
  await askToRestart(page).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Welcome back!")).toBeVisible();
  expect(await page.evaluate(() => window.__game!.playing())).toBe(false);
  expect((await saved(page)).treats).toBe(9);
});

test("a new game waits if the player switched tabs while it loaded", async ({ page }) => {
  await start(page, MID_ADVENTURE);
  await askToRestart(page).click();
  await page.evaluate(() => Object.defineProperty(document, "hidden", { get: () => true }));
  await yes(page).click();
  await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();
  await expectFreshGame(page);
});
