import type { BoxDef, Palette } from "./types";

// Pieces for indoor levels: rooms in a straight line, joined by doorways in the middle.

/** Inside width of every room. */
export const ROOM_WIDTH = 16;
/** Too high to jump over, even from the highest step (a jump with a ledge grab gains up to 3 m). */
export const WALL_HEIGHT = 5.8;
const DOOR = 3.6;

export const floor = (from: number, to: number, color: Palette): BoxDef => ({
  at: [0, -1, (from + to) / 2],
  size: [ROOM_WIDTH + 2, 1, to - from],
  color,
});

/** A wall across the building with a doorway in the middle. */
export const divider = (z: number): BoxDef[] =>
  [-1, 1].map((side) => ({
    at: [side * ((ROOM_WIDTH + 2 + DOOR) / 4), 0, z],
    size: [(ROOM_WIDTH + 2 - DOOR) / 2, WALL_HEIGHT, 1],
    color: "stone",
  }));

export const side = (from: number, to: number): BoxDef[] =>
  [-1, 1].map((s) => ({
    at: [s * (ROOM_WIDTH / 2 + 0.5), 0, (from + to) / 2],
    size: [1, WALL_HEIGHT, to - from],
    color: "cream",
  }));

export const door = (id: string, z: number, height = 3.8) => ({ id, x: 0, z, size: [DOOR, height, 0.6] as const });
