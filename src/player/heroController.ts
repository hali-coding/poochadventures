import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CharacterSupportedState } from "@babylonjs/core/Physics/v2/characterController";
import type { Scene } from "@babylonjs/core/scene";
import type { Physics } from "../engine/physics";
import { Combo } from "../rules/combo";
import { JumpTimer } from "../rules/jumpTimer";
import { approach, approachAngle, damp, wrapAngle } from "../rules/math";
import { Stamina } from "../rules/stamina";
import { TUNING } from "../rules/tuning";
import type { Mover } from "../world/mover";
import { HeroBody } from "./heroBody";

export interface Intent {
  /** Wanted direction in world space, length 0 to 1. */
  x: number;
  z: number;
  dashHeld: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  rollPressed: boolean;
  /** When locked on, the spot the hero keeps facing. */
  faceTarget: { x: number; z: number } | null;
  bopPressed: boolean;
  blockHeld: boolean;
  /** Direction to face while aiming a throw, or null. */
  aimYaw: number | null;
}

export type HeroEvent = "jump" | "land" | "roll" | "dash" | "tired" | "fell" | "swing";

const DOWN = new Vector3(0, -1, 0);
const HALF = TUNING.body.height / 2;
const KEEP = 0.05;

export class HeroController {
  readonly stamina = new Stamina();
  readonly combo = new Combo();
  blocking = false;
  /** Where the player is steering, even if something is in the way. */
  readonly wish = { x: 0, z: 0 };
  /** Set while pushing something heavy: walk exactly like this. */
  pace: { x: number; z: number } | null = null;
  /** Being blown along, metres per second. Cleared after every step. */
  readonly wind = { x: 0, z: 0 };
  /** Upward speed while riding an updraft, or null. Cleared after every step. */
  lift: number | null = null;
  napping = false;
  /** Seconds left of being knocked off balance. */
  staggered = 0;
  readonly velocity = new Vector3();
  /** Feet position now and one step ago, for smooth drawing in between. */
  readonly feet = new Vector3();
  /** About where the eyes are, for others to look at. */
  static readonly FACE_HEIGHT = 1.2;
  readonly previousFeet = new Vector3();
  yaw = 0;
  previousYaw = 0;
  grounded = false;
  /** Seconds since the current roll began, or null. */
  rollTime: number | null = null;
  readonly body: HeroBody;

  private readonly events: HeroEvent[] = [];
  private readonly jumps = new JumpTimer();
  private readonly safeFeet = new Vector3();
  private safeYaw = 0;
  private safeTimer = 0;
  private mover: Mover | null = null;
  private jumping = false;
  private jumpLock = 0;
  private stuckTime = 0;
  private rollCooldown = 0;
  private rollX = 0;
  private rollZ = 1;
  /** Hides the sudden jump in position at steps by easing it out. */
  private readonly stepOffset = new Vector3();

  constructor(
    scene: Scene,
    private readonly physics: Physics,
    private readonly movers: readonly Mover[],
    spawn: Vector3,
    spawnYaw: number,
  ) {
    this.body = new HeroBody(spawn, scene);
    this.safeFeet.copyFrom(spawn);
    this.safeYaw = spawnYaw;
    this.placeAt(spawn, spawnYaw);
  }

  takeEvents(): HeroEvent[] {
    return this.events.splice(0);
  }

  get rolling(): boolean {
    return this.rollTime !== null;
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  get face(): Vector3 {
    return this.feet.add(new Vector3(0, HeroController.FACE_HEIGHT, 0));
  }

  placeAt(feet: Vector3, yaw: number): void {
    this.body.setPosition(new Vector3(feet.x, feet.y + HALF + KEEP, feet.z));
    this.body.setVelocity(Vector3.Zero());
    this.velocity.setAll(0);
    this.yaw = this.previousYaw = yaw;
    this.mover = null;
    this.rollTime = null;
    this.combo.cancel();
    this.blocking = false;
    this.staggered = 0;
    this.stepOffset.setAll(0);
    this.jumping = false;
    this.jumps.reset();
    this.stamina.reset();
    this.syncFeet();
    this.previousFeet.copyFrom(this.feet);
  }

  returnToSafety(): void {
    this.placeAt(this.safeFeet, this.safeYaw);
  }

  /** Knocked back by something at the given spot. */
  stagger(fromX: number, fromZ: number, force: number): void {
    const dx = this.feet.x - fromX;
    const dz = this.feet.z - fromZ;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    this.velocity.x = (dx / d) * force;
    this.velocity.z = (dz / d) * force;
    this.staggered = TUNING.hurt.stagger;
    this.rollTime = null;
    this.combo.cancel();
    const before = this.stamina.state;
    this.stamina.endDash();
    this.reportStamina(before);
  }

  /** Makes the hero tired, as after a dash. */
  tire(): void {
    const before = this.stamina.state;
    this.stamina.tire();
    this.reportStamina(before);
  }

  /** Turns at once, to help a swing connect. */
  faceNow(yaw: number): void {
    this.yaw = yaw;
  }

  /** Whether a spot is in front of the hero, within `arc` radians either side. */
  isFacing(x: number, z: number, arc: number): boolean {
    return Math.abs(wrapAngle(Math.atan2(x - this.feet.x, z - this.feet.z) - this.yaw)) <= arc;
  }

  update(dt: number, wanted: Intent): void {
    this.staggered = Math.max(0, this.staggered - dt);
    const helpless = this.napping || this.staggered > 0;
    const intent: Intent = helpless
      ? {
          ...wanted, x: 0, z: 0, dashHeld: false, jumpPressed: false, rollPressed: false,
          bopPressed: false, blockHeld: false, aimYaw: null, faceTarget: null,
        }
      : wanted;
    this.previousFeet.copyFrom(this.feet);
    this.previousYaw = this.yaw;

    if (this.mover) this.body.setPosition(this.body.getPosition().add(this.mover.stepDelta));

    const support = this.body.checkSupport(dt, DOWN);
    this.jumpLock -= dt;
    const wasGrounded = this.grounded;
    const fallSpeed = -this.velocity.y;
    // Wedged between steep surfaces: allow a jump so nobody is ever trapped.
    const wedged =
      support.supportedState === CharacterSupportedState.SLIDING && Math.abs(this.body.getVelocity().y) < 0.2;
    this.stuckTime = wedged ? this.stuckTime + dt : 0;
    this.grounded =
      this.jumpLock <= 0 &&
      (support.supportedState === CharacterSupportedState.SUPPORTED ||
        this.stuckTime > 0.25 ||
        (wasGrounded && this.floorIsClose()));
    if (this.grounded) {
      this.jumping = false;
      if (!wasGrounded && fallSpeed > 3) this.events.push("land");
    }

    const wantX = intent.x;
    const wantZ = intent.z;
    const want = Math.min(1, Math.hypot(wantX, wantZ));
    this.wish.x = wantX;
    this.wish.z = wantZ;

    this.updateStamina(dt, intent.dashHeld && !intent.blockHeld && intent.aimYaw === null, want > 0.2);
    this.updateRoll(dt, intent, want);
    this.updateCombat(dt, intent);
    this.steer(dt, wantX, wantZ, want, intent.aimYaw !== null);
    if (this.pace && this.grounded && !this.rolling) {
      this.velocity.x = this.pace.x;
      this.velocity.z = this.pace.z;
    }
    this.turn(dt, intent, want);

    this.jumps.update(dt, intent.jumpPressed, this.grounded);
    const jumped = this.lift === null && this.combo.stage === null && this.jumps.tryJump();
    if (this.lift !== null && !this.napping) {
      this.velocity.y = approach(this.velocity.y, this.lift, 50 * dt);
      this.grounded = false;
      this.jumping = false;
      this.jumpLock = 0.1;
    } else if (jumped) {
      this.velocity.y = Math.sqrt(2 * TUNING.jump.gravityUp * TUNING.jump.height);
      this.grounded = false;
      this.jumping = true;
      this.jumpLock = 0.12;
      this.rollTime = null;
      this.events.push("jump");
    } else if (this.grounded) {
      // Follow the slope so hills don't slow the hero or make it bounce.
      const n = support.averageSurfaceNormal;
      this.velocity.y = n.y > 0.5 ? -(n.x * this.velocity.x + n.z * this.velocity.z) / n.y : 0;
    } else {
      this.applyGravity(dt, intent.jumpHeld);
      this.assistLedge(wantX, wantZ, want);
    }

    const before = this.body.getPosition().clone();
    this.body.setVelocity(this.velocity);
    this.body.integrate(dt, support, DOWN);
    const result = this.body.getVelocity();
    // Running into a wall in mid-air must not turn forward speed into height.
    if (!this.grounded) result.y = Math.min(result.y, this.velocity.y);
    this.velocity.copyFrom(result);

    if (this.grounded) {
      this.snapToGround();
      const popped = this.body.getPosition().subtract(before).subtract(result.scale(dt));
      if (popped.length() > 0.06 && popped.length() < 0.8) this.stepOffset.subtractInPlace(popped);
    } else {
      this.mover = null;
    }
    this.stepOffset.scaleInPlace(1 - damp(18, dt));
    this.wind.x = this.wind.z = 0;
    this.lift = null;

    this.syncFeet();
    this.rememberSafeSpot(dt);
    if (this.feet.y < TUNING.fall.killY) this.events.push("fell");
  }

  private updateStamina(dt: number, held: boolean, moving: boolean): void {
    const before = this.stamina.state;
    this.stamina.update(dt, held && !this.rolling, moving);
    this.reportStamina(before);
  }

  private reportStamina(before: string): void {
    const now = this.stamina.state;
    if (now === before) return;
    if (now === "dashing") this.events.push("dash");
    if (now === "tired") this.events.push("tired");
  }

  private updateRoll(dt: number, intent: Intent, want: number): void {
    this.rollCooldown -= dt;
    if (this.rollTime !== null) {
      this.rollTime += dt;
      if (this.rollTime >= TUNING.roll.duration) {
        this.rollTime = null;
        this.rollCooldown = TUNING.roll.cooldown;
      }
    } else if (intent.rollPressed && this.grounded && this.rollCooldown <= 0) {
      const before = this.stamina.state;
      this.stamina.endDash();
      this.reportStamina(before);
      this.rollTime = 0;
      this.rollX = want > 0.2 ? intent.x / want : Math.sin(this.yaw);
      this.rollZ = want > 0.2 ? intent.z / want : Math.cos(this.yaw);
      this.events.push("roll");
    }
  }

  private updateCombat(dt: number, intent: Intent): void {
    if (this.rolling) this.combo.cancel();
    if (this.combo.update(dt, intent.bopPressed && !this.rolling)) {
      const before = this.stamina.state;
      this.stamina.endDash();
      this.reportStamina(before);
      this.events.push("swing");
    }
    this.blocking = intent.blockHeld && this.grounded && !this.rolling && this.combo.stage === null;
  }

  private steer(dt: number, wantX: number, wantZ: number, want: number, aiming: boolean): void {
    const m = TUNING.move;
    if (this.staggered > 0 || this.napping) {
      const keep = Math.exp(-(this.grounded ? 6 : 1) * dt);
      this.velocity.x *= keep;
      this.velocity.z *= keep;
      return;
    }
    if (this.combo.stage !== null && this.grounded) {
      this.velocity.x = Math.sin(this.yaw) * this.combo.lunge;
      this.velocity.z = Math.cos(this.yaw) * this.combo.lunge;
      return;
    }
    if (this.rolling) {
      this.velocity.x = this.rollX * TUNING.roll.speed;
      this.velocity.z = this.rollZ * TUNING.roll.speed;
      return;
    }
    let top: number = m.runSpeed;
    if (this.stamina.state === "dashing") top = m.dashSpeed;
    if (this.stamina.state === "tired") top = this.grounded ? m.tiredSpeed : m.tiredAirSpeed;

    if (this.blocking || aiming) top = Math.min(top, TUNING.block.speed);

    const dx = wantX * top + this.wind.x - this.velocity.x;
    const dz = wantZ * top + this.wind.z - this.velocity.z;
    const gap = Math.hypot(dx, dz);
    if (gap < 1e-5) return;
    const rate = !this.grounded ? m.airAccel : want > 0.05 ? m.groundAccel : m.groundBrake;
    const step = Math.min(1, (rate * dt) / gap);
    this.velocity.x += dx * step;
    this.velocity.z += dz * step;
  }

  private turn(dt: number, intent: Intent, want: number): void {
    const step = TUNING.move.turnSpeed * dt;
    if (this.napping || this.staggered > 0 || this.combo.stage !== null) return;
    if (intent.aimYaw !== null) {
      this.yaw = approachAngle(this.yaw, intent.aimYaw, step * 1.5);
    } else if (this.rolling) {
      this.yaw = approachAngle(this.yaw, Math.atan2(this.rollX, this.rollZ), step * 2);
    } else if (intent.faceTarget && this.stamina.state !== "dashing") {
      const dx = intent.faceTarget.x - this.feet.x;
      const dz = intent.faceTarget.z - this.feet.z;
      this.yaw = approachAngle(this.yaw, Math.atan2(dx, dz), step);
    } else if (want > 0.05 && !this.blocking) {
      this.yaw = approachAngle(this.yaw, Math.atan2(intent.x, intent.z), this.grounded ? step : step * 0.6);
    }
  }

  private applyGravity(dt: number, jumpHeld: boolean): void {
    const j = TUNING.jump;
    let gravity: number = this.velocity.y > 0 ? j.gravityUp : j.gravityDown;
    if (this.jumping && this.velocity.y > 0 && !jumpHeld) gravity *= j.cutMultiplier;
    this.velocity.y = approach(this.velocity.y, -j.maxFallSpeed, gravity * dt);
  }

  /** If a jump only just misses a ledge, hop the hero up onto it. */
  private assistLedge(wantX: number, wantZ: number, want: number): void {
    if (want < 0.3 || this.velocity.y > 1 || this.velocity.y < -12) return;
    const p = this.body.getPosition();
    const footY = p.y - HALF;
    const reach = TUNING.body.radius + 0.22;
    const x = p.x + (wantX / want) * reach;
    const z = p.z + (wantZ / want) * reach;
    const hit = this.physics.raycast(new Vector3(x, footY + 1, z), new Vector3(x, footY, z));
    if (!hit || hit.normal.y < 0.9) return;
    const rise = hit.point.y - footY;
    if (rise < 0.08 || rise > TUNING.jump.ledgeAssist) return;
    this.velocity.y = Math.sqrt(2 * TUNING.jump.gravityUp * (rise + 0.12));
    this.jumping = false;
  }

  /** Keeps the feet down over hill crests and steps, and notes what is underneath. */
  private snapToGround(): void {
    this.mover = null;
    const p = this.body.getPosition();
    const reach = TUNING.body.stepHeight + 0.1;
    const hit = this.physics.sweep(this.body.shape, p, new Vector3(p.x, p.y - reach, p.z), this.body.body);
    if (!hit || hit.normal.y < this.body.maxSlopeCosine) return;
    const gap = hit.fraction * reach - KEEP / hit.normal.y;
    if (gap > 0.01) this.body.setPosition(new Vector3(p.x, p.y - gap, p.z));
    this.mover = this.movers.find((m) => m.body === hit.body) ?? null;
  }

  /** Walkable floor within one step below, even if the body is resting on an edge. */
  private floorIsClose(): boolean {
    const p = this.body.getPosition();
    const hit = this.physics.raycast(p, new Vector3(p.x, p.y - HALF - TUNING.body.stepHeight - 0.1, p.z));
    return hit !== null && hit.normal.y >= this.body.maxSlopeCosine;
  }

  private syncFeet(): void {
    const p = this.body.getPosition();
    this.feet.set(p.x, p.y - HALF - KEEP, p.z).addInPlace(this.stepOffset);
  }

  /** Remembers the last roomy, solid, unmoving spot to return to after a fall. */
  private rememberSafeSpot(dt: number): void {
    this.safeTimer = this.grounded && !this.mover && !this.rolling ? this.safeTimer + dt : 0;
    if (this.safeTimer < 0.2) return;
    this.safeTimer = 0;
    const p = this.body.getPosition();
    const directions: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [x, z] of directions) {
      const at = new Vector3(p.x + x * 0.9, p.y, p.z + z * 0.9);
      const hit = this.physics.raycast(at, new Vector3(at.x, p.y - HALF - 0.8, at.z));
      if (!hit || hit.normal.y < 0.75) return;
    }
    if (p.y - HALF < -0.5) return;
    this.safeFeet.set(p.x, p.y - HALF, p.z);
    this.safeYaw = this.yaw;
  }
}
