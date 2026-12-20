import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { matte } from "../engine/shapes";
import type { NpcId } from "../levels/types";
import { damp, lerpAngle } from "../rules/math";
import { solidPillar } from "./solid";

const DARK = "#33232e";

/** A friendly animal who turns to look at you. Simple shapes for now. */
export class Villager {
  readonly at: Vector3;
  readonly height: number;
  private readonly root: TransformNode;
  private readonly head: TransformNode;
  private readonly arms: TransformNode[] = [];
  private time = Math.random() * 6;
  private hop = 0;

  constructor(
    private readonly scene: Scene,
    readonly id: NpcId,
    at: Vector3,
    private readonly homeYaw: number,
    private readonly addCaster: (mesh: AbstractMesh) => void,
  ) {
    this.at = at.clone();
    this.root = new TransformNode(id, scene);
    this.root.position.copyFrom(at);
    this.root.rotation.y = homeYaw;
    this.head = this.node(this.root, 0, 1, 0);
    if (id === "crumb") this.buildHedgehog();
    else if (id === "nettie") this.buildGoat();
    else this.buildDuckling();
    const size = id === "pip" ? 0.72 : 1;
    this.root.scaling.setAll(size);
    this.height = 1.75 * size;
    solidPillar(scene, at, 0.45 * size, 1.5);
  }

  private node(parent: TransformNode, x: number, y: number, z: number): TransformNode {
    const n = new TransformNode("part", this.scene);
    n.parent = parent;
    n.position.set(x, y, z);
    return n;
  }

  private add(mesh: Mesh, parent: TransformNode, hex: string, x: number, y: number, z: number): Mesh {
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = matte(this.scene, hex, 0.06);
    this.addCaster(mesh);
    return mesh;
  }

  private ball(parent: TransformNode, size: [number, number, number], hex: string, x: number, y: number, z: number): Mesh {
    const m = this.add(CreateSphere("ball", { diameter: 1, segments: 12 }, this.scene), parent, hex, x, y, z);
    m.scaling.set(...size);
    return m;
  }

  private cone(parent: TransformNode, height: number, width: number, hex: string, x: number, y: number, z: number): Mesh {
    const c = CreateCylinder("cone", { height, diameterTop: 0, diameterBottom: width, tessellation: 10 }, this.scene);
    return this.add(c, parent, hex, x, y, z);
  }

  private eyes(width: number, y: number, z: number): void {
    for (const side of [-1, 1]) {
      this.ball(this.head, [0.13, 0.16, 0.09], "#fffdf7", side * width, y, z);
      this.ball(this.head, [0.075, 0.1, 0.05], DARK, side * width * 0.95, y, z + 0.035);
      this.ball(this.head, [0.027, 0.03, 0.02], "#ffffff", side * width * 0.95 + 0.015, y + 0.025, z + 0.058);
    }
  }

  private limbs(arm: string, foot: string, width: number, shoulder: number): void {
    for (const side of [-1, 1]) {
      const pivot = this.node(this.root, side * width, shoulder, 0.02);
      const a = CreateCapsule("arm", { radius: 0.07, height: 0.42, tessellation: 10 }, this.scene);
      this.add(a, pivot, arm, side * 0.05, -0.16, 0.03).rotation.z = side * 0.35;
      this.arms.push(pivot);
      this.ball(this.root, [0.2, 0.13, 0.3], foot, side * 0.16, 0.065, 0.06);
    }
  }

  private buildHedgehog(): void {
    this.ball(this.root, [0.82, 0.95, 0.74], "#8a5f46", 0, 0.55, -0.04);
    this.ball(this.root, [0.6, 0.72, 0.42], "#fffaf0", 0, 0.5, 0.2); // Apron
    for (let row = 0; row < 4; row++) {
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.5;
        const y = 0.35 + row * 0.2;
        const r = 0.36 - Math.abs(row - 1.2) * 0.03;
        const spike = this.cone(this.root, 0.24, 0.13, "#6b4634", Math.sin(a) * r, y, -Math.cos(a) * r - 0.04);
        spike.rotation.set(-Math.PI / 2 + 0.3, -a, 0);
      }
    }
    this.ball(this.head, [0.6, 0.54, 0.54], "#8a5f46", 0, 0.16, -0.03);
    this.ball(this.head, [0.5, 0.42, 0.4], "#f1d3ab", 0, 0.12, 0.1);
    this.cone(this.head, 0.24, 0.2, "#f1d3ab", 0, 0.08, 0.34).rotation.x = Math.PI / 2;
    this.ball(this.head, [0.1, 0.09, 0.09], DARK, 0, 0.08, 0.45);
    this.eyes(0.13, 0.19, 0.25);
    this.add(CreateCylinder("hatBand", { height: 0.16, diameter: 0.42, tessellation: 18 }, this.scene), this.head, "#f4efe4", 0, 0.45, -0.02);
    for (const [x, z] of [[-0.12, 0], [0.12, 0], [0, 0.11], [0, -0.12]] as const) {
      this.ball(this.head, [0.34, 0.3, 0.34], "#ffffff", x, 0.6, z - 0.02);
    }
    this.limbs("#f1d3ab", "#6b4634", 0.36, 0.78);
  }

  private buildGoat(): void {
    this.add(CreateCylinder("coat", { height: 0.85, diameterTop: 0.44, diameterBottom: 0.8, tessellation: 18 }, this.scene), this.root, "#4c7fa8", 0, 0.52, 0);
    for (const y of [0.35, 0.55, 0.75]) this.ball(this.root, [0.07, 0.07, 0.05], "#f0c04f", 0, y, 0.375 - y * 0.14);
    this.add(CreateTorus("collar", { diameter: 0.4, thickness: 0.14, tessellation: 18 }, this.scene), this.root, "#f3c65b", 0, 0.95, 0);
    this.ball(this.head, [0.44, 0.46, 0.46], "#efe9df", 0, 0.22, 0);
    this.ball(this.head, [0.28, 0.25, 0.34], "#fbf7ef", 0, 0.13, 0.2);
    this.ball(this.head, [0.12, 0.07, 0.06], "#c98b86", 0, 0.18, 0.365);
    this.cone(this.head, 0.26, 0.14, "#d9cfc0", 0, -0.08, 0.22).rotation.x = Math.PI;
    this.eyes(0.14, 0.3, 0.17);
    for (const side of [-1, 1]) {
      const horn = CreateTorus("horn", { diameter: 0.28, thickness: 0.085, tessellation: 18 }, this.scene);
      this.add(horn, this.head, "#a98b6b", side * 0.2, 0.42, -0.1).rotation.z = Math.PI / 2;
      this.ball(this.head, [0.26, 0.08, 0.13], "#e0d7c9", side * 0.3, 0.24, 0).rotation.z = side * -0.4;
    }
    this.limbs("#4c7fa8", "#6a5647", 0.27, 0.82);
  }

  private buildDuckling(): void {
    this.ball(this.root, [0.74, 0.72, 0.8], "#f7d64e", 0, 0.48, 0);
    this.ball(this.root, [0.24, 0.18, 0.3], "#f7d64e", 0, 0.62, -0.42).rotation.x = 0.6;
    this.add(CreateTorus("scarf", { diameter: 0.42, thickness: 0.13, tessellation: 18 }, this.scene), this.root, "#d95f4e", 0, 0.86, 0.03);
    this.ball(this.head, [0.58, 0.56, 0.56], "#f9dd63", 0, 0.18, 0.04);
    this.ball(this.head, [0.28, 0.1, 0.24], "#ee9540", 0, 0.12, 0.35);
    this.eyes(0.15, 0.24, 0.27);
    for (const side of [-1, 0, 1]) this.cone(this.head, 0.22, 0.07, "#f7d64e", side * 0.06, 0.5, 0).rotation.z = -side * 0.5;
    this.limbs("#f3cc3d", "#d95f4e", 0.33, 0.68);
  }

  /** A happy little jump when spoken to. */
  greet(): void {
    this.hop = 1;
  }

  draw(dt: number, hero: Vector3): void {
    this.time += dt;
    const near = Vector3.Distance(this.at, hero) < 5;
    const facing = near ? Math.atan2(hero.x - this.at.x, hero.z - this.at.z) : this.homeYaw;
    this.root.rotation.y = lerpAngle(this.root.rotation.y, facing, damp(5, dt));
    this.hop = Math.max(0, this.hop - dt * 2.4);
    this.root.position.y = this.at.y + Math.sin(this.hop * Math.PI) * 0.28;
    const breath = Math.sin(this.time * 2.4);
    this.head.position.y = 1 + breath * 0.015;
    this.head.rotation.z = Math.sin(this.time * 0.9) * 0.06;
    this.arms.forEach((arm, i) => {
      // One arm waves when you come close.
      const wave = near && i === 1 ? 2.1 + Math.sin(this.time * 8) * 0.3 : 0;
      arm.rotation.z += (wave - arm.rotation.z) * damp(8, dt);
    });
  }
}
