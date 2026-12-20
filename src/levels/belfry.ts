import type { BoxDef, LevelDef, Palette } from "./types";

/** Inside width of every room. */
const W = 16;
/** Too high to jump over, even from the highest step (a jump with a ledge grab gains up to 3 m). */
const WALL_HEIGHT = 5.8;
const DOOR = 3.6;

const floor = (from: number, to: number, color: Palette): BoxDef => ({
  at: [0, -1, (from + to) / 2],
  size: [W + 2, 1, to - from],
  color,
});

/** A wall across the building with a doorway in the middle. */
const divider = (z: number): BoxDef[] =>
  [-1, 1].map((side) => ({
    at: [side * ((W + 2 + DOOR) / 4), 0, z],
    size: [(W + 2 - DOOR) / 2, WALL_HEIGHT, 1],
    color: "stone",
  }));

const side = (from: number, to: number): BoxDef[] =>
  [-1, 1].map((s) => ({
    at: [s * (W / 2 + 0.5), 0, (from + to) / 2],
    size: [1, WALL_HEIGHT, to - from],
    color: "cream",
  }));

const door = (id: string, z: number) => ({ id, x: 0, z, size: [DOOR, 3.8, 0.6] as const });

/**
 * The Sleepy Belfry: five rooms in a straight line, then the Mayor and the bell.
 * One idea per room, met safely before it matters.
 */
export const belfry: LevelDef = {
  id: "belfry",
  name: "The Sleepy Belfry",
  indoor: true,
  size: 120,
  spawn: [0, 0.1, -4.5],
  spawnYaw: 0,
  entries: { door: { at: [0, 0.1, -4.5], yaw: 0 } },
  hills: [],
  boxes: [
    floor(-9, 8.5, "sand"),
    floor(8.5, 25.5, "cream"),
    floor(25.5, 42.5, "sand"),
    // The music room has a wide gap in the middle.
    floor(42.5, 50, "cream"),
    floor(60.5, 65.5, "cream"),
    floor(65.5, 82.5, "sand"),
    floor(82.5, 100, "cream"),
    { at: [0, 0, -8.5], size: [W + 2, WALL_HEIGHT, 1], color: "stone" },
    { at: [0, 0, 99.5], size: [W + 2, WALL_HEIGHT, 1], color: "stone" },
    ...side(-9, 100),
    ...[8.5, 25.5, 42.5, 65.5, 82.5].flatMap(divider),
    // Room 3: hop up to the key.
    { at: [-6, 0, 30], size: [3.2, 0.9, 3.2], color: "coral" },
    { at: [-6, 0, 34.4], size: [3.2, 1.6, 3.2], color: "teal" },
    { at: [-6, 0, 38.8], size: [3.2, 2.3, 3.2], color: "coral" },
    // Room 5: the walled lane behind the cracked glass.
    { at: [-3.2, 0, 74], size: [0.6, 4, 10.6], color: "wood" },
    { at: [-5.5, 0, 79.6], size: [5.2, 4, 0.6], color: "wood" },
  ],
  signs: [{ x: 3.2, z: 5, yaw: Math.PI, text: "Some floor plates stay down. Others need something heavy on top." }],
  plates: [
    { x: -4, z: 3, signal: "doorA", sticky: true },
    { x: 4.5, z: 20.5, signal: "blockB", sticky: false },
    { x: -5.6, z: 77, signal: "blockE", sticky: false },
  ],
  blocks: [
    { x: 4.5, z: 13.5, size: 1.8, axis: "z", travel: 7, signal: "blockB" },
    { x: -5.6, z: 70.5, size: 1.8, axis: "z", travel: 6.5, signal: "blockE" },
  ],
  doors: [
    { ...door("doorA", 8.5), needs: ["doorA"] },
    { ...door("doorB", 25.5), needs: ["blockB"] },
    { ...door("doorC", 42.5), locked: true },
    { ...door("doorE", 82.5), needs: ["blockE", "chimeE"] },
  ],
  keys: [{ id: "belfryKey", x: -6, y: 2.3, z: 38.8 }],
  chests: [{ id: "whistle", x: -4, z: 46.5, yaw: Math.PI / 2, gives: "whistle" }],
  chimes: [
    { x: 5.5, z: 47.5, signal: "chimeD" },
    { x: 5.5, z: 77, signal: "chimeE" },
  ],
  glass: [{ x: -3.2, z: 67.35, signal: "glassE", size: [0.25, 4, 2.7] }],
  movers: [{ at: [0, -0.4, 58.5], size: [4, 0.4, 3.6], color: "teal", travel: [0, 0, -6.5], period: 9, wakes: "chimeD" }],
  bell: { x: 0, z: 96.6 },
  portals: [{ x: 0, z: -7.4, radius: 1.2, to: "saltwick", entry: "belfryDoor" }],
  posts: [],
  grabbits: [{ x: 3, z: 36 }],
  // Asleep in the doorway between the gap and room 5: the whistle wakes it, a ball lures it away.
  snoozles: [{ id: "snoozle:door", x: 0, z: 65.5, yaw: Math.PI, aside: { x: 4.2, z: 63 } }],
  boss: { id: "bongwell", x: 0, z: 91, yaw: Math.PI, aside: { x: 5, z: 94 }, room: { x: [-8, 8], z: [84.2, 99] } },
  baskets: [
    { x: 5, z: -3 },
    { x: 6, z: 28.5 },
    { x: -6.6, z: 61.6 },
    { x: 6.8, z: 85 },
  ],
  cushions: [
    { x: -5, z: -3, yaw: 0 },
    { x: 3, z: 28.5, yaw: 0 },
    { x: 3, z: 45, yaw: 0 },
    { x: 5, z: 68.5, yaw: 0 },
    { x: 3.4, z: 79.6, yaw: 0 },
  ],
  treats: [
    { x: -6, z: 12 },
    { x: -6, z: 22 },
    { x: -6, y: 0.9, z: 30 },
    { x: 6, z: 40 },
    { x: -5, z: 63 },
    { x: 5, z: 63 },
    { x: 5.5, z: 72 },
    { x: -5, z: 88 },
    { x: 5, z: 88 },
  ],
  trees: [],
};
