import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { matte } from "../engine/shapes";
import { clamp } from "../rules/math";

type Size = [number, number, number];

/** Builds characters out of simple soft shapes. */
export class Parts {
  constructor(private readonly scene: Scene, private readonly addCaster: (mesh: AbstractMesh) => void) {}

  node(parent: TransformNode | null, x = 0, y = 0, z = 0): TransformNode {
    const n = new TransformNode("joint", this.scene);
    n.parent = parent;
    n.position.set(x, y, z);
    return n;
  }

  add(mesh: Mesh, parent: TransformNode, hex: string, x = 0, y = 0, z = 0, glow = 0.06): Mesh {
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = matte(this.scene, hex, glow);
    this.addCaster(mesh);
    return mesh;
  }

  ball(parent: TransformNode, size: Size, hex: string, x = 0, y = 0, z = 0): Mesh {
    const m = this.add(CreateSphere("ball", { diameter: 1, segments: 14 }, this.scene), parent, hex, x, y, z);
    m.scaling.set(...size);
    return m;
  }

  rod(parent: TransformNode, radius: number, height: number, hex: string, x = 0, y = 0, z = 0): Mesh {
    return this.add(CreateCapsule("rod", { radius, height, tessellation: 10 }, this.scene), parent, hex, x, y, z);
  }

  ring(parent: TransformNode, diameter: number, thickness: number, hex: string, x = 0, y = 0, z = 0): Mesh {
    return this.add(CreateTorus("ring", { diameter, thickness, tessellation: 26 }, this.scene), parent, hex, x, y, z);
  }

  tube(parent: TransformNode, height: number, top: number, bottom: number, hex: string, x = 0, y = 0, z = 0): Mesh {
    const c = CreateCylinder("tube", { height, diameterTop: top, diameterBottom: bottom, tessellation: 22 }, this.scene);
    return this.add(c, parent, hex, x, y, z);
  }

  /** A round shape from its outline, as [radius, height] pairs. */
  lathe(parent: TransformNode, outline: [number, number][], hex: string, x = 0, y = 0, z = 0): Mesh {
    const shape = outline.map(([r, h]) => new Vector3(r, h, 0));
    return this.add(CreateLathe("lathe", { shape, tessellation: 26, sideOrientation: Mesh.DOUBLESIDE }, this.scene), parent, hex, x, y, z);
  }

  /** The little stars that circle a dizzy head. */
  stars(parent: TransformNode, y: number, radius: number): TransformNode {
    const stars = this.node(parent, 0, y, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      this.ball(stars, [0.13, 0.13, 0.13], "#f7d154", Math.sin(a) * radius, 0, Math.cos(a) * radius);
    }
    return stars;
  }
}

/** Squash and stretch: give it a kick and it wobbles back to normal. */
export class Wobble {
  value = 0;
  private speed = 0;

  kick(speed: number): void {
    this.speed = speed;
  }

  update(dt: number): number {
    const h = Math.min(dt, 0.033);
    this.speed += (-this.value * 320 - this.speed * 15) * h;
    this.value += this.speed * h;
    return clamp(this.value, -0.4, 0.35);
  }

  apply(node: TransformNode, dt: number, size = 1): void {
    const v = this.update(dt);
    node.scaling.set((1 - v * 0.5) * size, (1 + v) * size, (1 - v * 0.5) * size);
  }
}
