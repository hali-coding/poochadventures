import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";

/** Soft matte material, shared by name. */
export function matte(scene: Scene, hex: string, glow = 0): StandardMaterial {
  const name = `matte-${hex}-${glow}`;
  const existing = scene.getMaterialByName(name);
  if (existing) return existing as StandardMaterial;
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = Color3.Black();
  m.emissiveColor = m.diffuseColor.scale(glow);
  return m;
}

/** Builds a mesh from a grid of points: `point(u, v)` with u and v from 0 to 1. */
export function surface(
  name: string,
  scene: Scene,
  cols: number,
  rows: number,
  point: (u: number, v: number) => [number, number, number],
): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) positions.push(...point(c / cols, r / rows));
  }
  const w = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * w + c;
      indices.push(i, i + 1, i + w, i + 1, i + w + 1, i + w);
    }
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  return mesh;
}

/** A box with soft edges and a lighter top, centred on its origin. */
export function roundedBox(
  name: string,
  scene: Scene,
  size: readonly [number, number, number],
  radius: number,
  color: Color3,
): Mesh {
  const r = Math.min(radius, ...size.map((s) => s / 2));
  const inner = size.map((s) => s / 2 - r) as [number, number, number];
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const top = Color3.Lerp(color, Color3.White(), 0.28);
  // Cut lines: round corner, flat middle, round corner.
  const n = 4;
  const cuts = (half: number, flat: number): number[] => {
    const a: number[] = [];
    for (let i = 0; i <= n; i++) a.push(-half + (r * i) / n);
    for (let i = 0; i <= n; i++) a.push(flat + (r * i) / n);
    return a;
  };
  for (let axis = 0; axis < 3; axis++) {
    const ua = (axis + 1) % 3;
    const va = (axis + 2) % 3;
    const us = cuts(size[ua]! / 2, inner[ua]!);
    const vs = cuts(size[va]! / 2, inner[va]!);
    for (const side of [-1, 1]) {
      const start = positions.length / 3;
      for (const v of vs) {
        for (const u of us) {
          const p: [number, number, number] = [0, 0, 0];
          p[axis] = (side * size[axis]!) / 2;
          p[ua] = u;
          p[va] = v;
          const core = p.map((c, i) => Math.min(inner[i]!, Math.max(-inner[i]!, c)));
          const d = p.map((c, i) => c - core[i]!);
          const len = Math.hypot(...d) || 1;
          const nrm = d.map((c) => c / len);
          positions.push(...nrm.map((c, i) => core[i]! + c * r));
          normals.push(...nrm);
          const tint = Color3.Lerp(color, top, Math.max(0, nrm[1]!) ** 3);
          colors.push(tint.r, tint.g, tint.b, 1);
        }
      }
      const w = us.length;
      for (let j = 0; j < vs.length - 1; j++) {
        for (let i = 0; i < w - 1; i++) {
          const a = start + j * w + i;
          if (side > 0) indices.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
          else indices.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
        }
      }
    }
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.colors = colors;
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  return mesh;
}
