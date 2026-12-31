import { Engine } from "@babylonjs/core/Engines/engine";
import { Sfx } from "./engine/sfx";
import { Input } from "./input/input";
import { arena } from "./levels/arena";
import { belfry } from "./levels/belfry";
import { fort } from "./levels/fort";
import { saltwick } from "./levels/saltwick";
import type { LevelDef, LevelId } from "./levels/types";
import { parseSave, Progress } from "./rules/progress";
import { parseSettings } from "./rules/settings";
import { mayLower, SlowWatch } from "./rules/slowWatch";
import { Session } from "./session";
import { Hud } from "./ui/hud";

const SETTINGS_KEY = "pooch-settings-v1";
const SAVE_KEY = "pooch-save-v1";
const LEVELS: Record<LevelId, LevelDef> = { arena, saltwick, belfry, fort };

/** Storage can be blocked by the browser; the game then works without saving. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Nothing more can be done.
  }
}

const wait = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms));

/** The whole game around the levels: menus, saving and getting from place to place. */
export class Game {
  private readonly settings = parseSettings(read(SETTINGS_KEY));
  private readonly input: Input;
  private readonly sfx = new Sfx();
  private readonly hud: Hud;
  private readonly engine: Engine;
  private readonly tipsShown = new Set<string>();
  private readonly slowWatch = new SlowWatch();
  private progress = new Progress();
  private session: Session | null = null;
  /** The practice paddock is for trying things out, so it never touches the save. */
  private readonly practising: boolean;

  private playing = false;
  private ready = false;
  private frozen = false;
  private failed = false;
  private showFps = false;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.hud = new Hud(ui, this.settings);
    this.hud.showLoading();
    this.input = new Input(canvas);
    this.hud.setDevice(this.input.device);
    this.engine = new Engine(canvas, true, { stencil: false, powerPreference: "high-performance" });
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));
    this.practising = new URLSearchParams(location.search).get("level") === "arena";
    window.addEventListener("resize", () => this.engine.resize());
  }

  async start(): Promise<void> {
    const saved = this.practising ? null : parseSave(read(SAVE_KEY));
    if (saved) this.progress = saved;
    if (this.practising) this.progress.place = { level: "arena", entry: null, cushion: null };
    await this.enterLevel();

    this.applySettings();
    this.hud.onSettings = () => this.applySettings();
    this.hud.onPlay = () => this.resume();
    this.input.onAnyPress = () => this.sfx.unlock();
    this.input.onPointerReleased = () => this.pause();
    document.addEventListener("visibilitychange", () => document.hidden && this.pause());
    window.addEventListener("pagehide", () => this.playing && this.save());
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyH" && !e.repeat) this.hud.toggleHints();
      if (e.code === "F3") {
        e.preventDefault();
        this.showFps = !this.showFps;
        if (!this.showFps) this.hud.setFps(null);
      }
    });
    this.hud.showStart(saved !== null);
    this.hud.onStartOver = () => void this.startOver();
    this.engine.runRenderLoop(() => this.frame());
  }

  fail(message: string): void {
    this.failed = true;
    this.hud.showProblem(message);
  }

  /** Builds the level that the progress says we are in. */
  private async enterLevel(): Promise<void> {
    this.ready = false;
    this.session?.dispose();
    const session = new Session(
      {
        engine: this.engine,
        input: this.input,
        hud: this.hud,
        sfx: this.sfx,
        settings: this.settings,
        progress: this.progress,
        save: () => this.save(),
        travel: (to, entry) => void this.travel(to, entry),
        finished: () => this.finish(),
      },
      LEVELS[this.progress.place.level],
      this.tipsShown,
    );
    this.session = session;
    await session.build();
    this.slowWatch.reset();
    this.ready = true;
  }

  private async travel(level: LevelId, entry: string): Promise<void> {
    this.ready = false;
    this.hud.setFade(true);
    await wait(320);
    this.progress.place = { level, entry, cushion: null };
    try {
      await this.enterLevel();
    } catch (error) {
      console.error(error);
      this.fail("The next place could not load. Your adventure is saved, so please try again.");
      return;
    }
    this.save();
    this.hud.setFade(false);
    this.hud.toast(LEVELS[level].name, 3);
  }

  private async startOver(): Promise<void> {
    this.progress = new Progress();
    this.tipsShown.clear();
    this.hud.reset();
    this.hud.showLoading();
    try {
      await this.enterLevel();
    } catch (error) {
      console.error(error);
      this.fail("The new game could not load. Your saved game is still there, so please try again.");
      return;
    }
    this.save();
    this.resume();
    if (document.hidden) this.pause(); // The player switched tabs while it loaded.
  }

  private finish(): void {
    this.playing = false;
    this.input.openMenu();
    this.input.releasePointer();
    this.hud.showEnding(this.progress.treats);
  }

  private save(): void {
    if (!this.practising) write(SAVE_KEY, this.progress.toSave());
  }

  private applySettings(): void {
    this.sfx.enabled = this.settings.sound;
    write(SETTINGS_KEY, JSON.stringify(this.settings));
    this.session?.applySettings();
  }

  private lowerGraphics(): void {
    this.settings.graphics = "low";
    this.applySettings();
    this.hud.showGraphics("low");
    this.hud.toast("The game was running slowly, so graphics are now Low. You can change this in the pause menu.", 8);
  }

  private resume(): void {
    if (!this.ready) return;
    this.sfx.unlock();
    this.input.clear();
    this.slowWatch.reset();
    this.playing = true;
    this.hud.hidePanel();
    this.input.capturePointer();
  }

  private pause(): void {
    if (!this.playing || !this.ready) return;
    this.playing = false;
    this.save();
    this.input.openMenu();
    this.input.releasePointer();
    this.hud.showPause(!this.practising);
  }

  private frame(): void {
    const { session } = this;
    if (this.failed) {
      this.input.poll();
      if (this.input.take("jump") && this.input.device === "gamepad") this.hud.pressButton();
      return;
    }
    // Keep showing the last picture behind the fade while a level loads.
    if (!this.ready || !session || this.frozen) return;
    const dt = Math.min(0.1, this.engine.getDeltaTime() / 1000);
    this.input.poll();
    this.hud.setDevice(this.input.device);

    if (this.input.take("pause")) {
      if (this.playing) this.pause();
      else if (!this.hud.cancel()) this.resume();
    }
    if (!this.playing) {
      // Gamepad players can use the menu buttons without reaching for the mouse.
      if (this.input.device === "gamepad") {
        if (this.input.takeMenuMove()) this.hud.switchButton();
        if (this.input.take("jump")) this.hud.pressButton();
        if (!this.ready) return;
      } else {
        // The browser handles menu keys. Kept, they would count as gamepad presses later.
        this.input.clearPresses();
      }
      session.still();
      return;
    }
    session.tick(dt);
    if (mayLower(this.settings) && this.slowWatch.frame(this.engine.getDeltaTime() / 1000)) this.lowerGraphics();
    if (this.showFps) this.hud.setFps(session.debugText);
  }

  /** Read and nudge the game from automated tests. Not used in normal play. */
  testHook() {
    const level = () => this.session!.testHook();
    return {
      ready: () => this.ready,
      playing: () => this.playing,
      /** Stops real time, so that only `advance` moves the game on. */
      freeze: () => {
        this.frozen = true;
      },
      state: () => level().state(),
      give: (balls: number, treats: number) => level().give(balls, treats),
      steer: (to: { x: number; z: number } | null) => level().steer(to),
      groundAt: (x: number, z: number) => level().groundAt(x, z),
      teleport: (x: number, y: number, z: number, yaw = 0) => level().teleport(x, y, z, yaw),
      advance: (seconds: number) => level().advance(seconds),
      cameraBlocked: () => level().cameraBlocked(),
    };
  }
}

export type TestHook = ReturnType<Game["testHook"]>;
