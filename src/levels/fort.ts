import { ROOM_WIDTH, WALL_HEIGHT, divider, door, floor, side } from "./rooms";
import type { LevelDef } from "./types";

/** Taller than the Belfry's doors, so nobody can hop over one from the steps in room 4. */
const DOOR_HEIGHT = 5.6;

/**
 * Bunting Fort: capture the flag. Five rooms in a straight line, with the flag at the far end and its pole in the first.
 * It can be played before the Echo Whistle is found, so nothing here may need it. Every signal starts with "fort:",
 * because saved games keep the signals of all levels together.
 */
export const fort: LevelDef = {
  id: "fort",
  name: "Bunting Fort",
  indoor: true,
  size: 120,
  spawn: [0, 0.1, -4.5],
  spawnYaw: 0,
  entries: { door: { at: [0, 0.1, -4.5], yaw: 0 } },
  hills: [],
  boxes: [
    floor(-9, 8.5, "cream"),
    floor(8.5, 25.5, "sand"),
    // Room 3 has a wide gap in the middle.
    floor(25.5, 33, "cream"),
    floor(43.5, 48.5, "cream"),
    floor(48.5, 65.5, "sand"),
    floor(65.5, 83, "cream"),
    { at: [0, 0, -8.5], size: [ROOM_WIDTH + 2, WALL_HEIGHT, 1], color: "stone" },
    { at: [0, 0, 82.5], size: [ROOM_WIDTH + 2, WALL_HEIGHT, 1], color: "stone" },
    ...side(-9, 83),
    ...[8.5, 25.5, 48.5, 65.5].flatMap(divider),
    // Room 4: hop up to the high plate.
    { at: [-6, 0, 52.5], size: [3.2, 0.9, 3.2], color: "coral" },
    { at: [-6, 0, 56.9], size: [3.2, 1.6, 3.2], color: "teal" },
    { at: [-6, 0, 61.3], size: [3.2, 2.3, 3.2], color: "coral" },
    // Room 5: up to the flag.
    { at: [5, 0, 70.5], size: [3.2, 0.9, 3.2], color: "teal" },
    { at: [5, 0, 75], size: [3.2, 1.7, 3.2], color: "coral" },
    { at: [0, 0, 78.5], size: [4.4, 2.5, 4.4], color: "teal" },
  ],
  signs: [{ x: 6.6, z: 2, yaw: Math.PI, text: "Find the flag. Bring it back to this pole. Everybody cheers. Those are all the rules!" }],
  flagPole: { x: 3.8, z: 3.8 },
  flag: { x: 0, y: 2.5, z: 79.2 },
  plates: [
    { x: -4, z: 3, signal: "fort:plate", sticky: true },
    { x: 3.8, z: 17, signal: "fort:block", sticky: false },
    { x: -6, y: 2.3, z: 61.3, signal: "fort:high", sticky: true },
    { x: 5.4, z: 61, signal: "fort:low", sticky: true },
  ],
  blocks: [{ x: -3.7, z: 17, size: 1.8, axis: "x", travel: 7.5, signal: "fort:block" }],
  doors: [
    { ...door("fort:doorA", 8.5, DOOR_HEIGHT), needs: ["fort:plate"] },
    { ...door("fort:doorB", 25.5, DOOR_HEIGHT), needs: ["fort:block"] },
    { ...door("fort:doorD", 65.5, DOOR_HEIGHT), needs: ["fort:high", "fort:low"] },
  ],
  movers: [{ at: [0, -0.4, 41.5], size: [4, 0.4, 3.6], color: "teal", travel: [0, 0, -6.5], period: 9 }],
  portals: [{ x: 0, z: -7.4, radius: 1.2, to: "saltwick", entry: "fortGate" }],
  posts: [],
  grabbits: [
    { x: 3.5, z: 22 },
    { x: 4.5, z: 58 },
  ],
  baskets: [
    { x: 5, z: -4 },
    { x: -6, z: 11 },
    { x: 6, z: 50.5 },
  ],
  cushions: [
    { x: -5, z: -3, yaw: 0 },
    { x: 4, z: 28, yaw: 0 },
    { x: 3.2, z: 50.8, yaw: 0 },
    { x: -5, z: 68, yaw: 0 },
  ],
  treats: [
    { x: 6, z: 12 },
    { x: -6, z: 22 },
    { x: -5, z: 29 },
    { x: 5, z: 46 },
    { x: -5, z: 46 },
    { x: -6, y: 0.9, z: 52.5 },
    { x: -5, z: 73 },
    { x: -5, z: 78 },
    { x: 5, y: 0.9, z: 70.5 },
  ],
  trees: [],
};
