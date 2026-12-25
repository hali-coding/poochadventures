import type { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { CameraRig } from "./camera/cameraRig";
import { LockOn, type Target } from "./camera/lockOn";
import type { Enemy, EnemyWorld, Reach } from "./enemies/enemy";
import { Bongwell } from "./enemies/bongwell";
import { BongwellBrain } from "./enemies/bongwellBrain";
import { Grabbit } from "./enemies/grabbit";
import { Huffmoth } from "./enemies/huffmoth";
import { HuffmothBrain } from "./enemies/huffmothBrain";
import { Snoozle } from "./enemies/snoozle";
import { SnoozleBrain } from "./enemies/snoozleBrain";
import { Physics } from "./engine/physics";
import type { Sfx } from "./engine/sfx";
import { matte } from "./engine/shapes";
import type { Input } from "./input/input";
import { TennisBalls } from "./items/tennisBalls";
import { Treats } from "./items/treats";
import {
  ENDING_LINES, FLAG_LINES, FLAG_PLACED, FLAG_TAKEN, MAYOR_FLAG, NAMES, WHISTLE_LINES, carriesFlag, currentGoal, talk,
} from "./levels/story";
import type { LevelDef, LevelId, Spot } from "./levels/types";
import { HeroAnimator } from "./player/heroAnimator";
import { HeroController, type Intent } from "./player/heroController";
import { HeroModel } from "./player/heroModel";
import { DIFFICULTY } from "./rules/difficulty";
import type { Health } from "./rules/health";
import { clamp, damp, lerp, lerpAngle, wrapAngle } from "./rules/math";
import type { Progress } from "./rules/progress";
import type { Settings } from "./rules/settings";
import { aimThrow, type Throw } from "./rules/throwArc";
import { TUNING } from "./rules/tuning";
import type { Bubble, Hud, ScreenPoint } from "./ui/hud";
import { Chest, Chime, Door, FlagPole, FloorKey, Glass, GreatBell, LostFlag, Plate, PushBlock, Sign } from "./world/contraptions";
import { Cushions } from "./world/cushions";
import { Dust } from "./world/dust";
import { buildLevel, type Level } from "./world/level";
import { Villager } from "./world/villager";

const STEP = 1 / 60;
/** Treats for bringing the village flag back. */
const FLAG_REWARD = 12;

/** What a level needs from the rest of the game. */
export interface SessionContext {
  engine: Engine;
  input: Input;
  hud: Hud;
  sfx: Sfx;
  settings: Settings;
  progress: Progress;
  save(): void;
  travel(to: LevelId, entry: string): void;
  /** The great bell has been rung. */
  finished(): void;
}

/** Something the player can use by standing close and pressing the action button. */
interface Offer {
  at: Vector3;
  radius: number;
  label: string;
  /** Left out while this is false. */
  when?: () => boolean;
  use(): void;
}

interface Dialogue {
  name: string;
  lines: string[];
  page: number;
  about: { x: number; z: number } | null;
  after: () => void;
}

/** One level being played: its scene, everyone in it and the rules between them. */
export class Session {
  private readonly engine: Engine;
  private readonly input: Input;
  private readonly hud: Hud;
  private readonly sfx: Sfx;
  private readonly settings: Settings;
  private readonly progress: Progress;
  private readonly health: Health;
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
  /** Everyone with a bad habit, Grabbits included. */
  private enemies: Enemy[] = [];
  private enemyWorld!: EnemyWorld;
  private balls!: TennisBalls;
  private treats!: Treats;
  private cushions!: Cushions;
  private targets: Target[] = [];

  private villagers: Villager[] = [];
  private doors: Door[] = [];
  private plates: Plate[] = [];
  private blocks: PushBlock[] = [];
  private chimes: Chime[] = [];
  private glass: Glass[] = [];
  private chests: Chest[] = [];
  private keys: FloorKey[] = [];
  private bell: GreatBell | null = null;
  private lostFlag: LostFlag | null = null;
  private flagPole: FlagPole | null = null;
  private offers: Offer[] = [];
  private offer: Offer | null = null;
  private dialogue: Dialogue | null = null;
  private leaving = false;
  private arrival = { at: new Vector3(), yaw: 0 };
  /** Signals that are only on for now, such as a plate being stood on. */
  private readonly live = new Set<string>();
  private whistleTime = 0;
  private whistleRing!: Mesh;
  private autopilot: { x: number; z: number } | null = null;

  private accumulator = 0;
  private falling = 0;
  private dustTimer = 0;
  private turnRate = 0;
  private readonly drawnFeet = new Vector3();
  /** How long the throw button has been held, or null. */
  private aimTime: number | null = null;
  private aim: Throw | null = null;
  private napTime = 0;
  /** A tiny pause when a bop lands, which makes it feel solid. */
  private hitPause = 0;
  private readonly struck = new Set<object>();
  private readonly tipsShown: Set<string>;

  constructor(private readonly ctx: SessionContext, private readonly def: LevelDef, tipsShown: Set<string>) {
    ({ engine: this.engine, input: this.input, hud: this.hud, sfx: this.sfx } = ctx);
    this.settings = ctx.settings;
    this.progress = ctx.progress;
    this.health = ctx.progress.health;
    this.tipsShown = tipsShown;
    this.scene = new Scene(this.engine);
  }

  async build(): Promise<void> {
    const { scene, def, progress } = this;
    const sky = def.indoor ? "#8f7bb5" : "#f3ead6";
    scene.clearColor = Color4.FromColor3(Color3.FromHexString(sky), 1);
    scene.ambientColor = Color3.Black();
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = Color3.FromHexString(sky);
    scene.fogStart = 70;
    scene.fogEnd = 330;
    scene.skipPointerMovePicking = true;

    this.physics = await Physics.create(scene, TUNING.camera.probeRadius);
    this.level = buildLevel(scene, def);
    this.physics.step(STEP);

    const entry = def.entries?.[progress.place.entry ?? ""];
    this.arrival = entry
      ? { at: new Vector3(...entry.at), yaw: entry.yaw }
      : { at: new Vector3(...def.spawn), yaw: def.spawnYaw };
    this.hero = new HeroController(scene, this.physics, this.level.movers, this.arrival.at, this.arrival.yaw);
    this.model = new HeroModel(scene);
    this.animator = new HeroAnimator(this.model);
    this.dust = new Dust(scene);
    this.rig = new CameraRig(scene, this.physics, this.hero.body.body);
    this.buildLights();

    const cast = (mesh: AbstractMesh): void => {
      this.shadows.addShadowCaster(mesh, false);
      mesh.onDisposeObservable.addOnce(() => this.shadows.removeShadowCaster(mesh, false));
    };
    const { groundAt } = this.level;
    this.balls = new TennisBalls(scene, def, groundAt, cast);
    this.balls.onBounce = (strength) => this.sfx.bounce(strength);
    this.treats = new Treats(
      scene, def, (x, y, z) => this.floorAt(x, y, z), cast,
      (id) => progress.has(`treat:${def.id}:${id}`),
      (id) => progress.set(`treat:${def.id}:${id}`),
    );
    this.cushions = new Cushions(scene, def, groundAt, cast);
    this.cushions.restore(progress.place.cushion);
    this.grabbits = def.grabbits.map((g, i) => {
      const grabbit = new Grabbit(scene, this.physics, String(i), this.spot(g), cast);
      grabbit.yaw = -Math.PI / 2;
      return grabbit;
    });
    this.enemies = [...this.grabbits, ...this.buildEnemies(cast)];
    for (const e of this.enemies) {
      // Games finished before the Mayor moved in have no flag for him.
      const friend = progress.has(this.friendFlag(e)) || (e instanceof Bongwell && progress.has("bellRung"));
      if (friend) e.befriend();
    }
    this.enemyWorld = this.makeEnemyWorld();
    this.targets = [...this.level.posts, ...this.enemies];
    this.lockOn = new LockOn(this.physics, this.targets);
    this.buildContraptions(cast);

    const bed = this.cushions.current;
    if (bed) this.hero.placeAt(bed.at, bed.yaw);
    this.rig.snapBehind(this.hero.feet, this.hero.yaw);
    this.applySettings();
    this.physics.step(STEP);
    this.draw(0, 1);
    await scene.whenReadyAsync();
  }

  dispose(): void {
    this.hero.body.dispose();
    this.scene.dispose();
  }

  applySettings(): void {
    const rules = DIFFICULTY[this.settings.difficulty];
    this.health.setMax(rules.maxHealth);
    this.hero.stamina.tiredScale = rules.tiredScale;
    for (const e of this.enemies) e.setRules(rules);
  }

  /** Plays on by `dt` seconds of real time. */
  tick(dt: number): void {
    this.handleCameraButtons();
    this.accumulator += dt;
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      this.fixedUpdate();
    }
    this.draw(dt, this.dialogue ? 1 : this.accumulator / STEP);
  }

  /** Redraws without moving on, for menus. */
  still(): void {
    this.draw(0, 1);
  }

  get debugText(): string {
    const meshes = this.scene.getActiveMeshes().length;
    return `${this.engine.getFps().toFixed(0)} fps  ${meshes} meshes\n${this.hero.speed.toFixed(1)} m/s  ${this.hero.stamina.state}`;
  }

  private spot(s: Spot): Vector3 {
    return new Vector3(s.x, s.y ?? this.level.groundAt(s.x, s.z), s.z);
  }

  private floorAt(x: number, y: number, z: number): number {
    return this.physics.raycast(new Vector3(x, y, z), new Vector3(x, y - 40, z))?.point.y ?? this.level.groundAt(x, z);
  }

  /** Sets a story flag and saves. Returns true the first time. */
  private remember(flag: string): boolean {
    if (!this.progress.set(flag)) return false;
    this.ctx.save();
    return true;
  }

  private isOn(signal: string): boolean {
    return this.progress.has(signal) || this.live.has(signal);
  }

  private buildEnemies(cast: (mesh: AbstractMesh) => void): Enemy[] {
    const { scene, physics, def } = this;
    const list: Enemy[] = [];
    for (const m of def.huffmoths ?? []) {
      const at = this.spot(m);
      list.push(new Huffmoth(scene, physics, m.id, at, this.spot(m.lift), cast, new HuffmothBrain({ x: at.x, z: at.z })));
    }
    for (const z of def.snoozles ?? []) {
      const at = this.spot(z);
      list.push(new Snoozle(scene, physics, z.id, at, z.yaw, cast, new SnoozleBrain({ x: at.x, z: at.z }, z.aside)));
    }
    if (def.boss) {
      const { boss } = def;
      const at = this.spot(boss);
      list.push(new Bongwell(scene, physics, boss.id, at, boss.yaw, boss.room, cast, new BongwellBrain({ x: at.x, z: at.z }, boss.aside)));
    }
    return list;
  }

  private buildContraptions(cast: (mesh: AbstractMesh) => void): void {
    const { scene, def, progress } = this;
    for (const n of def.npcs ?? []) {
      const villager = new Villager(scene, n.id, this.spot(n), n.yaw, cast);
      this.villagers.push(villager);
      this.offers.push({ at: villager.at, radius: 2.3, label: "Talk", use: () => this.talkTo(villager) });
    }
    for (const s of def.signs ?? []) {
      const sign = new Sign(scene, cast, this.spot(s), s.yaw, s.text);
      this.offers.push({ at: sign.at, radius: 1.8, label: "Read", use: () => this.say("Sign", [sign.text], sign.at) });
    }
    for (const d of def.doors ?? []) {
      const door = new Door(scene, cast, d, this.spot(d).y);
      this.doors.push(door);
      if (d.locked) {
        if (progress.has(`open:${d.id}`)) door.openNow();
        else this.offers.push({ at: door.at, radius: 2.6, label: "Unlock", use: () => this.unlock(door) });
      } else if (progress.has(`open:${d.id}`) || d.needs?.every((s) => progress.has(s))) {
        door.openNow();
      }
    }
    for (const p of def.plates ?? []) this.plates.push(new Plate(scene, cast, p, this.spot(p).y));
    for (const b of def.blocks ?? []) {
      const block = new PushBlock(scene, cast, b, this.spot(b).y);
      if (progress.has(b.signal)) block.finishNow();
      this.blocks.push(block);
    }
    for (const c of def.chimes ?? []) {
      const chime = new Chime(scene, cast, c.signal, this.spot(c));
      chime.rung = progress.has(c.signal);
      this.chimes.push(chime);
    }
    for (const g of def.glass ?? []) {
      const pane = new Glass(scene, cast, g.signal, this.spot(g), g.size);
      if (progress.has(g.signal)) pane.removeNow();
      this.glass.push(pane);
    }
    for (const c of def.chests ?? []) {
      const chest = new Chest(scene, cast, c.id, c.gives, this.spot(c), c.yaw);
      if (progress.has(`chest:${c.id}`)) chest.openNow();
      else this.offers.push({ at: chest.at, radius: 1.9, label: "Open", use: () => this.openChest(chest) });
      this.chests.push(chest);
    }
    for (const k of def.keys ?? []) {
      if (!progress.has(`key:${k.id}`)) this.keys.push(new FloorKey(scene, cast, k.id, this.spot(k)));
    }
    if (def.bell) {
      const bell = new GreatBell(scene, cast, this.spot(def.bell));
      this.bell = bell;
      this.offers.push({ at: bell.at, radius: 2.6, label: "Ring the bell", when: () => progress.has(MAYOR_FLAG) || progress.has("bellRung"), use: () => this.ringBell(bell) });
    }
    if (def.flag && !progress.has(FLAG_TAKEN)) {
      const flag = new LostFlag(scene, cast, this.spot(def.flag));
      this.lostFlag = flag;
      this.offers.push({ at: flag.at, radius: 2, label: "Take the flag", use: () => this.takeFlag(flag) });
    }
    if (def.flagPole) {
      const pole = new FlagPole(scene, cast, this.spot(def.flagPole));
      this.flagPole = pole;
      if (progress.has(FLAG_PLACED)) pole.raiseNow();
      this.offers.push(
        { at: pole.at, radius: 2.3, label: "Look", when: () => !progress.has(FLAG_TAKEN), use: () => this.say("Flagpole", FLAG_LINES.empty, pole.at) },
        { at: pole.at, radius: 2.3, label: "Place the flag", when: () => carriesFlag(progress), use: () => this.placeFlag(pole) },
      );
    }
    this.model.flag.setEnabled(carriesFlag(progress));
    for (const p of def.portals ?? []) {
      const at = this.spot(p);
      const ring = CreateTorus("portal", { diameter: p.radius * 1.8, thickness: 0.12, tessellation: 32 }, scene);
      ring.position.set(at.x, at.y + 0.06, at.z);
      ring.material = matte(scene, "#f0c04f", 0.5);
    }
    for (const m of this.level.movers) if (m.wakes && progress.has(m.wakes)) m.wakeNow();
    this.whistleRing = CreateTorus("whistleRing", { diameter: 2, thickness: 0.07, tessellation: 48 }, scene);
    this.whistleRing.material = matte(scene, "#fff1c4", 0.7);
    this.whistleRing.setEnabled(false);
  }

  // ---- Talking and using things

  private say(name: string, lines: string[], about: Vector3 | null = null, after: () => void = () => {}): void {
    this.dialogue = { name, lines, page: 0, about, after };
    this.hero.velocity.setAll(0);
    this.hero.previousFeet.copyFrom(this.hero.feet);
    this.hero.previousYaw = this.hero.yaw;
    this.stopAiming();
    this.sfx.talk();
    this.showPage();
  }

  private showPage(): void {
    const d = this.dialogue;
    if (!d) return;
    const more = d.page < d.lines.length - 1;
    this.hud.showDialogue(d.name, d.lines[d.page]!, `${this.keyName("E", "Left button")}:  ${more ? "Next" : "Done"}`);
  }

  /** The action button shares a button with throwing (keyboard) or bopping (gamepad). */
  private takeAction(): boolean {
    return this.input.take(this.input.device === "gamepad" ? "bop" : "throw");
  }

  private updateDialogue(): void {
    const d = this.dialogue;
    if (!d) return;
    const next = [this.takeAction(), this.input.take("jump"), this.input.take("bop")].some(Boolean);
    if (!next) return;
    d.page++;
    if (d.page < d.lines.length) {
      this.sfx.talk();
      this.showPage();
      return;
    }
    this.dialogue = null;
    this.hud.hideDialogue();
    this.input.clearPresses();
    d.after();
  }

  private updateInteract(): void {
    this.offer = null;
    if (this.hero.napping || !this.hero.grounded) return;
    let best = Infinity;
    for (const o of this.offers) {
      const d = Vector3.Distance(o.at, this.hero.feet);
      if (d > o.radius || d > best || o.when?.() === false || !this.hero.isFacing(o.at.x, o.at.z, 1.7)) continue;
      best = d;
      this.offer = o;
    }
    // The same button throws or bops, so a cheeky Grabbit that is closer comes first.
    const armed = this.input.device === "gamepad" || this.progress.balls > 0;
    const threat = armed && this.enemies.some(
      (e) => e.threatening && Vector3.Distance(e.position, this.hero.feet) < Math.min(best, 3),
    );
    if (threat) this.offer = null;
    if (this.offer && this.takeAction()) this.offer.use();
  }

  private retire(at: Vector3): void {
    this.offers = this.offers.filter((o) => o.at !== at);
    this.offer = null;
  }

  private talkTo(v: Villager): void {
    v.greet();
    const lines = talk(v.id, this.progress);
    this.say(NAMES[v.id], lines, v.at, () => {
      if (v.id === "crumb") this.remember("met:crumb");
      if (v.id === "nettie" && this.remember("bridge")) this.wakeMovers();
    });
  }

  private wakeMovers(): void {
    for (const m of this.level.movers) {
      if (m.awake || !m.wakes || !this.isOn(m.wakes)) continue;
      m.awake = true;
      this.sfx.rumble();
    }
  }

  private unlock(door: Door): void {
    if (this.progress.keys < 1) {
      this.sfx.locked();
      this.say("Big door", ["It's locked. There must be a key in this room."], door.at);
      return;
    }
    this.progress.keys--;
    door.open = true;
    this.retire(door.at);
    this.remember(`open:${door.def.id}`);
    this.sfx.found();
  }

  private openChest(chest: Chest): void {
    chest.opened = true;
    this.retire(chest.at);
    this.sfx.found();
    if (chest.gives === "whistle") {
      this.say("Echo Whistle", WHISTLE_LINES(this.keyName("T", "the top button")), chest.at);
      this.progress.set("whistle");
    } else {
      this.treats.scatter(chest.at, 8);
    }
    this.remember(`chest:${chest.id}`);
  }

  private ringBell(bell: GreatBell): void {
    bell.ring();
    this.sfx.bell();
    if (!this.remember("bellRung")) return;
    this.say("The great bell", ENDING_LINES, bell.at, () => this.ctx.finished());
  }

  private takeFlag(flag: LostFlag): void {
    flag.take();
    this.retire(flag.at);
    this.remember(FLAG_TAKEN);
    this.model.flag.setEnabled(true);
    this.sfx.found();
    this.say("The village flag", FLAG_LINES.taken);
  }

  private placeFlag(pole: FlagPole): void {
    pole.raise();
    this.retire(pole.at);
    // Counted before saving, so leaving early cannot lose the reward. The shower is only for show.
    this.progress.treats += FLAG_REWARD;
    this.health.heal(FLAG_REWARD);
    this.remember(FLAG_PLACED);
    this.model.flag.setEnabled(false);
    this.sfx.cheer();
    this.treats.shower(pole.at, FLAG_REWARD);
    this.say("The village flag", FLAG_LINES.placed, pole.at);
  }

  // ---- Whistle, plates, blocks and doors

  private updateWhistle(): void {
    const pressed = this.input.take("whistle");
    this.whistleTime = Math.max(0, this.whistleTime - STEP);
    const { hero } = this;
    if (!pressed || !this.progress.hasWhistle || this.whistleTime > 0) return;
    if (hero.napping || hero.staggered > 0 || hero.rolling || hero.combo.stage !== null) return;
    this.whistleTime = TUNING.whistle.time;
    this.sfx.whistle();
    const reaches = (at: Vector3): boolean => Vector3.Distance(at, hero.feet) < TUNING.whistle.range;
    for (const c of this.chimes) {
      if (!reaches(c.at)) continue;
      c.ring();
      this.sfx.chime();
      this.remember(c.signal);
    }
    for (const g of this.glass) {
      if (g.broken || !reaches(g.at) || !this.canHear(g.at)) continue;
      g.shatter();
      this.sfx.shatter();
      this.remember(g.signal);
    }
    for (const e of this.enemies) if (reaches(e.position)) e.startled(this.enemyWorld);
    this.wakeMovers();
  }

  /** Glass only hears the whistle when nothing solid is in between. */
  private canHear(at: Vector3): boolean {
    const hit = this.physics.raycast(this.eye(), at);
    return !hit || Vector3.Distance(hit.point, at) < 0.6;
  }

  private updateContraptions(): void {
    const { hero } = this;
    const { feet } = hero;
    hero.pace = null;
    for (const b of this.blocks) {
      const was = b.moving;
      if (b.update(STEP, feet, hero.wish, hero.grounded)) {
        this.sfx.click();
        this.remember(b.def.signal);
      }
      if (b.moving) hero.pace = b.pace;
      if (b.moving && !was) this.sfx.scrape();
    }
    this.live.clear();
    for (const p of this.plates) {
      const was = p.pressed;
      const onIt = hero.grounded && p.isOn(feet.x, feet.y, feet.z);
      const blockOnIt = this.blocks.some((b) => p.isOn(b.position.x, p.at.y, b.position.z));
      p.pressed = onIt || blockOnIt || (p.def.sticky && this.progress.has(p.def.signal));
      if (p.pressed) this.live.add(p.def.signal);
      if (p.pressed && !was) {
        this.sfx.click();
        if (p.def.sticky) this.remember(p.def.signal);
        else if (onIt) this.tip("plate", "The plate only stays down while something is on it. Is there anything heavy nearby?");
      }
    }
    for (const d of this.doors) {
      const was = d.open;
      if (!d.def.locked) {
        // Open for good once walked through, so nobody is shut in when a block is not quite on its plate.
        const passed = `open:${d.def.id}`;
        if (d.isInDoorway(feet)) this.remember(passed);
        d.open = this.progress.has(passed) || (d.def.needs?.every((s) => this.isOn(s)) ?? true);
      }
      if (d.open !== was) this.sfx.rumble();
      d.update(STEP, feet);
    }
    for (const k of this.keys) {
      if (k.taken || Vector3.Distance(k.at, feet) > 1.3) continue;
      k.take();
      this.progress.keys++;
      this.remember(`key:${k.id}`);
      this.sfx.found();
      this.hud.toast("You found a key! It must fit the big door.", 4);
    }
  }

  private updatePortals(): void {
    if (this.hero.napping || this.falling > 0) return;
    for (const p of this.def.portals ?? []) {
      const at = this.spot(p);
      if (Math.hypot(at.x - this.hero.feet.x, at.z - this.hero.feet.z) > p.radius) continue;
      if (Math.abs(at.y - this.hero.feet.y) > 1.5) continue;
      this.leaving = true;
      this.ctx.travel(p.to, p.entry);
      return;
    }
  }

  private drawContraptions(dt: number): void {
    for (const v of this.villagers) v.draw(dt, this.drawnFeet);
    for (const d of this.doors) d.draw();
    for (const p of this.plates) p.draw(dt);
    for (const b of this.blocks) b.draw();
    for (const c of this.chimes) c.draw(dt);
    for (const g of this.glass) g.draw(dt);
    for (const c of this.chests) c.draw(dt);
    for (const k of this.keys) k.draw(dt);
    this.bell?.draw(dt);
    this.lostFlag?.draw(dt);
    this.flagPole?.draw(dt);
    // A ring of sound spreads out from the hero.
    const t = 1 - this.whistleTime / TUNING.whistle.time;
    this.whistleRing.setEnabled(this.whistleTime > 0);
    if (this.whistleTime > 0) {
      this.whistleRing.position.copyFrom(this.drawnFeet).addInPlaceFromFloats(0, 1, 0);
      const size = 0.5 + t * 9;
      this.whistleRing.scaling.set(size, 1, size);
    }
  }

  // ---- Lights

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

  private headFor(to: { x: number; z: number }): { x: number; z: number } {
    const dx = to.x - this.hero.feet.x;
    const dz = to.z - this.hero.feet.z;
    const d = Math.hypot(dx, dz);
    return d < 0.15 ? { x: 0, z: 0 } : { x: dx / d, z: dz / d };
  }

  private readIntent(): Intent {
    const blockHeld = this.input.held("block");
    const stick = this.input.move();
    const sin = Math.sin(this.rig.yaw);
    const cos = Math.cos(this.rig.yaw);
    return {
      ...(this.autopilot ? this.headFor(this.autopilot) : { x: stick.x * cos + stick.y * sin, z: -stick.x * sin + stick.y * cos }),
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

  private nearestThreat(range: number): Enemy | null {
    return this.nearestEnemy(range, false);
  }

  private nearestEnemy(range: number, friends: boolean): Enemy | null {
    let best: Enemy | null = null;
    let bestDistance = range;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - this.hero.feet.x, e.z - this.hero.feet.z);
      if ((!friends && !e.active) || d > bestDistance) continue;
      best = e;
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
    if (this.leaving) return;
    if (this.dialogue) {
      this.updateDialogue();
      return;
    }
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
    this.updateInteract();
    if (this.dialogue) return;
    this.updateThrow();
    this.updateWhistle();
    for (const m of this.level.movers) m.update(STEP);
    this.updateContraptions();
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
    for (const e of this.enemies) e.update(STEP, this.enemyWorld);
    this.updatePortals();
  }

  private updateThrow(): void {
    const pressed = this.input.take("throw");
    const held = this.input.held("throw");
    const unable = this.whistleTime > 0 || this.hero.napping || this.hero.staggered > 0 || this.hero.rolling;
    if (pressed && !unable) {
      if (this.progress.balls > 0) this.aimTime = 0;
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
    this.progress.balls--;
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
    const picked = this.balls.update(STEP, feet, TUNING.ball.carry - this.progress.balls);
    if (picked > 0) {
      this.progress.balls += picked;
      this.sfx.ball();
      const key = this.keyName("E", "the left bumper");
      this.tip("ball", `Tennis balls! Press ${key} to throw one, or hold to aim. Grabbits can't resist them.`);
    }
    const found = this.treats.update(STEP, feet);
    if (found > 0) {
      this.progress.treats += found;
      this.health.heal(found);
      this.sfx.treat();
      this.tip("treat", "A treat! Treats also make Tumble feel better.");
    }
    if (this.cushions.update(feet)) {
      this.sfx.rest();
      this.hud.toast("What a comfy cushion! Game saved. Tumble will wake up here after a nap.", 4);
      this.progress.place.cushion = this.cushions.currentIndex;
      this.ctx.save();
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
    for (const t of [...this.level.posts, ...this.enemies]) {
      if (this.struck.has(t)) continue;
      const d = Math.hypot(t.x - feet.x, t.z - feet.z) - ("bulk" in t ? t.bulk : 0);
      if (d > swing.range || Math.abs(t.focus.y - feet.y - 0.9) > 1.3) continue;
      if (d > 0.6 && !this.hero.isFacing(t.x, t.z, swing.arc)) continue;
      this.struck.add(t);
      if ("bopped" in t) t.bopped(this.enemyWorld, swing.knock);
      else t.bop(feet.x, feet.z, swing.knock > 6 ? 0.75 : 0.45);
      this.sfx.bop();
      this.hitPause = 0.05;
      this.dust.burst(t.focus, 5, 0.2, 2.2);
    }
  }

  private friendFlag(e: Enemy): string {
    return `friend:${this.def.id}:${e.id}`;
  }

  private makeEnemyWorld(): EnemyWorld {
    const session = this;
    return {
      hero: this.hero,
      sfx: this.sfx,
      balls: this.balls,
      treats: this.treats,
      get heroAwake() {
        return !session.hero.napping && session.falling <= 0;
      },
      keyName: (keyboard, gamepad) => this.keyName(keyboard, gamepad),
      tip: (id, text) => this.tip(id, text),
      toast: (text) => this.hud.toast(text, 4),
      say: (name, lines, about) => this.say(name, lines, about),
      remember: (flag) => this.remember(flag),
      get hasWhistle() {
        return session.progress.hasWhistle;
      },
      meetHero: (from) => this.meetHero(from),
      reachHero: (from, range) => this.reachHero(from, range),
      stealTreats: (from, amount) => {
        const stolen = Math.min(amount, this.progress.treats);
        if (stolen === 0) return 0;
        this.progress.treats -= stolen;
        this.sfx.snatch();
        this.hero.stagger(from.x, from.z, TUNING.hurt.knock * 0.5);
        this.jolt();
        return stolen;
      },
      hurtHero: (from) => {
        this.health.hurt(1, TUNING.hurt.safeTime);
        this.sfx.hurt();
        this.hero.stagger(from.x, from.z, TUNING.hurt.knock);
        this.jolt();
        if (this.health.empty) this.startNap();
      },
      puff: (at, count) => this.dust.burst(at, count, 0.2, 2),
      befriended: (enemy, message, gift) => {
        this.sfx.cheer();
        this.treats.scatter(enemy.position, gift);
        this.hud.toast(message, 4);
        this.remember(this.friendFlag(enemy));
      },
    };
  }

  private jolt(): void {
    this.animator.onJolt();
    this.stopAiming();
  }

  private reachHero(from: Enemy, range: number): Reach {
    const { feet } = this.hero;
    if (Math.hypot(from.x - feet.x, from.z - feet.z) > range || Math.abs(from.position.y - feet.y) > 1) return "miss";
    return this.meetHero(from);
  }

  private meetHero(from: Enemy): Reach {
    const { hero } = this;
    if (hero.rolling || hero.napping || this.falling > 0) return "miss";
    if (hero.blocking && hero.isFacing(from.x, from.z, TUNING.block.arc)) {
      this.sfx.block();
      this.hitPause = 0.05;
      this.dust.burst(from.focus, 5, 0.2, 2);
      return "blocked";
    }
    return this.health.safe ? "safe" : "hit";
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
    this.hero.placeAt(bed ? bed.at : this.arrival.at, bed ? bed.yaw : this.arrival.yaw);
    this.hero.stamina.reset();
    this.health.refill();
    for (const e of this.enemies) e.reset();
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

  /** `show` is false for steps that nobody will see, when tests run time forward. */
  private draw(dt: number, alpha: number, show = true): void {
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
      pushing: this.blocks.some((b) => b.moving),
      whistling: this.whistleTime > 0,
    });
    // See-through while safe from knocks. Steady, so there is no flashing.
    const solidity = this.health.safe ? 0.6 : 1;
    if (this.model.meshes[0]!.visibility !== solidity) for (const mesh of this.model.meshes) mesh.visibility = solidity;
    this.dust.update(dt);
    this.balls.draw(alpha);
    this.cushions.draw(dt);
    for (const post of this.level.posts) post.draw(dt);
    for (const e of this.enemies) e.draw(dt, alpha);
    this.drawContraptions(dt);

    const look = this.input.takeLook(dt);
    const flip = this.settings.invertY ? -1 : 1;
    this.rig.update(dt, {
      feet: this.drawnFeet,
      heroYaw: yaw,
      velocity: v,
      dashing: hero.stamina.state === "dashing",
      target: this.lockOn.current,
      nearby: this.nearestEnemy(4.5, true) ?? (this.dialogue ? this.dialogue.about : null),
      look: { x: look.x * this.settings.cameraSpeed, y: look.y * this.settings.cameraSpeed * flip },
      reduceMotion: this.settings.reduceMotion,
    });
    // Very close to a wall the hero would fill the screen, so hide it.
    this.model.root.setEnabled(this.rig.distanceToHero > 0.9);

    // Keep the shadow area around the hero, moving in whole metres to avoid shimmer.
    const centre = new Vector3(Math.round(this.drawnFeet.x), Math.round(this.drawnFeet.y), Math.round(this.drawnFeet.z));
    this.sun.position.copyFrom(centre.subtract(this.sun.direction.scale(45)));

    if (!show) return;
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
    this.hud.setStats(this.health.current, this.health.max, this.progress.balls, TUNING.ball.carry, this.progress.treats, this.progress.keys, this.progress.hasWhistle);
    this.hud.setGoal(currentGoal(this.progress, this.def.id));
    const offer = this.dialogue || this.hero.napping || this.leaving ? null : this.offer;
    this.hud.setPrompt(offer ? `${this.keyName("E", "Left button")}:  ${offer.label}` : null);

    const bubbles: Bubble[] = [];
    const say = (text: string, at: Vector3, height: number, mark = false): void => {
      const point = this.toScreen(at.add(new Vector3(0, height, 0)));
      if (point) bubbles.push({ text, at: point, mark });
    };
    for (const e of this.enemies) {
      const bubble = e.bubble(Vector3.Distance(e.position, this.drawnFeet));
      if (bubble) say(bubble.text, e.position, bubble.height, bubble.mark);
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

  /** Read and nudge the level from automated tests. Not used in normal play. */
  testHook() {
    return {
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
        balls: this.progress.balls,
        treats: this.progress.treats,
        napping: this.hero.napping,
        blocking: this.hero.blocking,
        swing: this.hero.combo.stage,
        aiming: this.aim !== null,
        level: this.def.id,
        keys: this.progress.keys,
        flagShown: this.model.flag.isEnabled(false),
        flagRaised: this.flagPole?.raised ?? false,
        flags: [...this.progress.flags],
        goal: currentGoal(this.progress, this.def.id),
        offer: this.offer?.label ?? null,
        talking: this.dialogue !== null,
        leaving: this.leaving,
        cushion: this.cushions.currentIndex,
        blocks: this.blocks.map((b) => b.position.asArray() as [number, number, number]),
        doors: this.doors.map((d) => d.open),
        looseBalls: this.balls.loose.map((b) => b.node.position.asArray() as [number, number, number]),
        enemies: this.enemies.map((e) => ({ id: e.id, state: e.state, at: e.position.asArray() as [number, number, number], active: e.active, phase: e instanceof Bongwell ? e.phase : 0 })),
        grabbits: this.grabbits.map((g) => ({
          state: g.brain.state,
          at: g.walker.position.asArray() as [number, number, number],
          treats: g.brain.treats,
        })),
      }),
      give: (balls: number, treats: number) => {
        this.progress.balls = balls;
        this.progress.treats = treats;
      },
      /** Steers the hero towards a spot, as if by stick. Null hands control back. */
      steer: (to: { x: number; z: number } | null) => {
        this.autopilot = to;
      },
      groundAt: (x: number, z: number) => this.level.groundAt(x, z),
      teleport: (x: number, y: number, z: number, yaw = 0) => {
        this.hero.placeAt(new Vector3(x, y, z), yaw);
        this.rig.snapBehind(this.hero.feet, yaw);
      },
      advance: (seconds: number) => {
        const steps = Math.round(seconds / STEP);
        for (let i = 0; i < steps; i++) {
          if (this.leaving) return;
          this.handleCameraButtons();
          this.fixedUpdate();
          this.draw(STEP, 1, i === steps - 1);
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

