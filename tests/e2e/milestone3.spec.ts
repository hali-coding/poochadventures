import { expect, test } from "@playwright/test";
import { nextFrame, advance, arrive, beatMayor, bopToFriend, failOnProblems, hopTo, openStory, state, teleport, until, use, walkTo, type Save } from "./helpers";

failOnProblems();

type Spot3 = [number, number, number];

const BEFORE_WHISTLE = ["met:crumb", "bridge", "doorA", "blockB", "key:belfryKey", "open:doorC"];
const WITH_WHISTLE = [...BEFORE_WHISTLE, "whistle", "chest:whistle"];

for (const difficulty of ["Relaxed", "Adventurous"] as const) test(`the whole adventure can be played from start to finish, on foot (${difficulty})`, async ({ page }) => {
  test.setTimeout(180_000); // Quick on a desktop, but GitHub's computers are far slower.
  await openStory(page, undefined, difficulty);

  await test.step("village", async () => {
    await walkTo(page, 0, -30);
    await walkTo(page, 6.8, -22.5);
    await use(page, "Talk");
    expect((await state(page)).goal).toContain("Nettie");
    await walkTo(page, 1, -14);
    await walkTo(page, -3.8, 6.4);
    await use(page, "Talk");
    expect((await state(page)).flags).toContain("bridge");
  });

  await test.step("crossing", async () => {
    await walkTo(page, 0, 11.5);
    await hopTo(page, 0, 15.2);
    await until(page, "the platform is close", (s) => s.movers[0]![1] > -0.3 && s.movers[0]![2] < 19, 20);
    await walkTo(page, 0, 18.4, 3, 0.8);
    await until(page, "the platform is across", (s) => s.movers[0]![2] > 28.6, 15);
    expect((await state(page)).feet[2]).toBeGreaterThan(27);
    await walkTo(page, 0, 30.4, 3);
    await hopTo(page, 0, 34);
    await walkTo(page, 0, 55.5);
    await arrive(page, "belfry");
  });

  await test.step("room 1: a plate that stays down", async () => {
    await walkTo(page, -4, 3);
    await walkTo(page, 0, 6.5);
    expect((await state(page)).doors[0]).toBe(true);
    await walkTo(page, 0, 10.5);
  });

  await test.step("room 2: a block to push", async () => {
    await walkTo(page, 4.5, 11.4);
    await page.evaluate(() => window.__game!.steer({ x: 4.5, z: 24 }));
    await until(page, "the block is on the plate", (s) => s.flags.includes("blockB"), 15);
    await page.evaluate(() => window.__game!.steer(null));
    await walkTo(page, 0, 18);
    await walkTo(page, 0, 27);
  });

  await test.step("room 3: a key up some steps", async () => {
    await walkTo(page, -6, 27.2);
    await hopTo(page, -6, 30);
    await hopTo(page, -6, 34.2);
    await hopTo(page, -6, 38.4);
    expect((await state(page)).keys).toBe(1);
    await walkTo(page, -2, 38.8);
    // The Grabbit in this room may knock Tumble back a few times on the way.
    for (let i = 0; i < 8 && (await state(page)).offer !== "Unlock"; i++) {
      await walkTo(page, 0, 40.5);
      await advance(page, 0.1);
    }
    await use(page, "Unlock");
    await advance(page, 1.4);
    expect((await state(page)).keys).toBe(0);
    await walkTo(page, 0, 45);
  });

  await test.step("room 4: the Echo Whistle and a sleeping platform", async () => {
    await walkTo(page, -2.4, 46.5);
    await use(page, "Open");
    await page.keyboard.press("t");
    await advance(page, 0.1);
    expect((await state(page)).flags).toContain("chimeD");
    await walkTo(page, 0, 49);
    await until(page, "the platform is near", (s) => s.movers[0]![1] > -0.5 && s.movers[0]![2] < 52.2, 20);
    await walkTo(page, 0, 51.8, 3, 0.8);
    await until(page, "the platform is across", (s) => s.movers[0]![2] > 58.3, 12);
    await walkTo(page, 0, 62.5);
    await page.keyboard.press("t");
    await bopToFriend(page, "snoozle:door");
    await until(page, "it has moved aside", (s) => s.enemies.find((e) => e.id === "snoozle:door")!.at[0] > 3.5, 8);
    await walkTo(page, 0, 67.3);
  });

  await test.step("room 5: everything together", async () => {
    await page.keyboard.press("t");
    await advance(page, 0.1);
    expect((await state(page)).flags).toEqual(expect.arrayContaining(["glassE"]));
    await walkTo(page, -5.6, 67.3);
    await page.evaluate(() => window.__game!.steer({ x: -5.6, z: 82 }));
    await until(page, "the block is on the plate", (s) => s.flags.includes("blockE"), 15);
    await walkTo(page, -5.6, 67.4);
    await walkTo(page, 0, 67.4);
    await walkTo(page, 2, 75);
    await advance(page, 1);
    await page.keyboard.press("t");
    await walkTo(page, 0, 80);
    await advance(page, 1.4);
  });

  await test.step("the Mayor", async () => {
    expect((await state(page)).goal).toContain("Mayor");
    const naps = await beatMayor(page);
    expect(naps, "a careful player should not need many naps").toBeLessThan(2);
    await walkTo(page, 0, 91);
    await walkTo(page, 0, 94.6);
    await use(page, "Ring the bell");
  });

  await expect(page.getByText("You did it!")).toBeVisible();
  expect((await state(page)).goal).toContain("rings again");
  await page.getByRole("button", { name: "Keep exploring" }).click();
  await walkTo(page, 0, 84.5);
  // The settings come back in the pause menu after the ending.
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByText("Adventurous")).toBeVisible();
});

test("a saved game comes back after closing the page", async ({ page }) => {
  await openStory(page, { level: "belfry", entry: "door", flags: ["bridge"] });
  await walkTo(page, -4, 3);
  await walkTo(page, 0, 6.5);
  await walkTo(page, 0, 12);
  await walkTo(page, -6, 12); // A treat
  const before = await state(page);
  expect(before.treats).toBe(1);
  await page.keyboard.press("p"); // Frozen, so this is only read by leaving the page.
  await page.reload();
  await page.waitForFunction(() => window.__game?.ready());
  await expect(page.getByText("Welcome back!")).toBeVisible();
  const after = await state(page);
  expect([after.level, after.treats, after.doors[0]]).toEqual(["belfry", 1, true]);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.evaluate(() => window.__game!.freeze());
  await teleport(page, -6, 0.1, 12);
  await advance(page, 0.5);
  expect((await state(page)).treats, "a treat can only be found once").toBe(1);
});

test("starting a new game asks first", async ({ page }) => {
  await page.addInitScript(() => {
    const place = { level: "belfry", entry: "door", cushion: null };
    localStorage.setItem("pooch-save-v1", JSON.stringify({ version: 1, balls: 0, treats: 9, keys: 0, flags: ["bridge"], place }));
  });
  await page.goto("/?debug");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Start a new game" }).click();
  expect((await state(page)).treats).toBe(9);
  await page.getByRole("button", { name: "Yes, start again" }).click();
  await page.waitForFunction(() => window.__game!.playing());
  const s = await state(page);
  expect([s.level, s.treats, s.flags]).toEqual(["saltwick", 0, []]);
});

test("a damaged save starts a fresh game instead of breaking", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("pooch-save-v1", "{oops"));
  await openStory(page);
  expect((await state(page)).level).toBe("saltwick");
});

test("walking through the doorway works in normal play, both ways", async ({ page }) => {
  await page.addInitScript(() => {
    const place = { level: "saltwick", entry: "belfryDoor", cushion: null };
    localStorage.getItem("pooch-save-v1") ??
      localStorage.setItem("pooch-save-v1", JSON.stringify({ version: 1, balls: 0, treats: 0, keys: 0, flags: ["bridge"], place }));
  });
  await page.goto("/?debug");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.keyboard.down("KeyS"); // Arrives facing away from the door.
  await arrive(page, "belfry");
  await page.waitForTimeout(700);
  await page.keyboard.up("KeyS");
  await arrive(page, "saltwick");
  expect(await page.evaluate(() => window.__game!.playing())).toBe(true);
});

test("the mouse is captured again after the browser refuses", async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.requestPointerLock;
    const w = window as unknown as { refuse: number };
    w.refuse = 2;
    HTMLCanvasElement.prototype.requestPointerLock = function (...args) {
      if (w.refuse-- > 0) return Promise.reject(new DOMException("Refused", "SecurityError"));
      return real.apply(this, args);
    };
  });
  const captured = () => page.waitForFunction(() => document.pointerLockElement !== null, null, { timeout: 4000 });
  await page.goto("/?debug&level=arena");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
  await captured(); // By itself, after a moment.
  expect(await page.evaluate(() => window.__game!.playing())).toBe(true);

  // Refused for so long that it stops asking: a click in the game brings it back.
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForFunction(() => !window.__game!.playing());
  await page.evaluate(() => ((window as unknown as { refuse: number }).refuse = 99));
  await page.getByRole("button", { name: "Keep playing" }).click();
  await page.waitForTimeout(2600);
  expect(await page.evaluate(() => [window.__game!.playing(), document.pointerLockElement])).toEqual([true, null]);
  await page.evaluate(() => ((window as unknown as { refuse: number }).refuse = 0));
  await page.mouse.click(900, 400);
  await captured();
  expect(await page.evaluate(() => window.__game!.playing())).toBe(true);
});

test("the whistle does nothing until it is found, and the big door needs its key", async ({ page }) => {
  await openStory(page, { level: "belfry", entry: "door", flags: ["doorA", "blockB"] });
  await teleport(page, 0, 0.1, 40.5);
  await page.keyboard.press("t");
  await advance(page, 0.2);
  await use(page, "Unlock");
  const s = await state(page);
  expect(s.flags).toEqual(["doorA", "blockB"]);
  expect(s.doors).toEqual([true, true, false, false]);
});

test("standing on a block's plate opens the door only for as long as you stand there", async ({ page }) => {
  await openStory(page, { level: "belfry", entry: "door", flags: ["doorA"] });
  await teleport(page, 4.5, 0.1, 20.5);
  await advance(page, 0.2);
  expect((await state(page)).doors[1]).toBe(true);
  await walkTo(page, 1, 20.5);
  expect((await state(page)).doors[1]).toBe(false);
});

test("pushing a block is steady from an off-centre start, and steering away lets go", async ({ page }) => {
  await openStory(page, { level: "belfry", entry: "door", flags: ["doorA"] });
  for (const x of [3.9, 5.1]) {
    await teleport(page, x, 0.1, (await state(page)).blocks[0]![2] - 2);
    await page.evaluate(() => window.__game!.steer({ x: 4.5, z: 60 }));
    await until(page, "reached the block", (s) => s.speed < 3 && s.speed > 1, 3);
    await advance(page, 0.5);
    for (let i = 0; i < 10; i++) {
      await advance(page, 0.1);
      const s = await state(page);
      expect(Math.abs(s.feet[0] - 4.5)).toBeLessThan(0.15);
      expect(s.speed).toBeGreaterThan(1.6);
      expect(s.speed).toBeLessThan(2.6);
    }
    const before = (await state(page)).blocks[0]!;
    await page.evaluate((z) => window.__game!.steer({ x: 0, z }), (await state(page)).feet[2]);
    await advance(page, 0.8);
    const after = await state(page);
    expect(Math.abs(after.blocks[0]![2] - before[2])).toBeLessThan(0.05);
    expect(after.feet[0]).toBeLessThan(2);
  }
});

test("a Grabbit nearby does not stop you from using a door", async ({ page }) => {
  await openStory(page, { level: "belfry", entry: "door", flags: ["doorA", "blockB"], keys: 1 });
  await teleport(page, 2.6, 0.1, 37);
  await until(page, "it has noticed", (s) => s.grabbits[0]!.state !== "idle", 5);
  await teleport(page, 0, 0.1, 40.8);
  await advance(page, 0.05);
  expect((await state(page)).grabbits[0]!.state).not.toBe("idle");
  await use(page, "Unlock");
  expect((await state(page)).doors[2]).toBe(true);
});

test("no puzzle can be skipped by jumping over a wall", async ({ page }) => {
  await openStory(page, { level: "belfry", entry: "door", flags: ["doorA", "blockB"] });
  await page.keyboard.down("Shift");
  const tries: { what: string; from: [number, number, number]; to: [number, number]; ok: (x: number, z: number) => boolean }[] = [
    { what: "from the key steps past the locked door", from: [-6, 2.4, 39.3], to: [-6, 60], ok: (_, z) => z < 42.5 },
    { what: "from the key steps out of the building", from: [-6, 2.4, 38.8], to: [-20, 38.8], ok: (x) => x > -8 },
    { what: "over the sleeper in the doorway", from: [0, 0.1, 61.5], to: [0, 75], ok: (_, z) => z < 65.5 },
    { what: "around the glass", from: [0, 0.1, 74], to: [-5.6, 74], ok: (x) => x > -3.2 },
    { what: "from the chime past the last door", from: [5.5, 0.1, 75.5], to: [5.5, 95], ok: (_, z) => z < 82.5 },
    { what: "past the first block's door", from: [4.5, 2, 20.5], to: [4.5, 40], ok: (_, z) => z < 25.5 },
  ];
  for (const { what, from, to, ok } of tries) {
    for (const run of [0, 0.1, 0.2, 0.3]) {
      await teleport(page, ...from, Math.atan2(to[0] - from[0], to[1] - from[2]));
      await page.evaluate(([x, z]) => window.__game!.steer({ x: x!, z: z! }), to);
      await advance(page, run);
      await page.keyboard.down("Space");
      await advance(page, 1.2);
      await page.keyboard.up("Space");
      const { feet } = await state(page);
      expect(ok(feet[0], feet[2]), `${what}: got to ${feet}`).toBe(true);
    }
  }
});

test("the whistle startles a Grabbit", async ({ page }) => {
  await openStory(page, { level: "belfry", entry: "door", flags: WITH_WHISTLE });
  await teleport(page, 1, 0.1, 31);
  await until(page, "it has noticed", (s) => s.grabbits[0]!.state !== "idle", 5);
  await page.keyboard.press("t");
  await advance(page, 0.1);
  expect((await state(page)).grabbits[0]!.state).toBe("stunned");
});

test("falling in the water puts you back on solid ground", async ({ page }) => {
  await openStory(page);
  await walkTo(page, 0, -54);
  await teleport(page, 8, 0.5, 9, 0);
  await advance(page, 0.5);
  await page.evaluate(() => window.__game!.steer({ x: 8, z: 22 }));
  await advance(page, 3);
  await page.evaluate(() => window.__game!.steer(null));
  const s = await until(page, "back on land", (q) => q.grounded && q.feet[1] > -1, 6);
  expect(s.health).toBeGreaterThan(0);
});

test("falling in the belfry gap puts you back on solid ground", async ({ page }) => {
  await openStory(page, { level: "belfry", entry: "door", flags: BEFORE_WHISTLE });
  await teleport(page, 0, 0.1, 46, 0);
  await advance(page, 0.5);
  await page.evaluate(() => window.__game!.steer({ x: 0, z: 56 }));
  await advance(page, 1.6);
  await page.evaluate(() => window.__game!.steer(null));
  const s = await until(page, "back on the floor", (q) => q.grounded && q.feet[1] > -0.2, 6);
  expect(s.feet[2]).toBeLessThan(50);
});

for (const { save, from, edge, to, shore, cushion } of [
  { save: { level: "belfry", entry: "door", flags: [...BEFORE_WHISTLE, "friend:belfry:0"] } as Save, from: [0, 0.1, 44] as Spot3, edge: 49.3, to: 62, shore: 50.5, cushion: [3, 0.3, 45] as Spot3 },
  { save: { level: "saltwick" } as Save, from: [0, 0.4, 14] as Spot3, edge: 15.7, to: 34, shore: 17, cushion: [-2, 0.5, -30] as Spot3 },
]) {
  test(`nobody can get stuck on a sleeping platform in ${save.level}`, async ({ page }) => {
    await openStory(page, save);
    const stuck: string[] = [];
    for (const how of ["walk", "jump", "dash jump"]) {
      for (const late of [0, 0.15, 0.3]) {
        await teleport(page, ...cushion); // Back somewhere safe between tries.
        await advance(page, 0.5);
        await teleport(page, ...from, 0);
        await advance(page, 3.5); // Not tired any more.
        if (how === "dash jump") await page.keyboard.down("Shift");
        await page.evaluate((z) => window.__game!.steer({ x: 0, z }), to);
        await until(page, "at the edge", (s) => s.feet[2] > edge + late, 4);
        if (how !== "walk") await page.keyboard.down("Space");
        await advance(page, 1.5);
        await page.keyboard.up("Space");
        await page.keyboard.up("Shift");
        await page.evaluate(() => window.__game!.steer(null));
        await advance(page, 2);
        const { feet } = await state(page);
        if (feet[2] > shore || feet[1] < -1) stuck.push(`${how} +${late}: ${feet.map((n) => n.toFixed(1))}`);
      }
    }
    expect(stuck).toEqual([]);
  });
}

test("talking and using things works with a gamepad", async ({ page }) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { id: "Test pad (STANDARD GAMEPAD)", index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons };
    (window as unknown as { pad: typeof pad }).pad = pad;
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
  const tap = async (button: number) => {
    await nextFrame(page);
    for (const value of [1, 0]) {
      await page.evaluate(
        ([b, v]) => Object.assign((window as unknown as { pad: { buttons: object[] } }).pad.buttons[b!]!, { pressed: v === 1, value: v }),
        [button, value],
      );
      await page.waitForTimeout(90);
      await nextFrame(page);
    }
  };
  await page.goto("/?debug");
  await page.waitForFunction(() => window.__game?.ready());
  await tap(0);
  await page.waitForFunction(() => window.__game!.playing());
  await page.evaluate(() => window.__game!.teleport(6.8, window.__game!.groundAt(6.8, -22.5) + 0.1, -22.5, 0.9));
  await expect(page.getByText("Left button: Talk", { exact: false }).first()).toBeVisible();
  await tap(2);
  await expect(page.getByText("You must be Tumble", { exact: false })).toBeVisible();
  for (let i = 0; i < 8 && (await state(page)).talking; i++) await tap(2);
  const s = await state(page);
  expect([s.talking, s.flags]).toEqual([false, ["met:crumb"]]);
});

for (const [level, seed] of [["saltwick", 11], ["saltwick", 4242], ["belfry", 7], ["belfry", 31337]] as const) {
  test(`survives random play in ${level} (run ${seed})`, async ({ page }) => {
    await openStory(page, { level, flags: [...WITH_WHISTLE, "chimeD"], entry: level === "belfry" ? "door" : undefined });
    if (level === "belfry") await teleport(page, 0, 0.1, seed === 7 ? 30 : 68);
    const keys = ["KeyW", "KeyA", "KeyS", "KeyD", "ShiftLeft", "Space", "KeyC", "KeyQ", "KeyF", "KeyV", "KeyE", "KeyT", "ArrowLeft", "ArrowRight"];
    let s = seed as number;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const down = new Set<string>();
    for (let i = 0; i < 120; i++) {
      const key = keys[Math.floor(random() * keys.length)]!;
      if (down.delete(key)) await page.keyboard.up(key);
      else {
        down.add(key);
        await page.keyboard.down(key);
      }
      await advance(page, 0.25);
      await page.waitForFunction(() => window.__game!.ready());
      const now = await state(page);
      expect(now.feet.every(Number.isFinite)).toBe(true);
      expect(now.feet[1]).toBeGreaterThan(-8);
      if (now.level === "belfry") expect(Math.abs(now.feet[0]), `outside the walls at ${now.feet}`).toBeLessThan(8.2);
      else {
        const ground = await page.evaluate(([x, z]) => window.__game!.groundAt(x!, z!), [now.feet[0], now.feet[2]]);
        expect(now.feet[1] - ground, `under the ground at ${now.feet}`).toBeGreaterThan(-0.3);
      }
    }
  });
}

test("Saltwick holds 60 frames a second at 1080p", async ({ page }) => {
  test.skip(!!process.env.CI, "needs a graphics card");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/?debug");
  await page.waitForFunction(() => window.__game?.ready());
  await page.getByRole("button", { name: "Play" }).click();
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(3000);
  const { fps, graphics } = await state(page);
  expect(graphics).toBe("high");
  expect(fps).toBeGreaterThan(57);
});
