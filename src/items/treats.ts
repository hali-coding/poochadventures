import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { matte } from "../engine/shapes";
import type { LevelDef } from "../levels/types";

interface Treat {
  root: TransformNode;
  velocity: Vector3;
  age: number;
  resting: boolean;
  /** Place in the level's list, so a found treat stays found. */
  id: number | null;
  /** Already counted: it only looks nice, then goes away. */
  show: boolean;
}

/** Seconds that treats only for show stay around. */
const SHOWER_TIME = 2;

/** A chunky biscuit: a bar with four knobs. */
export function makeTreat(scene: Scene, addCaster?: (mesh: AbstractMesh) => void): TransformNode {
  const root = new TransformNode("treat", scene);
  const dough = matte(scene, "#e2a35a", 0.15);
  const bar = CreateCapsule("treatBar", { radius: 0.075, height: 0.36, tessellation: 12 }, scene);
  bar.rotation.z = Math.PI / 2;
  const parts = [bar];
  for (const [x, y] of [[-0.16, 0.06], [-0.16, -0.06], [0.16, 0.06], [0.16, -0.06]] as const) {
    const knob = CreateSphere("treatKnob", { diameter: 0.17, segments: 8 }, scene);
    knob.position.set(x, y, 0);
    parts.push(knob);
  }
  for (const p of parts) {
    p.material = dough;
    p.parent = root;
    addCaster?.(p);
  }
  return root;
}

/** Treats lying about, and ones that pop out of a Grabbit. */
export class Treats {
  private readonly items: Treat[] = [];
  private time = 0;

  constructor(
    private readonly scene: Scene,
    def: LevelDef,
    private readonly floorAt: (x: number, y: number, z: number) => number,
    private readonly addCaster: (mesh: AbstractMesh) => void,
    isFound: (id: number) => boolean,
    private readonly onFound: (id: number) => void,
  ) {
    def.treats.forEach((t, id) => {
      if (!isFound(id)) this.add(new Vector3(t.x, t.y ?? floorAt(t.x, 12, t.z), t.z), Vector3.Zero(), true, id);
    });
  }

  get count(): number {
    return this.items.length;
  }

  private add(at: Vector3, velocity: Vector3, resting: boolean, id: number | null = null, show = false): void {
    const root = makeTreat(this.scene, this.addCaster);
    root.position.copyFrom(at);
    if (resting) root.position.y += 0.45;
    this.items.push({ root, velocity, age: resting ? 9 : 0, resting, id, show });
  }

  /** Pops treats out in a ring. */
  scatter(at: Vector3, count: number, show = false): void {
    const turn = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * Math.PI * 2;
      this.add(at.add(new Vector3(0, 0.6, 0)), new Vector3(Math.sin(a) * 2, 6, Math.cos(a) * 2), false, null, show);
    }
  }

  /** The same ring, but only for show: these treats have already been counted. */
  shower(at: Vector3, count: number): void {
    this.scatter(at, count, true);
  }

  /** Returns how many treats the hero collected. */
  update(dt: number, hero: Vector3): number {
    this.time += dt;
    let collected = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const t = this.items[i]!;
      const p = t.root.position;
      t.age += dt;
      if (!t.resting) {
        t.velocity.y -= 18 * dt;
        p.addInPlace(t.velocity.scale(dt));
        const floor = this.floorAt(p.x, p.y, p.z) + 0.45;
        if (t.velocity.y < 0 && p.y <= floor) {
          p.y = floor;
          t.resting = true;
        }
      }
      t.root.rotation.y += dt * 2;
      t.root.rotation.z = Math.sin(this.time * 2 + i) * 0.15;
      if (t.show) {
        if (t.age < SHOWER_TIME) continue;
        t.root.dispose();
        this.items.splice(i, 1);
        continue;
      }
      const near = Math.hypot(p.x - hero.x, p.z - hero.z) < 0.95 && Math.abs(p.y - 0.6 - hero.y) < 1.5;
      if (near && t.age > 0.6) {
        t.root.dispose();
        if (t.id !== null) this.onFound(t.id);
        this.items.splice(i, 1);
        collected++;
      }
    }
    return collected;
  }
}
