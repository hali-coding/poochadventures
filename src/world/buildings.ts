import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import { matte, roundedBox } from "../engine/shapes";
import type { HouseDef, Spot } from "../levels/types";
import { PALETTE } from "./level";
import { solid } from "./solid";

type Add = (mesh: Mesh, hex: string, x: number, y: number, z: number) => Mesh;

function builder(scene: Scene, root: TransformNode, casters: AbstractMesh[]): Add {
  return (mesh, hex, x, y, z) => {
    mesh.parent = root;
    mesh.position.set(x, y, z);
    mesh.material = matte(scene, hex);
    mesh.receiveShadows = true;
    casters.push(mesh);
    return mesh;
  };
}

const block = (scene: Scene, w: number, h: number, d: number, r = 0.12): Mesh =>
  roundedBox("part", scene, [w, h, d], r, Color3.White());

export function buildHouse(scene: Scene, def: HouseDef, y: number, casters: AbstractMesh[]): void {
  const [w, h, d] = def.size;
  const root = new TransformNode("house", scene);
  root.position.set(def.x, y, def.z);
  root.rotation.y = def.yaw;
  const add = builder(scene, root, casters);
  add(block(scene, w, h + 1, d, 0.3), PALETTE[def.wall], 0, h / 2 - 0.5, 0);
  // A plump four-sided roof that hangs over the walls.
  const slopes = CreateCylinder("roof", { height: 2.6, diameterTop: 0.5, diameterBottom: Math.SQRT2, tessellation: 4 }, scene);
  slopes.rotation.y = Math.PI / 4;
  slopes.bakeCurrentTransformIntoVertices();
  slopes.convertToFlatShadedMesh();
  add(slopes, def.roof, 0, h + 1.2, 0).scaling.set(w + 1.4, 1, d + 1.4);
  add(block(scene, 0.9, 1.8, 0.9), "#a9a3b8", w * 0.25, h + 2, -d * 0.12);
  // Front faces +Z.
  add(block(scene, 1.5, 2.3, 0.25), "#8d5f3c", 0, 1.1, d / 2);
  add(CreateSphere("knob", { diameter: 0.16, segments: 8 }, scene), "#f0c04f", 0.45, 1.1, d / 2 + 0.16);
  for (const side of [-1, 1]) {
    add(block(scene, 1.15, 1.15, 0.2), "#fff6e4", side * w * 0.31, 1.75, d / 2);
    add(block(scene, 0.85, 0.85, 0.26), "#8fd0dd", side * w * 0.31, 1.75, d / 2);
  }
  const body = new TransformNode("houseBody", scene);
  body.position.set(def.x, y + h / 2 + 1, def.z);
  body.rotationQuaternion = Quaternion.RotationYawPitchRoll(def.yaw, 0, 0);
  solid(scene, body, new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(w, h + 3, d), scene));
}

/** The front of Bunting Fort. The banners are tall enough to spot from the village. */
export function buildFortGate(scene: Scene, def: Spot & { yaw: number }, y: number, casters: AbstractMesh[]): void {
  const root = new TransformNode("fortGate", scene);
  root.position.set(def.x, y, def.z);
  root.rotation.y = def.yaw;
  const add = builder(scene, root, casters);
  add(block(scene, 9, 6, 3, 0.3), "#e3c48d", 0, 2, 0);
  for (const x of [-3.6, -1.2, 1.2, 3.6]) add(block(scene, 1.3, 1.1, 3.2, 0.2), "#efe0c2", x, 5.4, 0);
  add(block(scene, 3.4, 4, 0.5, 0.25), "#8d5f3c", 0, 1.6, 1.5);
  add(block(scene, 2.6, 3.4, 0.6, 0.25), "#4a3658", 0, 1.4, 1.55);
  for (const side of [-1, 1]) {
    add(CreateCylinder("bannerPole", { height: 14, diameter: 0.3, tessellation: 12 }, scene), "#8d5f3c", side * 5.2, 6, 0.6);
    add(CreateSphere("bannerKnob", { diameter: 0.7, segments: 12 }, scene), "#f0c04f", side * 5.2, 13.2, 0.6);
    add(block(scene, 2, 6, 0.15, 0.07), "#4fb0a8", side * 6.3, 9.6, 0.6);
    add(block(scene, 2.02, 1, 0.2, 0.07), "#fff6e4", side * 6.3, 9.6, 0.6);
  }
  // A string of bunting over the door.
  for (let i = -3; i <= 3; i++) add(block(scene, 0.5, 0.6, 0.12, 0.05), i % 2 ? "#ee8a6f" : "#4fb0a8", i * 1.1, 4.1 + i * i * 0.05, 1.6).rotation.z = Math.PI / 4;
  const body = new TransformNode("fortGateBody", scene);
  body.position.set(def.x, y + 6, def.z);
  body.rotationQuaternion = Quaternion.RotationYawPitchRoll(def.yaw, 0, 0);
  solid(scene, body, new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(10.8, 14, 3), scene));
}

/** The Sleepy Belfry from outside: tall enough to steer by from anywhere. */
export function buildTower(scene: Scene, x: number, y: number, z: number, casters: AbstractMesh[]): void {
  const root = new TransformNode("tower", scene);
  root.position.set(x, y, z);
  const add = builder(scene, root, casters);
  add(block(scene, 9, 14, 9, 0.5), "#efe0c2", 0, 6, 0);
  add(block(scene, 10, 1, 10, 0.3), "#c98f56", 0, 13, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) add(block(scene, 1.4, 5, 1.4, 0.3), "#efe0c2", sx * 3.7, 15.8, sz * 3.7);
  }
  add(block(scene, 10, 0.8, 10, 0.3), "#c98f56", 0, 18.5, 0);
  const roof = CreateCylinder("towerRoof", { height: 7, diameterTop: 0.4, diameterBottom: Math.SQRT2 * 11, tessellation: 4 }, scene);
  roof.rotation.y = Math.PI / 4;
  roof.bakeCurrentTransformIntoVertices();
  roof.convertToFlatShadedMesh();
  add(roof, "#7a5a94", 0, 22.3, 0);
  add(CreateSphere("finial", { diameter: 1, segments: 12 }, scene), "#f0c04f", 0, 26, 0);
  const bell = CreateCylinder("farBell", { height: 2.4, diameterTop: 1.2, diameterBottom: 3, tessellation: 20 }, scene);
  add(bell, "#f0c04f", 0, 16, 0);
  // Sleepy face: two closed-eye windows above the door.
  for (const side of [-1, 1]) add(block(scene, 1.8, 0.35, 0.3, 0.15), "#5f4a6e", side * 2, 8.2, -4.5);
  add(block(scene, 3.4, 4.4, 0.5, 0.25), "#8d5f3c", 0, 2, -4.5);
  add(block(scene, 2.6, 3.8, 0.6, 0.25), "#4a3658", 0, 1.8, -4.55);
  const body = new TransformNode("towerBody", scene);
  body.position.set(x, y + 10, z);
  solid(scene, body, new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(9, 24, 9), scene));
}
