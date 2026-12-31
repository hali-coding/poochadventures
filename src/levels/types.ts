export type Vec3 = readonly [x: number, y: number, z: number];

export type Palette = "stone" | "wood" | "sand" | "coral" | "teal" | "cream";

/** A smooth round hill with a flat-ish top. */
export interface HillDef {
  x: number;
  z: number;
  radius: number;
  height: number;
  /** Share of the radius that is flat on top, 0 to 1. */
  flat?: number;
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
  /** Sleeps out of sight below until this flag is set. */
  wakes?: string;
}

/** A water-filled trench running east to west across the island. */
export interface ChannelDef {
  z: number;
  halfWidth: number;
  depth: number;
}

/** A spot on the ground. `y` is only needed when standing on something. */
export interface Spot {
  x: number;
  z: number;
  y?: number;
}

/** Where many feet have worn the grass away. Points are x and z. */
export interface PathDef {
  width: number;
  points: readonly (readonly [x: number, z: number])[];
}

export interface HouseDef extends Spot {
  yaw: number;
  size: Vec3;
  wall: Palette;
  roof: string;
}

export type NpcId = "crumb" | "nettie" | "pip";

export interface DoorDef extends Spot {
  id: string;
  size: Vec3;
  yaw?: number;
  /** Opens once all these signals are on. */
  needs?: readonly string[];
  /** Opens with a key instead. */
  locked?: boolean;
}

/** Something to stand on. Sticky plates stay down. */
export interface PlateDef extends Spot {
  signal: string;
  sticky: boolean;
}

/** A block on a rail, so it can never be pushed somewhere useless. */
export interface BlockDef extends Spot {
  size: number;
  axis: "x" | "z";
  travel: number;
  /** Set for good once the block reaches the end of its rail. */
  signal: string;
}

export interface PortalDef extends Spot {
  radius: number;
  to: LevelId;
  entry: string;
}

export type LevelId = "arena" | "saltwick" | "belfry" | "fort";

export interface LevelDef {
  id: LevelId;
  name: string;
  /** Side length of the square ground. */
  size: number;
  spawn: Vec3;
  spawnYaw: number;
  /** No island, sea or sky: the floor is made of boxes. */
  indoor?: boolean;
  /** Other places to arrive, by name. */
  entries?: Readonly<Record<string, { at: Vec3; yaw: number }>>;
  channels?: readonly ChannelDef[];
  /** Only for looks. */
  paths?: readonly PathDef[];
  houses?: readonly HouseDef[];
  tower?: Spot;
  /** The front of Bunting Fort, with tall banners. It faces +Z before turning. */
  fortGate?: Spot & { yaw: number };
  npcs?: readonly (Spot & { id: NpcId; yaw: number })[];
  signs?: readonly (Spot & { yaw: number; text: string })[];
  doors?: readonly DoorDef[];
  plates?: readonly PlateDef[];
  blocks?: readonly BlockDef[];
  /** Ring when the Echo Whistle sounds nearby. */
  chimes?: readonly (Spot & { signal: string })[];
  /** Cracked glass that the Echo Whistle shatters. */
  glass?: readonly (Spot & { signal: string; size: Vec3 })[];
  chests?: readonly (Spot & { id: string; yaw: number; gives: "whistle" | "treats" })[];
  keys?: readonly (Spot & { id: string })[];
  portals?: readonly PortalDef[];
  bell?: Spot;
  /** The lost village flag, and the pole it belongs on. */
  flag?: Spot;
  flagPole?: Spot;
  hills: readonly HillDef[];
  boxes: readonly BoxDef[];
  movers: readonly MoverDef[];
  /** Practice posts that can be locked on to. */
  posts: readonly { x: number; z: number }[];
  grabbits: readonly Spot[];
  /** `lift` is where it blows upwards once it is a friend. */
  huffmoths?: readonly (Spot & { id: string; lift: Spot })[];
  /** Each one plugs a gap 3.6 m wide. `aside` is where it goes once it is a friend. */
  snoozles?: readonly (Spot & { id: string; yaw: number; aside: Spot })[];
  boss?: Spot & { id: string; yaw: number; aside: Spot; room: { x: readonly [number, number]; z: readonly [number, number] } };
  baskets: readonly Spot[];
  /** Cosy cushions where the hero wakes up after a nap. */
  cushions: readonly (Spot & { yaw: number })[];
  /** Saved games remember treats, cushions and Grabbits by their place in the list, so only add to the end. */
  treats: readonly Spot[];
  trees: readonly { x: number; z: number; scale: number }[];
}
