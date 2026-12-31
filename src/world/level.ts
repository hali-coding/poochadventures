import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import {
  PhysicsShapeBox,
  PhysicsShapeCylinder,
  PhysicsShapeMesh,
} from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import type { Target } from "../camera/lockOn";
import { matte, roundedBox, surface } from "../engine/shapes";
import type { BoxDef, LevelDef, Palette } from "../levels/types";
import { clamp } from "../rules/math";
import { Mover } from "./mover";
import { buildFortGate, buildHouse, buildTower } from "./buildings";
import { solid } from "./solid";
import { groundHeight } from "./terrain";

export const PALETTE: Record<Palette, string> = {
  stone: "#a9a3b8",
  wood: "#b98253",
  sand: "#e3c48d",
  coral: "#ee8a6f",
  teal: "#4fb0a8",
  cream: "#efe0c2",
};

/** A practice post that wobbles when it is bopped. */
export class Post implements Target {
  readonly active = true;
  private wobble = 0;
  private time = 0;
  private axisX = 0;
  private axisZ = 1;

  constructor(readonly x: number, readonly z: number, readonly focus: Vector3, private readonly root: TransformNode) {}

  bop(fromX: number, fromZ: number, strength: number): void {
    const d = Math.max(0.01, Math.hypot(this.x - fromX, this.z - fromZ));
    const cos = Math.cos(this.root.rotation.y);
    const sin = Math.sin(this.root.rotation.y);
    const dx = (this.x - fromX) / d;
    const dz = (this.z - fromZ) / d;
    // Push direction in the post's own frame.
    this.axisX = dx * cos - dz * sin;
    this.axisZ = dx * sin + dz * cos;
    this.wobble = strength;
    this.time = 0;
  }

  draw(dt: number): void {
    this.time += dt;
    this.wobble *= Math.exp(-3.2 * dt);
    const swing = Math.sin(this.time * 17) * this.wobble;
    this.root.rotation.x = this.axisZ * swing;
    this.root.rotation.z = -this.axisX * swing;
  }
}

export interface Level {
  def: LevelDef;
  movers: Mover[];
  posts: Post[];
  casters: AbstractMesh[];
  groundAt(x: number, z: number): number;
}

/** Same scatter every time, so the level always looks the same. */
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildLevel(scene: Scene, def: LevelDef): Level {
  const groundAt = (x: number, z: number): number => groundHeight(def, x, z);
  const casters: AbstractMesh[] = [];

  if (def.indoor) {
    buildDepths(scene);
  } else {
    buildGround(scene, def, groundAt);
    buildSea(scene);
    buildSky(scene);
  }

  const white = matte(scene, "#ffffff");
  const makeBox = (b: BoxDef): Mesh => {
    const mesh = roundedBox("box", scene, b.size, 0.14, Color3.FromHexString(PALETTE[b.color]));
    mesh.material = white;
    mesh.receiveShadows = true;
    casters.push(mesh);
    return mesh;
  };

  for (const b of def.boxes) {
    const mesh = makeBox(b);
    mesh.position.set(b.at[0], b.at[1] + b.size[1] / 2, b.at[2]);
    mesh.rotationQuaternion = Quaternion.RotationYawPitchRoll(b.yaw ?? 0, b.tilt ?? 0, 0);
    if (b.tilt) {
      // Tilted boxes are ramps: lift them so the low end meets the ground.
      mesh.position.y = b.at[1] + (Math.sin(Math.abs(b.tilt)) * b.size[2]) / 2 + b.size[1] / 2;
    }
    solid(scene, mesh, new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(...b.size), scene));
    mesh.freezeWorldMatrix();
  }

  const movers = def.movers.map((m) => new Mover(m, makeBox(m), scene));
  const posts = def.posts.map((p) => buildPost(scene, p.x, groundAt(p.x, p.z), p.z, casters));
  for (const t of def.trees) buildTree(scene, t.x, groundAt(t.x, t.z), t.z, t.scale, casters);
  if (!def.indoor) scatterFlowers(scene, def, groundAt);
  for (const h of def.houses ?? []) buildHouse(scene, h, groundAt(h.x, h.z), casters);
  if (def.fortGate) buildFortGate(scene, def.fortGate, groundAt(def.fortGate.x, def.fortGate.z), casters);
  if (def.tower) buildTower(scene, def.tower.x, groundAt(def.tower.x, def.tower.z), def.tower.z, casters);

  return { def, movers, posts, casters, groundAt };
}

function buildGround(scene: Scene, def: LevelDef, groundAt: (x: number, z: number) => number): void {
  const half = def.size / 2;
  const cells = Math.round(def.size * 1.5);
  const ground = surface("ground", scene, cells, cells, (u, v) => {
    const x = (u * 2 - 1) * half;
    const z = (v * 2 - 1) * half;
    return [x, groundAt(x, z), z];
  });
  const low = Color3.FromHexString("#8fcb6b");
  const high = Color3.FromHexString("#c5e07f");
  const sand = Color3.FromHexString("#f0dba6");
  const positions = ground.getVerticesData(VertexBuffer.PositionKind)!;
  const colors: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    const patches = 0.12 * Math.sin(x * 0.45 + Math.sin(z * 0.3) * 2) * Math.cos(z * 0.4);
    let c = Color3.Lerp(low, high, clamp(y / 4.5 + 0.15 + patches, 0, 1));
    c = Color3.Lerp(c, sand, clamp(-y * 2.2, 0, 1));
    colors.push(c.r, c.g, c.b, 1);
  }
  ground.setVerticesData(VertexBuffer.ColorKind, colors);
  ground.material = matte(scene, "#ffffff");
  ground.receiveShadows = true;
  solid(scene, ground, new PhysicsShapeMesh(ground, scene));
  ground.freezeWorldMatrix();
}

/** What shows below the floors indoors: soft purple dusk instead of a scary drop. */
function buildDepths(scene: Scene): void {
  const depths = CreateDisc("depths", { radius: 380, tessellation: 32 }, scene);
  depths.rotation.x = Math.PI / 2;
  depths.position.y = -5;
  const material = matte(scene, "#8f7bb5", 1);
  material.disableLighting = true; // The same colour as the sky, so it has no visible edge.
  material.fogEnabled = false;
  // Left out of the colour grading, which the sky behind it does not get.
  material.imageProcessingConfiguration = new ImageProcessingConfiguration();
  depths.material = material;
}

function buildSea(scene: Scene): void {
  const sea = CreateDisc("sea", { radius: 380, tessellation: 48 }, scene);
  sea.rotation.x = Math.PI / 2;
  sea.position.y = -2.6;
  sea.material = matte(scene, "#4a9fb8");
}

function buildSky(scene: Scene): void {
  const sky = CreateSphere("sky", { diameter: 740, segments: 12, sideOrientation: Mesh.BACKSIDE }, scene);
  const horizon = Color3.FromHexString("#fdebd0");
  const zenith = Color3.FromHexString("#6fb7e6");
  const positions = sky.getVerticesData(VertexBuffer.PositionKind)!;
  const colors: number[] = [];
  for (let i = 1; i < positions.length; i += 3) {
    const c = Color3.Lerp(horizon, zenith, clamp(positions[i]! / 130, 0, 1));
    colors.push(c.r, c.g, c.b, 1);
  }
  sky.setVerticesData(VertexBuffer.ColorKind, colors);
  const material = matte(scene, "#fffffe");
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.fogEnabled = false;
  sky.material = material;
  sky.infiniteDistance = true;
  sky.isPickable = false;

  const cloud = matte(scene, "#fffdf8", 0.55);
  cloud.fogEnabled = false;
  const random = seededRandom(5);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + random();
    const distance = 130 + random() * 70;
    const x = Math.sin(angle) * distance;
    const y = 42 + random() * 30;
    const z = Math.cos(angle) * distance;
    for (let j = 0; j < 4; j++) {
      const puff = CreateSphere("cloud", { diameter: 14 + random() * 10, segments: 8 }, scene);
      puff.position.set(x + (j - 1.5) * 9, y + random() * 4, z + random() * 6);
      puff.scaling.y = 0.55;
      puff.material = cloud;
      puff.freezeWorldMatrix();
    }
  }
}

/** A straw-stuffed practice post with a hopeful face. */
function buildPost(scene: Scene, x: number, y: number, z: number, casters: AbstractMesh[]): Post {
  const root = new TransformNode("post", scene);
  root.position.set(x, y, z);
  root.rotation.y = Math.atan2(-x, -14 - z); // Face the start.
  const add = (mesh: Mesh, hex: string, px: number, py: number, pz: number): Mesh => {
    mesh.material = matte(scene, hex);
    mesh.parent = root;
    mesh.position.set(px, py, pz);
    casters.push(mesh);
    return mesh;
  };
  add(CreateCylinder("pole", { height: 0.7, diameter: 0.16, tessellation: 12 }, scene), "#8d5f3c", 0, 0.35, 0);
  const sack = add(CreateSphere("sack", { diameter: 0.95, segments: 14 }, scene), "#e9c877", 0, 1.02, 0);
  sack.scaling.y = 1.12;
  add(CreateTorus("belt", { diameter: 0.93, thickness: 0.07, tessellation: 24 }, scene), "#b4553f", 0, 0.88, 0);
  for (const side of [-1, 1]) {
    add(CreateSphere("eye", { diameter: 0.11, segments: 8 }, scene), "#3b2b33", side * 0.16, 1.2, 0.41);
    add(CreateSphere("cheek", { diameter: 0.12, segments: 8 }, scene), "#f0957a", side * 0.27, 1.07, 0.37).scaling.z = 0.4;
    const tuft = add(CreateCylinder("tuft", { height: 0.3, diameterTop: 0, diameterBottom: 0.13 }, scene), "#f5dd96", side * 0.12, 1.62, 0);
    tuft.rotation.z = -side * 0.45;
  }
  const body = new TransformNode("postBody", scene);
  body.position.set(x, y + 0.8, z);
  solid(
    scene,
    body,
    new PhysicsShapeCylinder(new Vector3(0, -0.8, 0), new Vector3(0, 0.8, 0), 0.45, scene),
  );
  return new Post(x, z, new Vector3(x, y + 1.15, z), root);
}

function buildTree(
  scene: Scene,
  x: number,
  y: number,
  z: number,
  scale: number,
  casters: AbstractMesh[],
): void {
  const root = new TransformNode("tree", scene);
  root.position.set(x, y, z);
  root.scaling.setAll(scale);
  root.rotation.y = x * 1.7 + z;
  const trunk = CreateCylinder("trunk", { height: 2.4, diameterTop: 0.34, diameterBottom: 0.6, tessellation: 12 }, scene);
  trunk.position.y = 1.1;
  trunk.material = matte(scene, "#9a6a48");
  const blobs: [number, number, number, number, string][] = [
    [0, 3.1, 0, 2.7, "#5fae62"],
    [0.75, 2.6, 0.35, 1.8, "#6fbd68"],
    [-0.7, 2.7, -0.25, 1.9, "#54a25d"],
    [0.1, 4, 0.1, 1.7, "#86cd74"],
  ];
  const parts = [trunk];
  for (const [bx, by, bz, d, hex] of blobs) {
    const blob = CreateSphere("leaves", { diameter: d, segments: 10 }, scene);
    blob.position.set(bx, by, bz);
    blob.material = matte(scene, hex);
    parts.push(blob);
  }
  for (const p of parts) {
    p.parent = root;
    p.receiveShadows = true;
    casters.push(p);
  }
  const body = new TransformNode("treeBody", scene);
  body.position.set(x, y + 1.5, z);
  solid(
    scene,
    body,
    new PhysicsShapeCylinder(new Vector3(0, -2, 0), new Vector3(0, 1.2, 0), 0.32 * scale, scene),
  );
}

function scatterFlowers(scene: Scene, def: LevelDef, groundAt: (x: number, z: number) => number): void {
  const random = seededRandom(11);
  const tuft = CreateCylinder("grass", { height: 0.32, diameterTop: 0, diameterBottom: 0.12, tessellation: 5 }, scene);
  tuft.material = matte(scene, "#74b858");
  const flowers = ["#fff3d6", "#f7a8a0", "#f6cf5f"].map((hex) => {
    const f = CreateSphere("flower", { diameter: 0.2, segments: 4 }, scene);
    f.material = matte(scene, hex, 0.15);
    return f;
  });
  const sources = [tuft, ...flowers];
  for (const s of sources) s.isVisible = false;
  const count = Math.round(def.size * def.size * 0.05);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * def.size * 0.41;
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    const blocked = def.boxes.some(
      (b) => Math.abs(x - b.at[0]) < b.size[0] / 2 + 0.3 && Math.abs(z - b.at[2]) < b.size[2] / 2 + 0.3,
    );
    const kind = i % 3 ? 0 : 1 + Math.floor(random() * flowers.length);
    const scale = 0.7 + random() * 0.7;
    const tilt = random() * 0.5 - 0.25;
    const built = def.houses?.some((h) => Math.hypot(x - h.x, z - h.z) < 5.5) ?? false;
    if (blocked || built || groundAt(x, z) < -0.1) continue;
    const item = sources[kind]!.createInstance("plant");
    item.position.set(x, groundAt(x, z) + (kind ? 0.12 : 0.13), z);
    item.scaling.setAll(scale);
    if (kind) item.scaling.y = scale * 0.55;
    item.rotation.z = tilt;
    item.freezeWorldMatrix();
  }
}
