export type Vec3 = readonly [x: number, y: number, z: number];

export type Palette = "stone" | "wood" | "sand" | "coral" | "teal" | "cream";

/** A smooth round hill with a flat-ish top. */
export interface HillDef {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface BoxDef {
  /** Centre of the base of the box. */
  at: Vec3;
  size: Vec3;
  color: Palette;
  /** Turn around the vertical axis, radians. */
  yaw?: number;
  /** Tilt around the box's own X axis, radians. Used for ramps. */
  tilt?: number;
}

export interface MoverDef extends BoxDef {
  /** Where the platform travels to, relative to `at`. */
  travel: Vec3;
  /** Seconds for a full there-and-back trip. */
  period: number;
}

export interface LevelDef {
  name: string;
  /** Side length of the square ground. */
  size: number;
  spawn: Vec3;
  spawnYaw: number;
  hills: readonly HillDef[];
  boxes: readonly BoxDef[];
  movers: readonly MoverDef[];
  /** Practice posts that can be locked on to. */
  posts: readonly { x: number; z: number }[];
  grabbits: readonly { x: number; z: number }[];
  baskets: readonly { x: number; z: number }[];
  /** Cosy cushions where the hero wakes up after a nap. */
  cushions: readonly { x: number; z: number; yaw: number }[];
  treats: readonly { x: number; z: number }[];
  trees: readonly { x: number; z: number; scale: number }[];
}
