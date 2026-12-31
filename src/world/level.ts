import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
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
import { Meadow, groundSpeckle } from "./grass";
import { groundTone, seededRandom } from "./meadow";
import { solid } from "./solid";
import { groundHeight } from "./terrain";
import { buildTree } from "./trees";
import { Water } from "./water";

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
  /** Null indoors. */
  water: Water | null;
  /** Null indoors. */
  meadow: Meadow | null;
  groundAt(x: number, z: number): number;
}

export function buildLevel(scene: Scene, def: LevelDef): Level {
  const groundAt = (x: number, z: number): number => groundHeight(def, x, z);
  const casters: AbstractMesh[] = [];
  let water: Water | null = null;

  if (def.indoor) {
    buildDepths(scene);
  } else {
    water = new Water(scene, def, [buildGround(scene, def, groundAt), ...buildSky(scene)]);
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
  const crowns = def.trees.map((t) => buildTree(scene, t.x, groundAt(t.x, t.z), t.z, t.scale, casters));
  const meadow = def.indoor ? null : new Meadow(scene, def, crowns);
  for (const h of def.houses ?? []) buildHouse(scene, h, groundAt(h.x, h.z), casters);
  if (def.fortGate) buildFortGate(scene, def.fortGate, groundAt(def.fortGate.x, def.fortGate.z), casters);
  if (def.tower) buildTower(scene, def.tower.x, groundAt(def.tower.x, def.tower.z), def.tower.z, casters);

  return { def, movers, posts, casters, water, meadow, groundAt };
}

function buildGround(scene: Scene, def: LevelDef, groundAt: (x: number, z: number) => number): Mesh {
  const half = def.size / 2;
  const cells = Math.round(def.size * 1.5);
  const ground = surface("ground", scene, cells, cells, (u, v) => {
    const x = (u * 2 - 1) * half;
    const z = (v * 2 - 1) * half;
    return [x, groundAt(x, z), z];
  });
  const positions = ground.getVerticesData(VertexBuffer.PositionKind)!;
  const colors: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    colors.push(...groundTone(def, x, z, y), 1);
    uvs.push(x / 9, z / 9);
  }
  ground.setVerticesData(VertexBuffer.ColorKind, colors);
  ground.setVerticesData(VertexBuffer.UVKind, uvs);
  const material = new StandardMaterial("ground", scene);
  material.specularColor = Color3.Black();
  material.diffuseTexture = groundSpeckle(scene);
  ground.material = material;
  ground.receiveShadows = true;
  solid(scene, ground, new PhysicsShapeMesh(ground, scene));
  ground.freezeWorldMatrix();
  return ground;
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

/** Returns the sky and its clouds. */
function buildSky(scene: Scene): Mesh[] {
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
  const parts = [sky];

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
      parts.push(puff);
    }
  }
  return parts;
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
