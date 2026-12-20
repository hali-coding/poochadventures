import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { Scene } from "@babylonjs/core/scene";
import { matte } from "../engine/shapes";

interface Puff {
  mesh: InstancedMesh;
  age: number;
  life: number;
  size: number;
  vx: number;
  vz: number;
}

/** Round little dust puffs, recycled from a fixed pool. */
export class Dust {
  private readonly puffs: Puff[] = [];
  private next = 0;

  constructor(scene: Scene, count = 40) {
    const source = CreateSphere("puff", { diameter: 1, segments: 6 }, scene);
    source.material = matte(scene, "#efe2bd", 0.12);
    source.isVisible = false;
    for (let i = 0; i < count; i++) {
      const mesh = source.createInstance("puff");
      mesh.setEnabled(false);
      this.puffs.push({ mesh, age: 1, life: 1, size: 0, vx: 0, vz: 0 });
    }
  }

  burst(at: Vector3, count: number, size: number, spread: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.puffs[this.next]!;
      this.next = (this.next + 1) % this.puffs.length;
      const angle = (i / count) * Math.PI * 2 + Math.random();
      p.vx = Math.sin(angle) * spread;
      p.vz = Math.cos(angle) * spread;
      p.age = 0;
      p.life = 0.35 + Math.random() * 0.25;
      p.size = size * (0.7 + Math.random() * 0.6);
      p.mesh.position.set(at.x + p.vx * 0.08, at.y + 0.1, at.z + p.vz * 0.08);
      p.mesh.setEnabled(true);
    }
  }

  update(dt: number): void {
    for (const p of this.puffs) {
      if (p.age >= p.life) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.mesh.setEnabled(false);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.position.y += 0.5 * dt;
      p.mesh.scaling.setAll(p.size * Math.sin(Math.PI * Math.sqrt(p.age / p.life)));
    }
  }
}
