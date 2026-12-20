import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Target } from "../camera/lockOn";
import type { Sfx } from "../engine/sfx";
import type { TennisBalls } from "../items/tennisBalls";
import type { Treats } from "../items/treats";
import type { HeroController } from "../player/heroController";
import type { DifficultyRules } from "../rules/difficulty";

/** What an attack came to. "safe" means the hero was just knocked and can't be again yet. */
export type Reach = "miss" | "blocked" | "safe" | "hit";

/** Everything an enemy may do to the world around it. */
export interface EnemyWorld {
  readonly hero: HeroController;
  readonly sfx: Sfx;
  readonly balls: TennisBalls;
  readonly treats: Treats;
  /** False while the hero naps or is being carried back after a fall. */
  readonly heroAwake: boolean;
  /** Name of a button on whatever the player is using. */
  keyName(keyboard: string, gamepad: string): string;
  /** A message shown only the first time. */
  tip(id: string, text: string): void;
  toast(text: string): void;
  /** Stops play for a few lines of talking. */
  say(name: string, lines: string[], about: Vector3): void;
  /** Sets a story flag. Returns true the first time. */
  remember(flag: string): boolean;
  readonly hasWhistle: boolean;
  /** Tests whether an attack from this enemy gets to the hero. */
  reachHero(from: Enemy, range: number): Reach;
  /** Like reachHero, for attacks that work out for themselves whether they touch. */
  meetHero(from: Enemy): Reach;
  /** Takes up to this many treats, without hurting. Returns how many. */
  stealTreats(from: Enemy, amount: number): number;
  hurtHero(from: { x: number; z: number }): void;
  puff(at: Vector3, count: number): void;
  /** Remembers the new friend and celebrates. */
  befriended(enemy: Enemy, message: string, gift: number): void;
}

export interface EnemyBubble {
  text: string;
  height: number;
  mark?: boolean;
}

/** Someone cute with a bad habit, who can be cheered up. */
export interface Enemy extends Target {
  /** Part of the save flag, so it must never change. */
  readonly id: string;
  readonly position: Vector3;
  readonly state: string;
  /** Extra reach for bopping someone large. */
  readonly bulk: number;
  /** Awake and up to no good. */
  readonly threatening: boolean;
  setRules(rules: DifficultyRules): void;
  update(dt: number, world: EnemyWorld): void;
  bopped(world: EnemyWorld, knock: number): void;
  /** The Echo Whistle sounded nearby. */
  startled(world: EnemyWorld): void;
  /** Already a friend, from a saved game. */
  befriend(): void;
  /** The hero took a nap. Friends stay friends. */
  reset(): void;
  bubble(heroDistance: number): EnemyBubble | null;
  draw(dt: number, alpha: number): void;
}
