import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { matte, roundedBox } from "../engine/shapes";
import type { LevelDef } from "../levels/types";
import { damp, lerp } from "../rules/math";

interface Cushion {
  at: Vector3;
  yaw: number;
  flag: TransformNode;
}

/** Checkpoints: a plump striped cushion whose flag goes up once you have rested there. */
export class Cushions {
  current: Cushion | null = null;
  private readonly all: Cushion[];

  constructor(
    scene: Scene,
    def: LevelDef,
    groundAt: (x: number, z: number) => number,
    addCaster: (mesh: AbstractMesh) => void,
  ) {
    this.all = def.cushions.map((c) => {
      const root = new TransformNode("cushion", scene);
      root.position.set(c.x, c.y ?? groundAt(c.x, c.z), c.z);
      root.rotation.y = c.yaw;
      const add = (mesh: Mesh, hex: string, x: number, y: number, z: number, parent = root): Mesh => {
        mesh.parent = parent;
        mesh.position.set(x, y, z);
        mesh.material = matte(scene, hex, 0.06);
        mesh.receiveShadows = true;
        addCaster(mesh);
        return mesh;
      };
      add(CreateSphere("pad", { diameter: 1.7, segments: 18 }, scene), "#8e5aa0", 0, 0.1, 0).scaling.y = 0.2;
      add(CreateTorus("rim", { diameter: 1.45, thickness: 0.3, tessellation: 30 }, scene), "#f3d9a4", 0, 0.14, 0);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        add(CreateSphere("tassel", { diameter: 0.18, segments: 8 }, scene), "#2fa79b", Math.sin(a) * 0.9, 0.12, Math.cos(a) * 0.9);
      }
      add(CreateCylinder("flagPole", { height: 1.7, diameter: 0.07, tessellation: 10 }, scene), "#8d5f3c", -1.05, 0.85, 0);
      add(CreateSphere("flagKnob", { diameter: 0.14, segments: 8 }, scene), "#f0c04f", -1.05, 1.72, 0);
      const flag = new TransformNode("flag", scene);
      flag.parent = root;
      flag.position.set(-1.05, 0.5, 0);
      const cloth = roundedBox("flagCloth", scene, [0.62, 0.38, 0.05], 0.025, Color3.White());
      add(cloth, "#2fa79b", 0.34, 0, 0, flag);
      for (const [x, y, d] of [[0.34, -0.04, 0.16], [0.24, 0.07, 0.08], [0.34, 0.11, 0.08], [0.44, 0.07, 0.08]] as const) {
        const pad = add(CreateSphere("flagPaw", { diameter: d, segments: 8 }, scene), "#fff6e4", x, y, 0, flag);
        pad.scaling.z = 0.8;
      }
      return { at: root.position, yaw: c.yaw, flag };
    });
  }

  /** Returns true when the hero rests at a cushion that was not already the current one. */
  update(hero: Vector3): boolean {
    for (const c of this.all) {
      if (c === this.current) continue;
      if (Math.hypot(c.at.x - hero.x, c.at.z - hero.z) > 1.1 || Math.abs(c.at.y - hero.y) > 1) continue;
      this.current = c;
      return true;
    }
    return false;
  }

  /** Picks up where a saved game left off. */
  restore(index: number | null): void {
    this.current = index === null ? null : (this.all[index] ?? null);
  }

  get currentIndex(): number | null {
    return this.current ? this.all.indexOf(this.current) : null;
  }

  /** Whether the hero is on the current cushion. */
  isResting(hero: Vector3): boolean {
    return this.current !== null && Vector3.Distance(this.current.at, hero) < 1.1;
  }

  draw(dt: number): void {
    for (const c of this.all) c.flag.position.y = lerp(c.flag.position.y, c === this.current ? 1.42 : 0.5, damp(5, dt));
  }
}
