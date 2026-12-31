import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsShapeCylinder } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import { matte } from "../engine/shapes";
import { seededRandom } from "./meadow";
import { solid } from "./solid";

/** Round parts of a treetop: centre, diameter and colour. */
const PUFFS: readonly (readonly [x: number, y: number, z: number, d: number, hex: string])[] = [
  [0, 3.1, 0, 2.6, "#5fae62"],
  [0.75, 2.6, 0.35, 1.75, "#6fbd68"],
  [-0.7, 2.7, -0.25, 1.85, "#54a25d"],
  [-0.15, 2.75, 0.75, 1.55, "#66b565"],
  [0.25, 2.8, -0.75, 1.6, "#5aa85f"],
  [0.1, 3.95, 0.1, 1.65, "#86cd74"],
];
/** Height around which a treetop sways. */
const PIVOT = 1.6;

/** One mesh with round puffs and a coat of leaves that breaks up their outline. */
function buildCrown(scene: Scene, seed: number): Mesh {
  const random = seededRandom(seed);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const point = (p: Vector3, n: Vector3, c: Color3, light: number): number => {
    positions.push(p.x, p.y - PIVOT, p.z);
    normals.push(n.x, n.y, n.z);
    // Lighter towards the top of the tree.
    const l = light * (0.88 + 0.07 * (p.y - 1.6));
    colors.push(c.r * l, c.g * l, c.b * l, 1);
    return positions.length / 3 - 1;
  };
  for (const [x, y, z, d, hex] of PUFFS) {
    const centre = new Vector3(x, y, z);
    const color = Color3.FromHexString(hex);
    const r = d / 2;
    const [rows, cols] = [8, 14];
    const start = positions.length / 3;
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= cols; j++) {
        const [a, b] = [(i / rows) * Math.PI, (j / cols) * Math.PI * 2];
        const n = new Vector3(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b));
        point(centre.add(n.scale(r * 0.94)), n, color, 0.94);
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const at = start + i * (cols + 1) + j;
        indices.push(at, at + cols + 1, at + 1, at + 1, at + cols + 1, at + cols + 2);
      }
    }
    const leaves = Math.round(105 * r * r);
    for (let i = 0; i < leaves; i++) {
      // An even spread over the ball, with a little luck.
      const h = 1 - (2 * (i + random())) / leaves;
      const turn = i * 2.39996 + random() * 0.6;
      const flat = Math.sqrt(1 - h * h);
      const n = new Vector3(flat * Math.cos(turn), h, flat * Math.sin(turn));
      const at = centre.add(n.scale(r * 0.93));
      if (PUFFS.some(([ox, oy, oz, od]) => Vector3.Distance(at, new Vector3(ox, oy, oz)) < od * 0.43)) continue;
      const side = Vector3.Cross(n, new Vector3(random() - 0.5, random() - 0.5, random() - 0.5)).normalize();
      const along = Vector3.Cross(side, n);
      const size = 0.2 + random() * 0.1;
      // Leaves lie almost flat and lift at the tip.
      const tip = at.add(along.scale(size * 1.5)).add(n.scale(size * (0.35 + random() * 0.5)));
      const middle = at.add(along.scale(size * 0.7)).add(n.scale(size * 0.4));
      const light = 0.94 + random() * 0.2;
      const [a, b, c, e] = [
        point(at, n, color, light * 0.95),
        point(middle.add(side.scale(size * 0.5)), n, color, light),
        point(middle.subtract(side.scale(size * 0.5)), n, color, light),
        point(tip, n, color, light * 1.06),
      ];
      indices.push(a, b, c, b, e, c);
    }
  }
  const crown = new Mesh("leaves", scene);
  Object.assign(new VertexData(), { positions, normals, colors, indices }).applyToMesh(crown);
  return crown;
}

/** Builds a tree and returns its top, which sways in the wind. */
export function buildTree(scene: Scene, x: number, y: number, z: number, scale: number, casters: AbstractMesh[]): TransformNode {
  const root = new TransformNode("tree", scene);
  root.position.set(x, y, z);
  root.scaling.setAll(scale);
  root.rotation.y = x * 1.7 + z;
  const trunk = CreateCylinder("trunk", { height: 2.4, diameterTop: 0.34, diameterBottom: 0.6, tessellation: 12 }, scene);
  trunk.position.y = 1.1;
  trunk.material = matte(scene, "#9a6a48");
  const crown = buildCrown(scene, Math.round(Math.abs(x * 71 + z * 13)) + 1);
  crown.position.y = PIVOT;
  let material = scene.getMaterialByName("leaves") as StandardMaterial | null;
  if (!material) {
    material = new StandardMaterial("leaves", scene);
    material.specularColor = Color3.Black();
    material.backFaceCulling = false;
  }
  crown.material = material;
  for (const p of [trunk, crown]) {
    p.parent = root;
    p.receiveShadows = true;
    casters.push(p);
  }
  const body = new TransformNode("treeBody", scene);
  body.position.set(x, y + 1.5, z);
  solid(scene, body, new PhysicsShapeCylinder(new Vector3(0, -2, 0), new Vector3(0, 1.2, 0), 0.32 * scale, scene));
  return crown;
}
