import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Eyes } from "../characters/eyes";
import { Figure } from "../characters/figure";
import { cloth, fur, leather, metal, type Paint, shell } from "../characters/look";
import type { NpcId } from "../levels/types";
import { damp, lerpAngle } from "../rules/math";
import { solidPillar } from "./solid";

/** A friendly animal who turns to look at you. */
export class Villager {
  readonly at: Vector3;
  readonly height: number;
  private readonly parts: Figure;
  private readonly eyes: Eyes;
  private readonly root: TransformNode;
  private readonly head: TransformNode;
  private readonly arms: TransformNode[] = [];
  private time = Math.random() * 6;
  private hop = 0;

  constructor(
    scene: Scene,
    readonly id: NpcId,
    at: Vector3,
    private readonly homeYaw: number,
    addCaster: (mesh: AbstractMesh) => void,
  ) {
    this.at = at.clone();
    this.parts = new Figure(scene, id, addCaster);
    this.eyes = new Eyes(this.parts, 0.6);
    this.root = this.parts.node(null);
    this.head = this.parts.node(this.root, 0, 1, 0);
    if (id === "crumb") this.buildHedgehog();
    else if (id === "nettie") this.buildGoat();
    else this.buildDuckling();
    this.parts.finish();
    this.root.position.copyFrom(at);
    this.root.rotation.y = homeYaw;
    const size = id === "pip" ? 0.72 : 1;
    this.root.scaling.setAll(size);
    this.height = 1.75 * size;
    solidPillar(scene, at, 0.45 * size, 1.5);
  }

  private face(width: number, y: number, z: number, lid: Paint): void {
    for (const side of [-1, 1]) {
      this.eyes.add(
        this.head,
        { size: [0.13, 0.16, 0.09], pupil: [0.075, 0.1, 0.05], rest: [side * width * -0.05, 0, 0.035], glint: [0.027, 0.03, 0.02], shine: [0.015, 0.025, 0.023] },
        side * width, y, z, lid,
      );
    }
  }

  private limbs(arm: Paint, foot: Paint, width: number, shoulder: number): void {
    const { parts } = this;
    for (const side of [-1, 1]) {
      const pivot = parts.node(this.root, side * width, shoulder, 0.02);
      parts.rod(pivot, 0.07, 0.42, arm, side * 0.05, -0.16, 0.03).rotation.z = side * 0.35;
      this.arms.push(pivot);
      parts.ball(this.root, [0.2, 0.13, 0.3], foot, side * 0.16, 0.065, 0.06);
    }
  }

  private cone(parent: TransformNode, height: number, width: number, paint: Paint, x: number, y: number, z: number): Mesh {
    return this.parts.tube(parent, height, 0, width, paint, x, y, z, 12);
  }

  private buildHedgehog(): void {
    const { parts, root, head } = this;
    const [brown, face, spines] = [fur("#8a5f46"), fur("#f1d3ab"), fur("#6b4634")];
    parts.ball(root, [0.82, 0.95, 0.74], brown, 0, 0.55, -0.04);
    parts.ball(root, [0.6, 0.72, 0.42], cloth("#fffaf0"), 0, 0.5, 0.2); // Apron
    for (let row = 0; row < 4; row++) {
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.5;
        const y = 0.35 + row * 0.2;
        const r = 0.36 - Math.abs(row - 1.2) * 0.03;
        const spike = this.cone(root, 0.24, 0.13, spines, Math.sin(a) * r, y, -Math.cos(a) * r - 0.04);
        spike.rotation.set(-Math.PI / 2 + 0.3, -a, 0);
      }
    }
    const snout = this.cone(head, 0.24, 0.2, face, 0, 0.08, 0.34);
    snout.rotation.x = Math.PI / 2;
    parts.melt([parts.ball(head, [0.6, 0.54, 0.54], brown, 0, 0.16, -0.03), parts.ball(head, [0.5, 0.42, 0.4], face, 0, 0.12, 0.1), snout], 0.08, 0.02);
    parts.ball(head, [0.1, 0.09, 0.09], shell("#33232e"), 0, 0.08, 0.45);
    this.face(0.13, 0.19, 0.25, face);
    parts.tube(head, 0.16, 0.42, 0.42, cloth("#f4efe4"), 0, 0.45, -0.02);
    const puffs = [[-0.12, 0], [0.12, 0], [0, 0.11], [0, -0.12]] as const;
    parts.melt(puffs.map(([x, z]) => parts.ball(head, [0.34, 0.3, 0.34], cloth("#ffffff"), x, 0.6, z - 0.02)), 0.06);
    this.limbs(face, spines, 0.36, 0.78);
  }

  private buildGoat(): void {
    const { parts, root, head } = this;
    const [coat, wool] = [cloth("#4c7fa8"), fur("#efe9df")];
    parts.tube(root, 0.85, 0.44, 0.8, coat, 0, 0.52, 0);
    for (const y of [0.35, 0.55, 0.75]) parts.ball(root, [0.07, 0.07, 0.05], metal("#f0c04f"), 0, y, 0.375 - y * 0.14);
    parts.ring(root, 0.4, 0.14, cloth("#f3c65b"), 0, 0.95, 0);
    const beard = this.cone(head, 0.26, 0.14, fur("#d9cfc0"), 0, -0.08, 0.22);
    beard.rotation.x = Math.PI;
    const face = [parts.ball(head, [0.44, 0.46, 0.46], wool, 0, 0.22, 0), parts.ball(head, [0.28, 0.25, 0.34], fur("#fbf7ef"), 0, 0.13, 0.2), beard];
    parts.ball(head, [0.12, 0.07, 0.06], shell("#c98b86"), 0, 0.18, 0.365);
    this.face(0.14, 0.3, 0.17, fur("#d9cfc0"));
    for (const side of [-1, 1]) {
      parts.ring(head, 0.28, 0.085, leather("#a98b6b"), side * 0.2, 0.42, -0.1).rotation.z = Math.PI / 2;
      const ear = parts.ball(head, [0.26, 0.08, 0.13], fur("#e0d7c9"), side * 0.3, 0.24, 0);
      ear.rotation.z = side * -0.4;
      face.push(ear);
    }
    parts.melt(face, 0.07);
    this.limbs(coat, leather("#6a5647"), 0.27, 0.82);
  }

  private buildDuckling(): void {
    const { parts, root, head } = this;
    const [down, red] = [fur("#f7d64e"), leather("#d95f4e")];
    const tail = parts.ball(root, [0.24, 0.18, 0.3], down, 0, 0.62, -0.42);
    tail.rotation.x = 0.6;
    parts.melt([parts.ball(root, [0.74, 0.72, 0.8], down, 0, 0.48, 0), tail], 0.12);
    parts.ring(root, 0.42, 0.13, cloth("#d95f4e"), 0, 0.86, 0.03);
    parts.ball(head, [0.58, 0.56, 0.56], fur("#f9dd63"), 0, 0.18, 0.04);
    parts.ball(head, [0.28, 0.1, 0.24], leather("#ee9540"), 0, 0.12, 0.35);
    this.face(0.15, 0.24, 0.27, down);
    for (const side of [-1, 0, 1]) this.cone(head, 0.22, 0.07, down, side * 0.06, 0.5, 0).rotation.z = -side * 0.5;
    this.limbs(fur("#f3cc3d"), red, 0.33, 0.68);
  }

  /** A happy little jump when spoken to. */
  greet(): void {
    this.hop = 1;
  }

  draw(dt: number, hero: Vector3, heroFace: Vector3): void {
    this.time += dt;
    const near = Vector3.Distance(this.at, hero) < 5;
    const facing = near ? Math.atan2(hero.x - this.at.x, hero.z - this.at.z) : this.homeYaw;
    this.root.rotation.y = lerpAngle(this.root.rotation.y, facing, damp(5, dt));
    this.hop = Math.max(0, this.hop - dt * 2.4);
    this.root.position.y = this.at.y + Math.sin(this.hop * Math.PI) * 0.28;
    const breath = Math.sin(this.time * 2.4);
    this.head.position.y = 1 + breath * 0.015;
    const { x, z } = this.at;
    this.eyes.update(dt, { x, y: this.at.y + this.height * 0.75, z }, this.root.rotation.y, heroFace);
    this.head.rotation.y = this.eyes.head;
    this.head.rotation.z = Math.sin(this.time * 0.9) * 0.06;
    this.arms.forEach((arm, i) => {
      // One arm waves when you come close.
      const wave = near && i === 1 ? 2.1 + Math.sin(this.time * 8) * 0.3 : 0;
      arm.rotation.z += (wave - arm.rotation.z) * damp(8, dt);
    });
  }
}
