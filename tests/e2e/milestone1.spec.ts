import { expect, test, type Page } from "@playwright/test";
import { advance, failOnProblems, nextFrame, open, state, teleport } from "./helpers";

failOnProblems();

test("starts, runs smoothly and responds to real key presses", async ({ page }) => {
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForTimeout(500);
  const before = await state(page);
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1000);
  await page.keyboard.up("KeyW");
  const after = await state(page);
  expect(after.feet[2] - before.feet[2]).toBeGreaterThan(3);
  if (!process.env.CI) expect(after.fps).toBeGreaterThan(50);
});

test("pauses and resumes", async ({ page }) => {
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForTimeout(200);
  await page.keyboard.press("KeyP");
  await expect(page.getByText("Paused")).toBeVisible();
  await page.getByRole("button", { name: "Keep playing" }).click();
  await expect(page.getByText("Paused")).toBeHidden();
  expect(await page.evaluate(() => window.__game!.playing())).toBe(true);
});

test("1 opens the pause menu and closes it again", async ({ page }) => {
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForFunction(() => document.pointerLockElement !== null);
  for (const key of ["Digit1", "Numpad1"]) {
    await page.keyboard.press(key);
    await expect(page.getByText("Paused")).toBeVisible();
    await page.waitForFunction(() => document.pointerLockElement === null);
    await page.keyboard.press(key);
    await expect(page.getByText("Paused")).toBeHidden();
    await page.waitForFunction(() => window.__game!.playing() && document.pointerLockElement !== null);
  }
});

test("a quick second press keeps the game going, even if the browser is slow to let go of the mouse", async ({ page }) => {
  await page.addInitScript(() => {
    // The browser gives the mouse back late, and reports that it was released later still.
    const ask = Element.prototype.requestPointerLock;
    let slow = false;
    Object.assign(window, { slowMouse: () => (slow = true) });
    Element.prototype.requestPointerLock = function () {
      return new Promise<void>((done, refused) => {
        setTimeout(() => ask.call(this).then(done, refused), slow ? 1500 : 0);
      });
    };
    let late = false;
    window.addEventListener(
      "pointerlockchange",
      (e) => {
        if (!slow || late || document.pointerLockElement) return;
        e.stopImmediatePropagation();
        setTimeout(() => {
          late = true;
          document.dispatchEvent(new Event("pointerlockchange", { bubbles: true }));
          late = false;
          document.body.dataset.released = "yes";
        }, 800);
      },
      true,
    );
  });
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForFunction(() => document.pointerLockElement !== null);
  await page.evaluate(() => (window as unknown as { slowMouse(): void }).slowMouse());
  await page.keyboard.press("Digit1");
  await page.waitForFunction(() => !window.__game!.playing());
  await page.keyboard.press("Digit1");
  await page.waitForFunction(() => window.__game!.playing() && !document.body.dataset.released);
  await page.waitForFunction(() => document.body.dataset.released === "yes");
  await page.waitForFunction(() => document.pointerLockElement !== null);
  expect(await page.evaluate(() => window.__game!.playing())).toBe(true);
  // Pausing again before the mouse is back must not leave it caught behind the menu.
  await page.keyboard.press("Digit1");
  await page.waitForFunction(() => !window.__game!.playing() && document.pointerLockElement === null);
  await page.keyboard.press("Digit1");
  await page.waitForFunction(() => window.__game!.playing());
  await page.keyboard.press("Digit1");
  await page.waitForFunction(() => !window.__game!.playing());
  await page.waitForTimeout(1700);
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
  await expect(page.getByText("Paused")).toBeVisible();
});

test("H swaps the list of controls for a small reminder, and back", async ({ page }) => {
  await open(page);
  const list = page.locator(".hints");
  const reminder = page.getByText("Press H for help");
  await expect(list).toBeVisible();
  await expect(reminder).toBeHidden();
  const full = (await list.boundingBox())!;
  await page.keyboard.press("h");
  await expect(list).toBeHidden();
  await expect(reminder).toBeVisible();
  const small = (await reminder.boundingBox())!;
  expect(small.x).toBeCloseTo(full.x, 0);
  expect(small.y + small.height).toBeCloseTo(full.y + full.height, 0);
  expect(small.width).toBeLessThan(full.width);
  await page.keyboard.press("h");
  await expect(list).toBeVisible();
  await expect(reminder).toBeHidden();
});

test("dash is twice as fast, then tired, then back to normal", async ({ page }) => {
  await open(page);
  await teleport(page, -6, 0.1, -30);
  await page.keyboard.down("KeyW");
  await advance(page, 0.6);
  expect((await state(page)).speed).toBeCloseTo(6, 0);
  await page.keyboard.down("ShiftLeft");
  await advance(page, 0.6);
  const dash = await state(page);
  expect(dash.stamina).toBe("dashing");
  expect(dash.speed).toBeCloseTo(12, 0);
  await page.keyboard.up("ShiftLeft");
  await advance(page, 0.4);
  const tired = await state(page);
  expect(tired.stamina).toBe("tired");
  expect(tired.speed).toBeCloseTo(3.6, 0);
  await advance(page, 2);
  const rested = await state(page);
  expect(rested.stamina).toBe("ready");
  expect(rested.speed).toBeCloseTo(6, 0);
});

test("a dash that ends in mid-air still leads to tired and back", async ({ page }) => {
  await open(page);
  await teleport(page, -6, 0.1, -30);
  await page.keyboard.down("KeyW");
  await page.keyboard.down("ShiftLeft");
  await advance(page, 0.5);
  await page.keyboard.down("Space");
  await advance(page, 0.2);
  expect((await state(page)).grounded).toBe(false);
  await page.keyboard.up("ShiftLeft");
  await page.keyboard.up("Space");
  await advance(page, 0.1);
  expect((await state(page)).stamina).toBe("tired");
  await advance(page, 2.5);
  const end = await state(page);
  expect(end.stamina).toBe("ready");
  expect(end.grounded).toBe(true);
});

test("jump height matches the design, and a short press jumps lower", async ({ page }) => {
  await open(page);
  const peak = async (hold: boolean) => {
    await teleport(page, 0, 0.1, -14);
    await advance(page, 0.2);
    const floor = (await state(page)).feet[1];
    await page.keyboard.down("Space");
    let top = 0;
    for (let i = 0; i < 30; i++) {
      await advance(page, 1 / 60);
      if (i === 2 && !hold) await page.keyboard.up("Space");
      top = Math.max(top, (await state(page)).feet[1] - floor);
    }
    await page.keyboard.up("Space");
    await advance(page, 0.6);
    return top;
  };
  const full = await peak(true);
  const short = await peak(false);
  expect(full).toBeGreaterThan(1.6);
  expect(full).toBeLessThan(2);
  expect(short).toBeLessThan(full * 0.75);
});

test("walks up and dashes over hills without bouncing, sticking or sinking", async ({ page }) => {
  await open(page);
  for (const dash of [false, true]) {
    await teleport(page, 16, 0.5, -3);
    await advance(page, 0.3);
    await page.keyboard.down("KeyW");
    if (dash) await page.keyboard.down("ShiftLeft");
    await advance(page, 0.2); // Get up to speed first.
    let airborne = 0;
    let highest = 0;
    for (let i = 0; i < (dash ? 24 : 50); i++) {
      await advance(page, 0.1);
      const s = await state(page);
      const ground = await page.evaluate(([x, z]) => window.__game!.groundAt(x!, z!), [s.feet[0], s.feet[2]]);
      expect(s.feet[1] - ground).toBeGreaterThan(-0.12);
      expect(s.speed).toBeGreaterThan(dash ? 1.5 : 4.5);
      if (!s.grounded) airborne++;
      highest = Math.max(highest, s.feet[1]);
    }
    await page.keyboard.up("KeyW");
    await page.keyboard.up("ShiftLeft");
    expect(airborne).toBe(0);
    expect(highest).toBeGreaterThan(3.5);
  }
});

test("walks up and down the steps and the ramp without jumping", async ({ page }) => {
  await open(page);
  await teleport(page, -12, 0.1, -5);
  await page.keyboard.down("KeyW");
  await advance(page, 1.7);
  await page.keyboard.up("KeyW");
  expect((await state(page)).feet[1]).toBeCloseTo(1.4, 1);
  await page.keyboard.down("KeyS");
  let airborne = 0;
  for (let i = 0; i < 18; i++) {
    await advance(page, 0.1);
    if (!(await state(page)).grounded) airborne++;
  }
  await page.keyboard.up("KeyS");
  expect((await state(page)).feet[1]).toBeCloseTo(0, 1);
  expect(airborne).toBe(0);

  await teleport(page, 10, 0.1, -14);
  await page.keyboard.down("KeyW");
  await advance(page, 1.75);
  await page.keyboard.up("KeyW");
  expect((await state(page)).feet[1]).toBeCloseTo(1.95, 1);
});

test("stays put on both moving platforms, sideways and up and down", async ({ page }) => {
  await open(page);
  for (const index of [0, 1]) {
    const top = 0.2;
    const at = (await state(page)).movers[index]!;
    await teleport(page, at[0] + 0.5, at[1] + top + 0.05, at[2] + 0.5);
    await advance(page, 0.3);
    const a = await state(page);
    const offset = a.feet.map((v, i) => v - a.movers[index]![i]!);
    for (let i = 0; i < 20; i++) {
      await advance(page, 0.5);
      const b = await state(page);
      expect(b.grounded).toBe(true);
      for (const axis of [0, 1, 2]) {
        expect(Math.abs(b.feet[axis]! - b.movers[index]![axis]! - offset[axis]!)).toBeLessThan(0.12);
      }
    }
  }
});

test("clears the jumping course, even while tired", async ({ page }) => {
  await open(page);
  await teleport(page, -12, 1.5, 4);
  await page.keyboard.down("KeyW");
  await page.keyboard.down("ShiftLeft");
  await advance(page, 0.1);
  await page.keyboard.up("ShiftLeft");
  await advance(page, 0.2);
  expect((await state(page)).stamina).toBe("tired");
  for (let i = 0; i < 60 && (await state(page)).feet[2] < 6.6; i++) await advance(page, 1 / 60);
  expect((await state(page)).stamina).toBe("tired");
  await page.keyboard.down("Space");
  await advance(page, 0.9);
  await page.keyboard.up("Space");
  await page.keyboard.up("KeyW");
  await advance(page, 0.2);
  const s = await state(page);
  expect(s.feet[1]).toBeCloseTo(2, 1);
  expect(s.feet[2]).toBeGreaterThan(9.4);
});

test("dashing into a wall in mid-air does not shoot the hero upwards", async ({ page }) => {
  await open(page);
  for (const run of [0.1, 0.2, 0.3, 0.4]) {
    // The big box at the end of the jumping course, from ground level.
    await teleport(page, -9, 0.1, 31, Math.PI / 2);
    await page.keyboard.down("Shift");
    await page.keyboard.down("KeyW");
    await advance(page, run);
    await page.keyboard.down("Space");
    let top = 0;
    for (let i = 0; i < 24; i++) {
      await advance(page, 0.05);
      top = Math.max(top, (await state(page)).feet[1]);
    }
    for (const key of ["Space", "KeyW", "Shift"]) await page.keyboard.up(key);
    expect(top).toBeLessThan(2.6);
  }
});

test("falling in the sea brings the hero back to dry land", async ({ page }) => {
  await open(page);
  await teleport(page, -36, 0.5, -5, -Math.PI / 2);
  await page.keyboard.down("KeyW");
  let lowest = 0;
  for (let i = 0; i < 30; i++) {
    await advance(page, 0.1);
    lowest = Math.min(lowest, (await state(page)).feet[1]);
    if (lowest < -3.5) break;
  }
  await page.keyboard.up("KeyW");
  await advance(page, 1.2);
  const s = await state(page);
  expect(lowest).toBeLessThan(-3);
  expect(s.feet[1]).toBeGreaterThan(-0.6);
  expect(s.grounded).toBe(true);
  expect(s.stamina).toBe("ready");
});

test("lock-on finds, switches and lets go of targets", async ({ page }) => {
  await open(page);
  await teleport(page, 0, 0.1, -6);
  await page.keyboard.press("KeyQ");
  await advance(page, 0.1);
  expect((await state(page)).locked).toBe(0);
  await page.keyboard.press("KeyX");
  await advance(page, 0.1);
  expect((await state(page)).locked).toBe(1);
  await page.keyboard.press("KeyZ");
  await advance(page, 0.1);
  expect((await state(page)).locked).toBe(0);

  // Strafing circles the target while facing it.
  await page.keyboard.down("KeyD");
  await advance(page, 1);
  await page.keyboard.up("KeyD");
  const s = await state(page);
  const facing = Math.atan2(0 - s.feet[0], 2 - s.feet[2]);
  expect(Math.abs(s.yaw - facing)).toBeLessThan(0.25);

  await page.keyboard.press("KeyQ");
  await advance(page, 0.1);
  expect((await state(page)).locked).toBeNull();

  await teleport(page, 0, 0.1, -6);
  await page.keyboard.press("KeyQ");
  await advance(page, 0.1);
  expect((await state(page)).locked).toBe(0);
  await teleport(page, 0, 0.5, -28);
  await advance(page, 0.1);
  expect((await state(page)).locked).toBeNull();
});

test("the camera never ends up behind a wall", async ({ page }) => {
  await open(page);
  const spots: [number, number, number][] = [
    [-24.75, 0.1, 7], // dead end of the alley
    [-24.75, 0.1, 2],
    [-12, 0.1, 14.2], // tight against a block
    [1.5, 0.1, 17],
    [7, 0.1, -4],
  ];
  for (const [x, y, z] of spots) {
    for (let i = 0; i < 8; i++) {
      await teleport(page, x, y, z, (i * Math.PI) / 4);
      await advance(page, 0.2);
      expect(await page.evaluate(() => window.__game!.cameraBlocked()), `at ${x},${z} view ${i}`).toBe(false);
    }
  }
});

// Two minutes of play in total, as four separate runs side by side.
for (const start of [42, 1234, 777, 90210])
test(`survives random play (run ${start})`, async ({ page }) => {
  await open(page);
  const keys = ["KeyW", "KeyA", "KeyS", "KeyD", "ShiftLeft", "Space", "KeyC", "KeyQ", "KeyF", "KeyV", "KeyE", "ArrowLeft", "ArrowRight"];
  let seed = start;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const down = new Set<string>();
  let stuck = 0;
  for (let i = 0; i < 120; i++) {
    const key = keys[Math.floor(random() * keys.length)]!;
    if (down.delete(key)) await page.keyboard.up(key);
    else {
      down.add(key);
      await page.keyboard.down(key);
    }
    await advance(page, 0.25);
    const s = await state(page);
    expect(s.feet.every(Number.isFinite)).toBe(true);
    expect(s.feet[1]).toBeGreaterThan(-8);
    const ground = await page.evaluate(([x, z]) => window.__game!.groundAt(x!, z!), [s.feet[0], s.feet[2]]);
    expect(s.feet[1] - ground, `under the ground at ${s.feet}`).toBeGreaterThan(-0.3);
    stuck = !s.grounded && Math.abs(s.velocity[1]) < 0.01 ? stuck + 1 : 0;
    expect(stuck, `stuck at ${s.feet}`).toBeLessThan(4);
  }
});

test("plays with a gamepad", async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      id: "Test pad (STANDARD GAMEPAD)",
      index: 0,
      connected: true,
      mapping: "standard",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { pad: typeof pad }).pad = pad;
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
  const set = (axes: number[], buttons: number[]) =>
    page.evaluate(
      ([a, b]) => {
        const { pad } = window as unknown as { pad: { axes: number[]; buttons: { pressed: boolean; value: number }[] } };
        pad.axes = a!;
        pad.buttons.forEach((button, i) => Object.assign(button, { pressed: b!.includes(i), value: b!.includes(i) ? 1 : 0 }));
      },
      [axes, buttons],
    );
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  await set([0, 0, 0, 0], [0]); // Start with the bottom button.
  await page.waitForFunction(() => window.__game!.playing());
  await set([0, -1, 0, 0], []);
  await page.waitForTimeout(500);
  await set([0, -1, 0, 0], [7]);
  await page.waitForTimeout(400);
  const s = await state(page);
  expect(s.stamina).toBe("dashing");
  expect(s.speed).toBeGreaterThan(10);
  await expect(page.getByText("Right trigger")).toBeVisible();
});

test("graphics can be changed while playing, and the choice is kept", async ({ page }) => {
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  const graphics = page.getByLabel("Graphics");
  const drawn: Record<string, number> = {};
  for (const choice of ["low", "high", "low"]) {
    await page.keyboard.press("KeyP");
    await graphics.selectOption(choice);
    await nextFrame(page);
    await page.getByRole("button", { name: "Keep playing" }).click();
    await nextFrame(page);
    const { reflections, grass } = await state(page);
    expect(reflections).toBe(choice === "high");
    drawn[choice] = grass;
  }
  expect(drawn["low"]).toBeGreaterThan(0);
  expect(drawn["high"]).toBeGreaterThan(2 * drawn["low"]!);
  await page.reload();
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  await page.keyboard.press("KeyP");
  await expect(graphics).toHaveValue("low");
});

test.describe("on a slow computer", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  /** Shows a frame only every 50 ms, so about 20 a second. */
  const slowDown = (page: Page) =>
    page.addInitScript(() => {
      const next = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) => window.setTimeout(() => next(draw), 50);
    });
  const start = async (page: Page) => {
    await page.goto("/?debug&level=arena");
    await page.waitForFunction(() => window.__game?.ready());
    await page.getByRole("button", { name: "Play" }).click();
  };
  const graphics = (page: Page) => page.evaluate(() => window.__game!.state().graphics);

  test("the game lowers the graphics once, says so, and leaves the player's own choice alone", async ({ page }) => {
    test.setTimeout(60_000);
    await slowDown(page);
    await start(page);
    expect(await graphics(page)).toBe("high");
    await expect(page.getByText("graphics are now Low")).toBeVisible({ timeout: 25_000 });
    expect(await graphics(page)).toBe("low");
    expect((await state(page)).reflections).toBe(false);

    await page.keyboard.press("KeyP");
    await expect(page.getByLabel("Graphics")).toHaveValue("low");
    await page.getByLabel("Graphics").selectOption("high");
    await page.reload();
    await start(page);
    await page.waitForTimeout(12_000);
    expect(await graphics(page)).toBe("high");
  });
});

test("holds 60 frames a second at 1080p", async ({ page }) => {
  test.skip(!!process.env.CI, "needs a graphics card");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(3000);
  const { fps, graphics } = await state(page);
  expect(graphics).toBe("high");
  expect(fps).toBeGreaterThan(57);
});
