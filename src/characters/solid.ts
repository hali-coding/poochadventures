/** Plain maths for the soft shapes that characters are made of, and for melting them together. */

export type Triple = [number, number, number];
/** The outline of a round shape, as [radius, height] pairs from one end to the other. */
export type Outline = readonly (readonly [number, number])[];

export interface Shape {
  positions: number[];
  normals: number[];
  indices: number[];
}

const TAU = Math.PI * 2;

/** A ball one metre across. */
export function ballOutline(rows: number): Outline {
  return Array.from({ length: rows + 1 }, (_, i) => {
    const a = (i / rows) * Math.PI;
    return [i === 0 || i === rows ? 0 : Math.sin(a) / 2, -Math.cos(a) / 2] as const;
  });
}

/** A limb with a round end centred on each of two heights, so two limbs that share an end always join smoothly. */
export function limbOutline(low: number, lowRadius: number, high: number, highRadius: number, rows = 6): Outline {
  // Where a straight side touches both round ends.
  const tilt = Math.asin(Math.max(-0.95, Math.min(0.95, (lowRadius - highRadius) / Math.max(0.001, high - low))));
  const end = (y: number, r: number, from: number, to: number): (readonly [number, number])[] =>
    Array.from({ length: rows + 1 }, (_, i) => {
      const a = from + ((to - from) * i) / rows;
      return [Math.max(0, Math.cos(a) * r), y + Math.sin(a) * r] as const;
    });
  const points = [...end(low, lowRadius, -Math.PI / 2, tilt), ...end(high, highRadius, tilt, Math.PI / 2)];
  points[0] = [0, low - lowRadius];
  points[points.length - 1] = [0, high + highRadius];
  return points;
}

/** A drum or cone with softened rims, centred on its origin. */
export function drumOutline(height: number, top: number, bottom: number): Outline {
  const soft = Math.min(height * 0.3, Math.max(top, bottom) * 0.09, 0.03);
  const h = height / 2;
  const slope = (top - bottom) / height;
  const rim = (r: number, y: number, way: 1 | -1): (readonly [number, number])[] => {
    if (r <= soft) return [[r * 0.6, y - way * soft * 0.5], [0, y]];
    const side = r - way * slope * soft;
    return [[side, y - way * soft], [r - soft * 0.3, y - way * soft * 0.3], [r - soft, y], [0, y]];
  };
  return [...rim(bottom, -h, -1).reverse(), ...rim(top, h, 1)];
}

/** Turns an outline around the height axis. Outlines that end away from the axis get an inside too. */
export function turn(outline: Outline, columns: number): Shape {
  const shape: Shape = { positions: [], normals: [], indices: [] };
  const slopes = outline.map((p, i): readonly [number, number] => {
    const a = outline[Math.max(0, i - 1)]!;
    const b = outline[Math.min(outline.length - 1, i + 1)]!;
    if (p[0] < 1e-6) return [0, i === 0 ? -1 : 1];
    const n = [b[1] - a[1], a[0] - b[0]] as const;
    const length = Math.hypot(...n) || 1;
    return [n[0] / length, n[1] / length];
  });
  outline.forEach(([r, y], i) => {
    const [out, up] = slopes[i]!;
    for (let c = 0; c <= columns; c++) {
      const a = (c / columns) * TAU;
      shape.positions.push(Math.sin(a) * r, y, Math.cos(a) * r);
      shape.normals.push(Math.sin(a) * out, up, Math.cos(a) * out);
    }
  });
  const w = columns + 1;
  for (let i = 0; i < outline.length - 1; i++) {
    for (let c = 0; c < columns; c++) {
      const a = i * w + c;
      if (outline[i + 1]![0] > 1e-6) shape.indices.push(a, a + w, a + w + 1);
      if (outline[i]![0] > 1e-6) shape.indices.push(a, a + w + 1, a + 1);
    }
  }
  const closed = outline[0]![0] < 1e-6 && outline.at(-1)![0] < 1e-6;
  return closed ? shape : withInside(shape);
}

/** Adds the same surface facing the other way. */
export function withInside({ positions, normals, indices }: Shape): Shape {
  const n = positions.length / 3;
  const inside: number[] = [];
  for (let i = 0; i < indices.length; i += 3) inside.push(indices[i]! + n, indices[i + 2]! + n, indices[i + 1]! + n);
  return { positions: [...positions, ...positions], normals: [...normals, ...normals.map((v) => -v)], indices: [...indices, ...inside] };
}

/** Distance from a point to the surface, below zero inside. */
export type Distance = (x: number, y: number, z: number) => number;

/** Close to exact near the surface, which is all that melting needs. */
export function ellipsoid(size: Triple): Distance {
  const [a, b, c] = size.map((s) => s / 2) as Triple;
  return (x, y, z) => {
    const [u, v, w] = [x / a, y / b, z / c];
    const near = Math.sqrt(u * u + v * v + w * w);
    const [p, q, r] = [u / a, v / b, w / c];
    const steep = Math.sqrt(p * p + q * q + r * r);
    return steep < 1e-6 ? -Math.min(a, b, c) : (near * (near - 1)) / steep;
  };
}

export function turned(outline: Outline): Distance {
  return (x, y, z) => {
    const r = Math.sqrt(x * x + z * z);
    let best = Infinity;
    let inside = false;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i]!;
      const b = outline[(i + 1) % outline.length]!;
      if (a[1] > y !== b[1] > y && r < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      if (i === outline.length - 1) break; // The way back runs along the axis, which is not a surface.
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((r - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1)));
      const [dx, dy] = [r - a[0] - ex * t, y - a[1] - ey * t];
      best = Math.min(best, dx * dx + dy * dy);
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
  };
}

/** The smaller of two distances, rounded off where they are within `soft` of each other. */
export function softMin(a: number, b: number, soft: number): number {
  if (Math.abs(a - b) >= soft) return Math.min(a, b);
  const h = 1 - Math.abs(a - b) / soft;
  return Math.min(a, b) - (h * h * soft) / 4;
}

export interface Melted {
  at: Triple;
  normal: Triple;
  /** How much of each solid's colour shows here. They add up to 1. */
  share: number[];
}

/**
 * Moves a point on one solid to the smooth skin around all of them.
 * Returns null where the others are too far away, or the point too deep inside them, to matter.
 */
export function melt(at: Triple, own: number, solids: readonly Distance[], soft: number, blend: number): Melted | null {
  const near = solids.map((d) => d(...at));
  let others = Infinity;
  near.forEach((d, i) => i !== own && (others = Math.min(others, d)));
  if (others > soft || others < -soft * 0.8) return null;
  // Points move less than `soft`, so shapes further away than this can't matter.
  const close = solids.filter((_, i) => near[i]! < soft * 3);
  const skin = (x: number, y: number, z: number): number => {
    let d = Infinity;
    for (const s of close) d = softMin(d, s(x, y, z), soft);
    return d;
  };
  const p: Triple = [at[0], at[1], at[2]];
  const e = soft * 0.02;
  let normal: Triple = [0, 1, 0];
  // Each round finds the way out and steps to the skin. The last one only finds the way out.
  for (let i = 0; i < 4; i++) {
    const [x, y, z] = p;
    const d = skin(x, y, z);
    const [gx, gy, gz] = [skin(x + e, y, z) - d, skin(x, y + e, z) - d, skin(x, y, z + e) - d];
    const length = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    normal = [gx / length, gy / length, gz / length];
    if (i === 3) break;
    const step = Math.max(-soft, Math.min(soft, d));
    for (let k = 0; k < 3; k++) p[k]! -= normal[k]! * step;
  }
  const end = solids.map((d) => d(...p));
  const least = Math.min(...end);
  const weight = end.map((d) => Math.max(0, 1 - (d - least) / blend) ** 2);
  const total = weight.reduce((a, b) => a + b, 0);
  return { at: p, normal, share: weight.map((w) => w / total) };
}
