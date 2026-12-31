import type { LevelDef, Spot } from "../levels/types";
import { clamp, smoothstep } from "../rules/math";
import { groundHeight } from "./terrain";

/** Same numbers every time, so a level always looks the same. */
export function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Distance from a point to the line between two others. */
function toSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

interface Stretch {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  width: number;
  /** Box around everything the stretch can wear. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const stretches = new WeakMap<LevelDef, Stretch[]>();

function stretchesOf(def: LevelDef): Stretch[] {
  let list = stretches.get(def);
  if (!list) {
    list = (def.paths ?? []).flatMap(({ width, points }) =>
      points.slice(1).map(([bx, bz], i) => {
        const [ax, az] = points[i]!;
        const reach = width + 0.5;
        return {
          ax, az, bx, bz, width,
          minX: Math.min(ax, bx) - reach, maxX: Math.max(ax, bx) + reach,
          minZ: Math.min(az, bz) - reach, maxZ: Math.max(az, bz) + reach,
        };
      }),
    );
    stretches.set(def, list);
  }
  return list;
}

/** How worn the ground is by feet: 0 is fresh grass and 1 the middle of a path. */
export function wornAt(def: LevelDef, x: number, z: number): number {
  let worn = 0;
  for (const s of stretchesOf(def)) {
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
    // Uneven edges, as if made by feet.
    const wobble = 0.22 * Math.sin(x * 1.3 + Math.sin(z * 0.9) * 1.7) + 0.16 * Math.sin(z * 2.1 + x * 0.7);
    const d = toSegment(x, z, s.ax, s.az, s.bx, s.bz) + wobble;
    worn = Math.max(worn, 1 - smoothstep(s.width * 0.25, s.width * 0.62, d));
  }
  return worn;
}

/** Steepest ground that still has grass, as the upward part of its normal. */
const STEEPEST = 0.78;

/** Bare strip along the top of a bank, in metres. Wider than a tuft reaches, so no blade hangs over the edge. */
const EDGE = 0.75;

type HeightAt = (x: number, z: number) => number;

/** Heights measured once on a grid. Much quicker than `groundHeight` for asking many times. */
export function heightMap(def: LevelDef): HeightAt {
  const cell = 0.5;
  const n = Math.ceil(def.size / cell) + 5;
  const start = (-(n - 1) * cell) / 2;
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) heights[j * n + i] = groundHeight(def, start + i * cell, start + j * cell);
  }
  return (x, z) => {
    const u = clamp((x - start) / cell, 0, n - 1.001);
    const v = clamp((z - start) / cell, 0, n - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = j * n + i;
    const near = heights[at]! + (heights[at + 1]! - heights[at]!) * (u - i);
    const far = heights[at + n]! + (heights[at + n + 1]! - heights[at + n]!) * (u - i);
    return near + (far - near) * (v - j);
  };
}

/** Upward direction of the ground at a point. */
export function groundNormal(heightAt: HeightAt, x: number, z: number): [number, number, number] {
  const e = 0.25;
  const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  const l = Math.hypot(dx, 1, dz);
  return [-dx / l, 1 / l, -dz / l];
}

/**
 * Tells how well grass grows at a point, from 0 for not at all to 1 for lush.
 * It keeps clear of the shore, steep banks, paths, and everything that stands on the ground.
 */
export function growthOf(def: LevelDef, heightAt = heightMap(def)): (x: number, z: number) => number {
  const rounds: { x: number; z: number; r: number }[] = [];
  const oblongs: { x: number; z: number; w: number; d: number; cos: number; sin: number }[] = [];
  const round = (spots: readonly Spot[] | undefined, r: number): void => {
    for (const s of spots ?? []) rounds.push({ x: s.x, z: s.z, r });
  };
  const oblong = (x: number, z: number, w: number, d: number, yaw = 0): void => {
    oblongs.push({ x, z, w: w / 2, d: d / 2, cos: Math.cos(yaw), sin: Math.sin(yaw) });
  };
  round(def.cushions, 1.2);
  round(def.baskets, 0.6);
  round(def.signs, 0.15);
  round(def.chests, 0.7);
  round(def.portals, 1.9);
  round(def.plates, 1.1);
  round(def.blocks, 1.4);
  round(def.chimes, 0.6);
  round(def.keys, 0.5);
  round(def.posts, 0.35);
  if (def.flagPole) round([def.flagPole], 0.6);
  for (const t of def.trees) rounds.push({ x: t.x, z: t.z, r: 0.35 * t.scale });
  for (const b of [...def.boxes, ...def.movers]) oblong(b.at[0], b.at[2], b.size[0], b.size[2], b.yaw);
  for (const h of def.houses ?? []) oblong(h.x, h.z, h.size[0] + 0.3, h.size[2] + 0.3, h.yaw);
  for (const d of def.doors ?? []) oblong(d.x, d.z, d.size[0], d.size[2], d.yaw);
  if (def.tower) oblong(def.tower.x, def.tower.z, 9.2, 9.2);
  if (def.fortGate) oblong(def.fortGate.x, def.fortGate.z, 11.4, 3.6, def.fortGate.yaw);

  return (x, z) => {
    let room = Infinity;
    for (const c of rounds) room = Math.min(room, Math.hypot(x - c.x, z - c.z) - c.r);
    for (const o of oblongs) {
      const dx = x - o.x;
      const dz = z - o.z;
      room = Math.min(room, Math.max(Math.abs(dx * o.cos - dz * o.sin) - o.w, Math.abs(dx * o.sin + dz * o.cos) - o.d));
    }
    if (room < 0.25) return 0;
    // Short grass at the top of a bank would hide where the ledge ends, so look a step around.
    let lowest = heightAt(x, z);
    for (const [dx, dz] of [[EDGE, 0], [-EDGE, 0], [0, EDGE], [0, -EDGE]] as const) lowest = Math.min(lowest, heightAt(x + dx, z + dz));
    const dry = smoothstep(-0.3, -0.04, lowest);
    if (dry === 0) return 0;
    const flat = smoothstep(STEEPEST, STEEPEST + 0.1, groundNormal(heightAt, x, z)[1]);
    return dry * flat * (1 - wornAt(def, x, z)) * smoothstep(0.2, 0.6, room);
  };
}

type Tone = [r: number, g: number, b: number];

const tone = (hex: string): Tone => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Tone;
const blend = (a: Tone, b: Tone, t: number): Tone => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Tone;

const LOW = tone("#8fcb6b");
const HIGH = tone("#c5e07f");
const LUSH = tone("#7dbd68");
const EARTH = tone("#d6b483");
const SAND = tone("#f0dba6");
const WET_SAND = tone("#cfae7c");

/**
 * Colour of the ground: grass that varies, worn earth, then sand that is darker where the sea wets it.
 * Blades of grass stay green beside a path, so they use less `earth`.
 */
export function groundTone(def: LevelDef, x: number, z: number, y: number, earth = 0.85): Tone {
  const patches = 0.12 * Math.sin(x * 0.45 + Math.sin(z * 0.3) * 2) * Math.cos(z * 0.4);
  let c = blend(LOW, HIGH, clamp(y / 4.5 + 0.15 + patches, 0, 1));
  const lush = Math.sin(x * 0.19 + Math.sin(z * 0.13) * 2.3) * Math.sin(z * 0.21 + Math.sin(x * 0.11) * 1.9);
  c = blend(c, LUSH, 0.45 * smoothstep(0.1, 0.9, lush));
  c = blend(c, EARTH, earth * wornAt(def, x, z));
  c = blend(c, SAND, clamp(-y * 2.2, 0, 1));
  return blend(c, WET_SAND, 0.8 * smoothstep(1.9, 2.6, -y));
}
