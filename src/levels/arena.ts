import type { BoxDef, LevelDef } from "./types";

/** Four wide steps up to a deck, each low enough to walk up. */
const steps: BoxDef[] = [0, 1, 2, 3].map((i) => ({
  at: [-12, 0, -2 + i * 1.1],
  size: [4, 0.35 * (i + 1), 1.1],
  color: "sand",
}));

/** Milestone 1 test arena: one of everything that movement has to cope with. */
export const arena: LevelDef = {
  id: "arena",
  name: "Practice Paddock",
  size: 92,
  spawn: [0, 0.1, -14],
  spawnYaw: 0,
  paths: [
    { width: 2.4, points: [[0, -18], [0.4, -8], [0, 1.5]] },
    { width: 2, points: [[-4, 6], [0, 2], [4.5, 5]] },
  ],
  hills: [
    { x: 16, z: 14, radius: 15, height: 4 },
    { x: 25, z: 2, radius: 11, height: 2.2 },
    { x: -20, z: -20, radius: 13, height: 2.6 },
    { x: 4, z: -27, radius: 10, height: 1.5 },
  ],
  boxes: [
    ...steps,
    { at: [-12, 0, 4.85], size: [5, 1.4, 4.2], color: "cream" },
    // Jumping course: gaps of 2 to 2.5 m, rising gently.
    { at: [-12, 0, 11.5], size: [4, 2, 4], color: "coral" },
    { at: [-6, 0, 13], size: [3.6, 2.8, 3.6], color: "teal" },
    { at: [-1, 0, 17], size: [3.6, 3.6, 3.6], color: "coral" },
    // Far side of the moving platform.
    { at: [-1, 0, 31], size: [6, 3.6, 5], color: "cream" },
    // Ramp and the deck it leads to.
    { at: [10, -0.35, -8.2], size: [3.5, 0.4, 7], color: "wood", tilt: -0.3 },
    { at: [10, 0, -3], size: [5, 1.95, 4.6], color: "wood" },
    // Narrow alley and corner for testing the camera against walls.
    { at: [-27, 0, 4], size: [0.8, 4, 10], color: "stone" },
    { at: [-22.5, 0, 4], size: [0.8, 4, 10], color: "stone" },
    { at: [-24.75, 0, 9.4], size: [5.3, 4, 0.8], color: "stone" },
    // Low crates: hop over or walk round.
    { at: [4, 0, -4], size: [1.2, 1, 1.2], color: "wood", yaw: 0.3 },
    { at: [5.4, 0, -5], size: [1, 0.8, 1], color: "wood", yaw: -0.2 },
    // Grabbit's nook: a wide walled pocket with a stash of treats at the far end.
    { at: [23.5, 0, -21.6], size: [13, 1.5, 0.8], color: "sand" },
    { at: [23.5, 0, -12.4], size: [13, 1.5, 0.8], color: "sand" },
    { at: [30.4, 0, -17], size: [0.8, 1.5, 10], color: "sand" },
  ],
  movers: [
    { at: [-1, 3.2, 21], size: [3.4, 0.4, 3.4], color: "teal", travel: [0, 0, 5.4], period: 9 },
    { at: [-6.5, 0.15, 23], size: [3, 0.4, 3], color: "coral", travel: [0, 3, 0], period: 8 },
  ],
  posts: [
    { x: 0, z: 2 },
    { x: 4.5, z: 5 },
    { x: -4, z: 6 },
  ],
  grabbits: [
    { x: 23, z: -17 },
    { x: -19, z: 20 },
  ],
  baskets: [
    { x: 4, z: -12.5 },
    { x: 14, z: -13.5 },
  ],
  cushions: [
    { x: -3.5, z: -16, yaw: 0.5 },
    { x: 13, z: -20, yaw: 1.2 },
  ],
  treats: [
    { x: 2, z: -9 },
    { x: 8, z: -13 },
    { x: 11, z: -16 },
    { x: 16, z: 14 },
    { x: 25, z: 3 },
    { x: -20, z: -20 },
    { x: -24.7, z: 7.5 },
    // Grabbit's stash.
    { x: 28.4, z: -19 },
    { x: 29, z: -18 },
    { x: 28.4, z: -17 },
    { x: 29, z: -16 },
    { x: 28.4, z: -15 },
    { x: 27.4, z: -16 },
    { x: 27.4, z: -18 },
  ],
  trees: [
    { x: -32, z: -8, scale: 1.2 },
    { x: -29, z: -13, scale: 0.9 },
    { x: 35, z: -11, scale: 1.1 },
    { x: 24, z: -27, scale: 1.3 },
    { x: 33, z: 12, scale: 1 },
    { x: 12, z: 32, scale: 1.2 },
    { x: -16, z: 29, scale: 1 },
    { x: -24, z: 22, scale: 1.25 },
    { x: -8, z: -32, scale: 1 },
    { x: 15, z: -31, scale: 0.95 },
  ],
};
