import { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { CameraRig } from "./camera/cameraRig";
import { LockOn } from "./camera/lockOn";
import { Physics } from "./engine/physics";
import { Sfx } from "./engine/sfx";
import { Input } from "./input/input";
import { arena } from "./levels/arena";
import { HeroAnimator } from "./player/heroAnimator";
import { HeroController, type Intent } from "./player/heroController";
import { HeroModel } from "./player/heroModel";
import { damp, lerp, lerpAngle, wrapAngle } from "./rules/math";
import { parseSettings, type Settings } from "./rules/settings";
import { TUNING } from "./rules/tuning";
import { Hud, type ScreenPoint } from "./ui/hud";
import { Dust } from "./world/dust";
import { buildLevel, type Level } from "./world/level";

const STEP = 1 / 60;
const SETTINGS_KEY = "pooch-settings-v1";

function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(SETTINGS_KEY));
  } catch {
    return parseSettings(null); // Storage can be blocked.
  }
}

export class Game {
  private readonly settings = loadSettings();
  private readonly input: Input;
  private readonly sfx = new Sfx();
  private readonly hud: Hud;
  private readonly engine: Engine;
  private readonly scene: Scene;

  private physics!: Physics;
  private level!: Level;
  private hero!: HeroController;
  private model!: HeroModel;
  private animator!: HeroAnimator;
  private rig!: CameraRig;
  private lockOn!: LockOn;
  private dust!: Dust;
  private sun!: DirectionalLight;

  private playing = false;
  private ready = false;
  private accumulator = 0;
  private falling = 0;
  private dustTimer = 0;
  private turnRate = 0;
  private showFps = false;
  private readonly drawnFeet = new Vector3();

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.hud = new Hud(ui, this.settings);
    this.hud.showLoading();
    this.input = new Input(canvas);
    this.hud.setDevice(this.input.device);
    this.engine = new Engine(canvas, true, { stencil: false, powerPreference: "high-performance" });
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));
    this.scene = new Scene(this.engine);
    window.addEventListener("resize", () => this.engine.resize());
  }

  async start(): Promise<void> {
    const scene = this.scene;
    scene.clearColor = new Color4(0.99, 0.92, 0.82, 1);
    scene.ambientColor = Color3.Black();
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = Color3.FromHexString("#f3ead6");
    scene.fogStart = 70;
    scene.fogEnd = 330;
    scene.skipPointerMovePicking = true;

    this.physics = await Physics.create(scene, TUNING.camera.probeRadius);
    this.level = buildLevel(scene, arena);
    this.physics.step(STEP);

    const spawn = new Vector3(...arena.spawn);
    this.hero = new HeroController(scene, this.physics, this.level.movers, spawn, arena.spawnYaw);
    this.model = new HeroModel(scene);
    this.animator = new HeroAnimator(this.model);
    this.dust = new Dust(scene);
    this.rig = new CameraRig(scene, this.physics, this.hero.body.body);
    this.rig.snapBehind(spawn, arena.spawnYaw);
    this.lockOn = new LockOn(this.physics, this.level.targets);
    this.buildLights();

    this.applySettings();
    this.hud.onSettings = () => this.applySettings();
    this.hud.onPlay = () => this.resume();
    this.input.onAnyPress = () => this.sfx.unlock();
    this.input.onPointerReleased = () => this.pause();
    document.addEventListener("visibilitychange", () => document.hidden && this.pause());
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyH") this.hud.toggleHints();
      if (e.code === "F3") {
        e.preventDefault();
        this.showFps = !this.showFps;
        if (!this.showFps) this.hud.setFps(null);
      }
    });

    this.draw(0, 1);
    await scene.whenReadyAsync();
    this.ready = true;
    this.hud.showStart();
    this.engine.runRenderLoop(() => this.frame());
  }

  fail(message: string): void {
    this.hud.showProblem(message);
  }

  private buildLights(): void {
    const sky = new HemisphericLight("sky", new Vector3(0.2, 1, 0.1), this.scene);
    sky.intensity = 0.72;
    sky.diffuse = Color3.FromHexString("#fff8ec");
    sky.groundColor = Color3.FromHexString("#a7a0b8");

    this.sun = new DirectionalLight("sun", new Vector3(-0.5, -1, 0.42).normalize(), this.scene);
    this.sun.intensity = 0.62;
    this.sun.diffuse = Color3.FromHexString("#ffe9c4");
    this.sun.autoUpdateExtends = false;
    this.sun.autoCalcShadowZBounds = false;
    this.sun.orthoLeft = this.sun.orthoBottom = -24;
    this.sun.orthoRight = this.sun.orthoTop = 24;
    this.sun.shadowMinZ = 1;
    this.sun.shadowMaxZ = 90;

    const shadows = new ShadowGenerator(2048, this.sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.bias = 0.004;
    shadows.normalBias = 0.02;
    shadows.darkness = 0.35;
    for (const mesh of [...this.level.casters, ...this.model.meshes]) shadows.addShadowCaster(mesh, false);
  }

  private applySettings(): void {
    this.sfx.enabled = this.settings.sound;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Storage can be blocked; settings then last until the page closes.
    }
  }

  private resume(): void {
    if (!this.ready) return;
    this.sfx.unlock();
    this.input.clear();
    this.playing = true;
    this.hud.hidePanel();
    this.input.capturePointer();
  }

  private pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.input.clear();
    this.input.releasePointer();
    this.hud.showPause();
  }

  private frame(): void {
    const dt = Math.min(0.1, this.engine.getDeltaTime() / 1000);
    this.input.poll();
    this.hud.setDevice(this.input.device);

    if (this.input.take("pause")) {
      if (this.playing) this.pause();
      else this.resume();
    }
    if (!this.playing) {
      // Gamepad players can start without reaching for the mouse.
      if (this.input.device === "gamepad" && this.input.take("jump")) this.resume();
      this.draw(0, 1);
      return;
    }

    this.handleCameraButtons();
    this.accumulator += dt;
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      this.fixedUpdate();
    }
    this.draw(dt, this.accumulator / STEP);

    if (this.showFps) {
      const meshes = this.scene.getActiveMeshes().length;
      this.hud.setFps(`${this.engine.getFps().toFixed(0)} fps  ${meshes} meshes\n${this.hero.speed.toFixed(1)} m/s  ${this.hero.stamina.state}`);
    }
  }

  private eye(): Vector3 {
    return this.hero.feet.add(new Vector3(0, 1.4, 0));
  }

  private handleCameraButtons(): void {
    const eye = this.eye();
    if (this.input.take("lockOn")) {
      const had = this.lockOn.current !== null;
      const has = this.lockOn.toggle(eye, this.rig.yaw);
      if (has) this.sfx.lockOn();
      else if (had) this.sfx.lockOff();
      else this.rig.recenter(this.hero.yaw); // Nothing to lock on to: look ahead instead.
    }
    const flick = this.input.takeFlick();
    const left = this.input.take("targetLeft") || flick < 0;
    const right = this.input.take("targetRight") || flick > 0;
    if ((left || right) && this.lockOn.cycle(eye, right ? 1 : -1)) this.sfx.lockOn();
    if (this.input.take("recenter")) this.rig.recenter(this.hero.yaw);
  }

  private readIntent(): Intent {
    const stick = this.input.move();
    const sin = Math.sin(this.rig.yaw);
    const cos = Math.cos(this.rig.yaw);
    return {
      x: stick.x * cos + stick.y * sin,
      z: -stick.x * sin + stick.y * cos,
      dashHeld: this.input.dashHeld(this.settings.dashToggle, this.hero.stamina.state !== "tired"),
      jumpPressed: this.input.take("jump"),
      jumpHeld: this.input.held("jump"),
      rollPressed: this.input.take("roll"),
      faceTarget: this.lockOn.current,
    };
  }

  private fixedUpdate(): void {
    if (this.falling > 0) {
      this.falling -= STEP;
      if (this.falling > 0) return;
      this.hero.returnToSafety();
      this.rig.snapBehind(this.hero.feet, this.hero.yaw);
      this.hud.setFade(false);
    }

    for (const m of this.level.movers) m.update(STEP);
    this.physics.step(STEP);
    this.hero.update(STEP, this.readIntent());
    if (this.lockOn.update(STEP, this.eye())) this.sfx.lockOff();

    const rate = wrapAngle(this.hero.yaw - this.hero.previousYaw) / STEP;
    this.turnRate = lerp(this.turnRate, rate, damp(12, STEP));
    this.handleEvents();
    this.trailDust();
  }

  private handleEvents(): void {
    const feet = this.hero.feet;
    for (const event of this.hero.takeEvents()) {
      switch (event) {
        case "jump":
          this.sfx.jump();
          this.animator.onJump();
          this.dust.burst(feet, 4, 0.25, 1.2);
          break;
        case "land":
          this.sfx.land();
          this.animator.onLand();
          this.dust.burst(feet, 7, 0.24, 2);
          break;
        case "roll":
          this.sfx.roll();
          this.dust.burst(feet, 5, 0.22, 1.5);
          break;
        case "dash":
          this.sfx.dash();
          this.dust.burst(feet, 9, 0.3, 2.4);
          break;
        case "tired":
          this.sfx.tired();
          this.animator.onTired();
          break;
        case "fell":
          this.sfx.oops();
          this.lockOn.release();
          this.hud.setFade(true);
          this.falling = TUNING.fall.fadeTime;
          break;
      }
    }
  }

  private trailDust(): void {
    this.dustTimer -= STEP;
    if (!this.hero.grounded || this.dustTimer > 0) return;
    if (this.hero.stamina.state === "dashing") {
      this.dust.burst(this.hero.feet, 2, 0.24, 0.7);
      this.dustTimer = 0.07;
    } else if (this.hero.speed > TUNING.move.runSpeed * 0.9) {
      this.dust.burst(this.hero.feet, 1, 0.16, 0.3);
      this.dustTimer = 0.24;
    }
  }

  private draw(dt: number, alpha: number): void {
    const hero = this.hero;
    Vector3.LerpToRef(hero.previousFeet, hero.feet, alpha, this.drawnFeet);
    const yaw = lerpAngle(hero.previousYaw, hero.yaw, alpha);
    for (const m of this.level.movers) m.draw(alpha);

    this.model.root.position.copyFrom(this.drawnFeet);
    this.model.root.rotation.y = yaw;
    const v = hero.velocity;
    this.animator.update(Math.max(dt, 1e-4), {
      speed: hero.speed,
      forward: v.x * Math.sin(yaw) + v.z * Math.cos(yaw),
      sideways: v.x * Math.cos(yaw) - v.z * Math.sin(yaw),
      vertical: hero.grounded ? 0 : v.y,
      grounded: hero.grounded,
      stamina: hero.stamina.state,
      roll: hero.rollTime === null ? null : Math.min(1, (hero.rollTime + alpha * STEP) / TUNING.roll.duration),
      turnRate: this.turnRate,
    });
    this.dust.update(dt);

    const look = this.input.takeLook(dt);
    const flip = this.settings.invertY ? -1 : 1;
    this.rig.update(dt, {
      feet: this.drawnFeet,
      heroYaw: yaw,
      velocity: v,
      dashing: hero.stamina.state === "dashing",
      target: this.lockOn.current,
      look: { x: look.x * this.settings.cameraSpeed, y: look.y * this.settings.cameraSpeed * flip },
      reduceMotion: this.settings.reduceMotion,
    });
    // Very close to a wall the hero would fill the screen, so hide it.
    this.model.root.setEnabled(this.rig.distanceToHero > 0.9);

    // Keep the shadow area around the hero, moving in whole metres to avoid shimmer.
    const centre = new Vector3(Math.round(this.drawnFeet.x), Math.round(this.drawnFeet.y), Math.round(this.drawnFeet.z));
    this.sun.position.copyFrom(centre.subtract(this.sun.direction.scale(45)));

    this.scene.render();
    this.drawHud();
  }

  private drawHud(): void {
    const { stamina } = this.hero;
    const side = new Vector3(Math.cos(this.rig.yaw), 0, -Math.sin(this.rig.yaw)).scale(0.75);
    const beside = this.drawnFeet.add(side).add(new Vector3(0, 1.75, 0));
    this.hud.setStamina(stamina.state, stamina.energy, this.toScreen(beside));
    const target = this.lockOn.current;
    this.hud.setMarker(target ? this.toScreen(target.focus) : null);
  }

  private toScreen(world: Vector3): ScreenPoint | null {
    const canvas = this.engine.getRenderingCanvas()!;
    const size = this.rig.camera.viewport.toGlobal(canvas.clientWidth, canvas.clientHeight);
    const p = Vector3.Project(world, Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), size);
    return p.z < 0 || p.z > 1 ? null : { x: p.x, y: p.y };
  }

  /** Read and nudge the game from automated tests. Not used in normal play. */
  testHook() {
    return {
      ready: () => this.ready,
      playing: () => this.playing,
      state: () => ({
        feet: this.hero.feet.asArray() as [number, number, number],
        velocity: this.hero.velocity.asArray() as [number, number, number],
        speed: this.hero.speed,
        yaw: this.hero.yaw,
        grounded: this.hero.grounded,
        rolling: this.hero.rolling,
        stamina: this.hero.stamina.state,
        energy: this.hero.stamina.energy,
        locked: this.lockOn.current ? this.level.targets.indexOf(this.lockOn.current as never) : null,
        camera: this.rig.camera.position.asArray() as [number, number, number],
        cameraYaw: this.rig.yaw,
        movers: this.level.movers.map((m) => m.position.asArray() as [number, number, number]),
        fps: this.engine.getFps(),
      }),
      groundAt: (x: number, z: number) => this.level.groundAt(x, z),
      teleport: (x: number, y: number, z: number, yaw = 0) => {
        this.hero.placeAt(new Vector3(x, y, z), yaw);
        this.rig.snapBehind(this.hero.feet, yaw);
      },
      /** Stops real time, so that only `advance` moves the game on. */
      freeze: () => {
        this.engine.stopRenderLoop();
        this.accumulator = 0;
      },
      advance: (seconds: number) => {
        for (let i = 0; i < Math.round(seconds / STEP); i++) {
          this.handleCameraButtons();
          this.fixedUpdate();
          this.draw(STEP, 1);
        }
      },
      /** True if the camera sits inside, or behind, something solid. */
      cameraBlocked: () => {
        const head = this.hero.feet.add(new Vector3(0, 1.3, 0));
        return this.physics.raycast(head, this.rig.camera.position) !== null;
      },
    };
  }
}

export type TestHook = ReturnType<Game["testHook"]>;
