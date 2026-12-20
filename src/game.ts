import { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { CameraRig } from "./camera/cameraRig";
import { LockOn, type Target } from "./camera/lockOn";
import { Grabbit } from "./enemies/grabbit";
import { Physics } from "./engine/physics";
import { Sfx } from "./engine/sfx";
import { Input } from "./input/input";
import { TennisBalls } from "./items/tennisBalls";
import { Treats } from "./items/treats";
import { arena } from "./levels/arena";
import { HeroAnimator } from "./player/heroAnimator";
import { HeroController, type Intent } from "./player/heroController";
import { HeroModel } from "./player/heroModel";
import { DIFFICULTY } from "./rules/difficulty";
import { Health } from "./rules/health";
import { clamp, damp, lerp, lerpAngle, wrapAngle } from "./rules/math";
import { parseSettings, type Settings } from "./rules/settings";
import { aimThrow, type Throw } from "./rules/throwArc";
import { TUNING } from "./rules/tuning";
import { Hud, type Bubble, type ScreenPoint } from "./ui/hud";
import { Cushions } from "./world/cushions";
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
  private shadows!: ShadowGenerator;
  private grabbits: Grabbit[] = [];
  private balls!: TennisBalls;
  private treats!: Treats;
  private cushions!: Cushions;
  private targets: Target[] = [];

  private readonly health = new Health(DIFFICULTY.relaxed.maxHealth);
  private ballsCarried = 0;
  private treatsCarried = 0;
  /** How long the throw button has been held, or null. */
  private aimTime: number | null = null;
  private aim: Throw | null = null;
  private napTime = 0;
  /** A tiny pause when a bop lands, which makes it feel solid. */
  private hitPause = 0;
  private readonly struck = new Set<object>();
  private readonly tipsShown = new Set<string>();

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
    this.buildLights();

    const cast = (mesh: AbstractMesh): void => {
      this.shadows.addShadowCaster(mesh, false);
      mesh.onDisposeObservable.addOnce(() => this.shadows.removeShadowCaster(mesh, false));
    };
    const { groundAt } = this.level;
    this.balls = new TennisBalls(scene, arena, groundAt, cast);
    this.balls.onBounce = (strength) => this.sfx.bounce(strength);
    this.treats = new Treats(scene, arena, groundAt, cast);
    this.cushions = new Cushions(scene, arena, groundAt, cast);
    this.grabbits = arena.grabbits.map((g) => {
      const grabbit = new Grabbit(scene, this.physics, new Vector3(g.x, groundAt(g.x, g.z), g.z), cast);
      grabbit.yaw = -Math.PI / 2;
      return grabbit;
    });
    this.targets = [...this.level.posts, ...this.grabbits];
    this.lockOn = new LockOn(this.physics, this.targets);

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
    this.shadows = shadows;
    shadows.usePercentageCloserFiltering = true;
    shadows.bias = 0.004;
    shadows.normalBias = 0.02;
    shadows.darkness = 0.35;
    for (const mesh of [...this.level.casters, ...this.model.meshes]) shadows.addShadowCaster(mesh, false);
  }

  private applySettings(): void {
    this.sfx.enabled = this.settings.sound;
    const rules = DIFFICULTY[this.settings.difficulty];
    this.health.setMax(rules.maxHealth);
    this.hero.stamina.tiredScale = rules.tiredScale;
    for (const g of this.grabbits) g.brain.rules = rules;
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
    const blockHeld = this.input.held("block");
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
      faceTarget: this.lockOn.current ?? (blockHeld ? this.nearestThreat(6) : null),
      bopPressed: this.input.take("bop"),
      blockHeld,
      aimYaw: this.aim ? Math.atan2(this.aim.velocity.x, this.aim.velocity.z) : null,
    };
  }

  private nearestThreat(range: number): Grabbit | null {
    return this.nearestGrabbit(range, false);
  }

  private nearestGrabbit(range: number, friends: boolean): Grabbit | null {
    let best: Grabbit | null = null;
    let bestDistance = range;
    for (const g of this.grabbits) {
      const d = Math.hypot(g.x - this.hero.feet.x, g.z - this.hero.feet.z);
      if ((!friends && !g.active) || d > bestDistance) continue;
      best = g;
      bestDistance = d;
    }
    return best;
  }

  /** Shows a message the first time something happens. */
  private tip(id: string, text: string): void {
    if (this.tipsShown.has(id)) return;
    this.tipsShown.add(id);
    this.hud.toast(text, 6);
  }

  private keyName(keyboard: string, gamepad: string): string {
    return this.input.device === "gamepad" ? gamepad : keyboard;
  }

  private fixedUpdate(): void {
    if (this.hitPause > 0) {
      this.hitPause -= STEP;
      return;
    }
    this.health.update(STEP);
    if (this.falling > 0) {
      this.falling -= STEP;
      if (this.falling > 0) return;
      this.hero.returnToSafety();
      this.rig.snapBehind(this.hero.feet, this.hero.yaw);
      this.hud.setFade(false);
    }

    this.updateNap();
    this.updateThrow();
    for (const m of this.level.movers) m.update(STEP);
    this.balls.beforeStep();
    this.physics.step(STEP);
    this.hero.update(STEP, this.readIntent());
    if (this.lockOn.update(STEP, this.eye())) this.sfx.lockOff();

    const rate = wrapAngle(this.hero.yaw - this.hero.previousYaw) / STEP;
    this.turnRate = lerp(this.turnRate, rate, damp(12, STEP));
    this.handleEvents();
    this.trailDust();
    this.updatePickups();
    this.updateBops();
    for (const g of this.grabbits) this.updateGrabbit(g);
  }

  private updateThrow(): void {
    const pressed = this.input.take("throw");
    const held = this.input.held("throw");
    const unable = this.hero.napping || this.hero.staggered > 0 || this.hero.rolling;
    if (pressed && !unable) {
      if (this.ballsCarried > 0) this.aimTime = 0;
      else {
        this.sfx.empty();
        this.hud.toast("No tennis balls left. Look for a basket!", 3);
      }
    }
    if (this.aimTime === null) return;
    if (unable || this.input.held("block")) {
      this.stopAiming();
      return;
    }
    this.aimTime += STEP;
    const aiming = this.aimTime > TUNING.ball.aimDelay;
    if (held) {
      this.aim = aiming ? this.planThrow(true) : null;
      this.balls.showArc(this.aim);
      return;
    }
    const plan = this.planThrow(aiming);
    this.stopAiming();
    this.ballsCarried--;
    this.hero.faceNow(Math.atan2(plan.velocity.x, plan.velocity.z));
    this.balls.spawn(
      new Vector3(plan.from.x, plan.from.y, plan.from.z),
      new Vector3(plan.velocity.x, plan.velocity.y, plan.velocity.z),
    );
    this.animator.onThrow();
    this.sfx.throwBall();
  }

  private stopAiming(): void {
    this.aimTime = null;
    this.aim = null;
    this.balls.showArc(null);
  }

  private planThrow(aiming: boolean): Throw {
    const { feet } = this.hero;
    const from = { x: feet.x, y: feet.y + 1.35, z: feet.z };
    const target = this.lockOn.current;
    let x: number;
    let z: number;
    if (target) {
      // Just to one side of the target, so it turns away and leaves the way clear.
      const d = Math.max(0.01, Math.hypot(target.x - feet.x, target.z - feet.z));
      x = target.x + ((target.z - feet.z) / d) * 2.4;
      z = target.z - ((target.x - feet.x) / d) * 2.4;
    } else {
      const b = TUNING.ball;
      const grow = clamp(((this.aimTime ?? 0) - b.aimDelay) / b.aimGrowTime, 0, 1);
      const range = aiming ? lerp(b.minRange, b.maxRange, grow) : b.tossRange;
      const yaw = aiming ? this.rig.yaw : this.hero.yaw;
      x = feet.x + Math.sin(yaw) * range;
      z = feet.z + Math.cos(yaw) * range;
    }
    const floor = this.physics.raycast(new Vector3(x, feet.y + 5, z), new Vector3(x, feet.y - 8, z));
    return aimThrow(from, { x, y: (floor?.point.y ?? this.level.groundAt(x, z)) + TUNING.ball.radius, z });
  }

  private updatePickups(): void {
    const { feet } = this.hero;
    if (this.hero.napping) return;
    const picked = this.balls.update(STEP, feet, TUNING.ball.carry - this.ballsCarried);
    if (picked > 0) {
      this.ballsCarried += picked;
      this.sfx.ball();
      const key = this.keyName("E", "the left bumper");
      this.tip("ball", `Tennis balls! Press ${key} to throw one, or hold to aim. Grabbits can't resist them.`);
    }
    const found = this.treats.update(STEP, feet);
    if (found > 0) {
      this.treatsCarried += found;
      this.health.heal(found);
      this.sfx.treat();
      this.tip("treat", "A treat! Treats also make Tumble feel better.");
    }
    if (this.cushions.update(feet)) {
      this.sfx.rest();
      this.hud.toast("What a comfy cushion! Tumble will wake up here after a nap.", 4);
    }
    if (this.cushions.isResting(feet) && this.health.current < this.health.max) {
      this.health.refill();
      this.sfx.rest();
    }
  }

  private updateBops(): void {
    const { combo, feet } = this.hero;
    const swing = combo.swing;
    if (!swing || !combo.hitting) return;
    for (const t of [...this.level.posts, ...this.grabbits]) {
      if (this.struck.has(t)) continue;
      const d = Math.hypot(t.x - feet.x, t.z - feet.z);
      if (d > swing.range || Math.abs(t.focus.y - feet.y - 0.9) > 1.3) continue;
      if (d > 0.6 && !this.hero.isFacing(t.x, t.z, swing.arc)) continue;
      this.struck.add(t);
      if (t instanceof Grabbit) {
        const dropped = t.brain.bopped();
        if (dropped === null) {
          t.hop(); // Friends just find it funny.
        } else {
          t.knock(feet.x, feet.z, swing.knock);
          if (dropped > 0) this.treats.scatter(t.walker.position, dropped);
        }
      } else {
        t.bop(feet.x, feet.z, swing.knock > 6 ? 0.75 : 0.45);
      }
      this.sfx.bop();
      this.hitPause = 0.05;
      this.dust.burst(t.focus, 5, 0.2, 2.2);
    }
  }

  private updateGrabbit(g: Grabbit): void {
    const { feet } = this.hero;
    const { events, ball } = g.update(STEP, feet, !this.hero.napping && this.falling <= 0, this.balls);
    for (const event of events) {
      switch (event) {
        case "noticed":
          this.sfx.notice();
          g.hop();
          this.tip(
            "grabbit",
            `A Grabbit! It wants your treats. Bop it with ${this.keyName("a click or F", "the left button")}, or throw it a ball.`,
          );
          break;
        case "lunge":
          this.sfx.swing();
          break;
        case "sawBall":
          this.sfx.notice();
          g.hop();
          break;
        case "hugBall":
          if (ball) this.balls.remove(ball);
          this.sfx.love();
          break;
        case "dropBall":
          this.balls.spawn(g.walker.position.add(new Vector3(0, 0.8, 0)), new Vector3(Math.sin(g.yaw) * 2, 4, Math.cos(g.yaw) * 2));
          break;
        case "dizzy":
          this.sfx.dizzy();
          break;
        case "sorry":
          this.sfx.love();
          break;
        case "cheered":
          this.sfx.cheer();
          g.hop();
          this.treats.scatter(g.walker.position, TUNING.grabbit.gift);
          this.hud.toast("You cheered up a Grabbit!", 4);
          break;
      }
    }
    if (g.brain.state === "lunge") this.resolveLunge(g);
  }

  private resolveLunge(g: Grabbit): void {
    const { hero, health } = this;
    const { feet } = hero;
    if (hero.rolling || hero.napping || this.falling > 0) return;
    if (Math.hypot(g.x - feet.x, g.z - feet.z) > TUNING.grabbit.touchRange) return;
    if (Math.abs(g.walker.position.y - feet.y) > 1) return;
    if (hero.blocking && hero.isFacing(g.x, g.z, TUNING.block.arc)) {
      g.brain.blocked();
      g.knock(feet.x, feet.z, 7);
      this.sfx.block();
      this.hitPause = 0.05;
      this.dust.burst(g.focus, 5, 0.2, 2);
      return;
    }
    if (health.safe) return;
    const stolen = Math.min(TUNING.grabbit.stealAmount, this.treatsCarried);
    if (stolen > 0) {
      this.treatsCarried -= stolen;
      g.brain.snatched(stolen);
      this.sfx.snatch();
      this.tip("snatched", "It took your treats! Catch it with a dash and bop it to get them back.");
      hero.stagger(g.x, g.z, TUNING.hurt.knock * 0.5);
    } else {
      health.hurt(1, TUNING.hurt.safeTime);
      g.brain.pinched();
      this.sfx.hurt();
      hero.stagger(g.x, g.z, TUNING.hurt.knock);
    }
    this.animator.onJolt();
    this.stopAiming();
    if (health.empty) this.startNap();
  }

  private startNap(): void {
    this.hero.napping = true;
    this.napTime = TUNING.nap.duration;
    this.lockOn.release();
    this.sfx.nap();
    this.hud.toast("Tumble needs a little nap…", 3);
  }

  private updateNap(): void {
    if (!this.hero.napping) return;
    const before = this.napTime;
    this.napTime -= STEP;
    if (before > 0.4 && this.napTime <= 0.4) this.hud.setFade(true);
    if (this.napTime > 0) return;
    const bed = this.cushions.current;
    this.hero.napping = false;
    this.hero.placeAt(bed ? bed.at : new Vector3(...arena.spawn), bed ? bed.yaw : arena.spawnYaw);
    this.hero.stamina.reset();
    this.health.refill();
    for (const g of this.grabbits) g.reset();
    this.rig.snapBehind(this.hero.feet, this.hero.yaw);
    this.hud.setFade(false);
    this.hud.toast("All rested and ready to go!", 3);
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
        case "swing": {
          this.sfx.swing();
          this.struck.clear();
          const near = this.lockOn.current ?? this.nearestThreat(TUNING.bop.aimRange);
          const { feet } = this.hero;
          if (near && Math.hypot(near.x - feet.x, near.z - feet.z) < TUNING.bop.aimRange) {
            this.hero.faceNow(Math.atan2(near.x - feet.x, near.z - feet.z));
          }
          break;
        }
        case "fell":
          this.sfx.oops();
          this.lockOn.release();
          this.stopAiming();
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
      swing: hero.combo.stage === null ? null : { stage: hero.combo.stage, progress: hero.combo.progress },
      blocking: hero.blocking,
      hurt: hero.staggered > 0,
      napping: hero.napping,
      aiming: this.aim !== null,
    });
    // See-through while safe from knocks. Steady, so there is no flashing.
    const solidity = this.health.safe ? 0.6 : 1;
    if (this.model.meshes[0]!.visibility !== solidity) for (const mesh of this.model.meshes) mesh.visibility = solidity;
    this.dust.update(dt);
    this.balls.draw(alpha);
    this.cushions.draw(dt);
    for (const post of this.level.posts) post.draw(dt);
    for (const g of this.grabbits) g.draw(dt, alpha);

    const look = this.input.takeLook(dt);
    const flip = this.settings.invertY ? -1 : 1;
    this.rig.update(dt, {
      feet: this.drawnFeet,
      heroYaw: yaw,
      velocity: v,
      dashing: hero.stamina.state === "dashing",
      target: this.lockOn.current,
      nearby: this.nearestGrabbit(4.5, true),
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
    this.hud.setStats(this.health.current, this.health.max, this.ballsCarried, TUNING.ball.carry, this.treatsCarried);

    const bubbles: Bubble[] = [];
    const say = (text: string, at: Vector3, height: number, mark = false): void => {
      const point = this.toScreen(at.add(new Vector3(0, height, 0)));
      if (point) bubbles.push({ text, at: point, mark });
    };
    for (const g of this.grabbits) {
      const { state, time } = g.brain;
      const p = g.walker.position;
      if (state === "alert" || (state === "seekBall" && time < 0.8) || state === "windup") say("!", p, 1.5, true);
      else if (state === "hugBall") say("Mine! So bouncy!", p, 1.45);
      else if (state === "sorry") say("Sorry! I got greedy. Please have some treats.", p, 1.45);
      else if (state === "friendly" && Vector3.Distance(p, this.drawnFeet) < 4) say("Hello, friend!", p, 1.45);
    }
    if (this.hero.napping) say("z z z", this.drawnFeet, 1, true);
    this.hud.setBubbles(bubbles);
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
        locked: this.lockOn.current ? this.targets.indexOf(this.lockOn.current) : null,
        camera: this.rig.camera.position.asArray() as [number, number, number],
        cameraYaw: this.rig.yaw,
        movers: this.level.movers.map((m) => m.position.asArray() as [number, number, number]),
        fps: this.engine.getFps(),
        health: this.health.current,
        maxHealth: this.health.max,
        balls: this.ballsCarried,
        treats: this.treatsCarried,
        napping: this.hero.napping,
        blocking: this.hero.blocking,
        swing: this.hero.combo.stage,
        aiming: this.aim !== null,
        looseBalls: this.balls.loose.map((b) => b.node.position.asArray() as [number, number, number]),
        grabbits: this.grabbits.map((g) => ({
          state: g.brain.state,
          at: g.walker.position.asArray() as [number, number, number],
          treats: g.brain.treats,
        })),
      }),
      give: (balls: number, treats: number) => {
        this.ballsCarried = balls;
        this.treatsCarried = treats;
      },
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
