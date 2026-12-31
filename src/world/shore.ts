/**
 * Distance from every point of a square grid to the nearest shore, in metres. Points on land get 0.
 * `depthAt` gives the depth of the water, negative on land.
 */
export function shoreDistances(points: number, size: number, depthAt: (x: number, z: number) => number): Float32Array {
  const step = size / (points - 1);
  const depth = new Float32Array(points * points);
  for (let j = 0; j < points; j++) {
    for (let i = 0; i < points; i++) depth[j * points + i] = depthAt(i * step - size / 2, j * step - size / 2);
  }
  const distance = new Float32Array(points * points).fill(Infinity);
  const steps = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  for (let j = 0; j < points; j++) {
    for (let i = 0; i < points; i++) {
      const at = j * points + i;
      const here = depth[at]!;
      if (here <= 0) {
        distance[at] = 0;
        continue;
      }
      // Next to land, find where between the two points the shore runs, so that it looks smooth.
      for (const [di, dj] of steps) {
        const x = i + di;
        const y = j + dj;
        if (x < 0 || y < 0 || x >= points || y >= points) continue;
        const there = depth[y * points + x]!;
        if (there <= 0) distance[at] = Math.min(distance[at]!, (step * here) / (here - there));
      }
    }
  }
  // Spread the distances over the grid, once from each corner.
  const reach = (at: number, i: number, j: number, di: number, dj: number, length: number): void => {
    const x = i + di;
    const y = j + dj;
    if (x >= 0 && y >= 0 && x < points && y < points) distance[at] = Math.min(distance[at]!, distance[y * points + x]! + length);
  };
  const near = step;
  const across = step * Math.SQRT2;
  for (const way of [1, -1]) {
    for (let n = 0; n < points * points; n++) {
      const at = way > 0 ? n : points * points - 1 - n;
      const i = at % points;
      const j = (at - i) / points;
      reach(at, i, j, -way, 0, near);
      reach(at, i, j, 0, -way, near);
      reach(at, i, j, -way, -way, across);
      reach(at, i, j, way, -way, across);
    }
  }
  return distance;
}
