import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { matte, roundedBox } from "../engine/shapes";
import type { BlockDef, DoorDef, PlateDef, Vec3 } from "../levels/types";
import { approach, clamp, damp, lerp } from "../rules/math";
import { TUNING } from "../rules/tuning";
import { MovingBox, solidPillar } from "./solid";

export type AddCaster = (mesh: AbstractMesh) => void;

function part(
  scene: Scene, cast: AddCaster, mesh: Mesh, hex: string, parent: TransformNode | null, x: number, y: number, z: number, glow = 0.06,
): Mesh {
  mesh.parent = parent;
  mesh.position.set(x, y, z);
  mesh.material = matte(scene, hex, glow);
  mesh.receiveShadows = true;
  cast(mesh);
  return mesh;
}

const box = (scene: Scene, size: Vec3, r = 0.1): Mesh => roundedBox("part", scene, size, r, Color3.White());

/** Sinks into the floor to open, so it never blocks the camera. */
export class Door {
  open = false;
  readonly at: Vector3;
  private readonly box: MovingBox;
  private readonly mesh: TransformNode;
  private sunk = 0;

  constructor(scene: Scene, cast: AddCaster, readonly def: DoorDef, floor: number) {
    const [w, h, d] = def.size;
    this.at = new Vector3(def.x, floor, def.z);
    this.box = new MovingBox(scene, new Vector3(def.x, floor + h / 2, def.z), def.size, def.yaw);
    this.mesh = new TransformNode("door", scene);
    this.mesh.rotation.y = def.yaw ?? 0;
    part(scene, cast, box(scene, [w, h, d]), def.locked ? "#7a5a94" : "#c98f56", this.mesh, 0, 0, 0);
    for (const side of [-1, 1]) {
      for (const y of [-0.3, 0.3]) part(scene, cast, box(scene, [w * 0.94, 0.28, 0.1], 0.04), "#8d5f3c", this.mesh, 0, h * y, side * d * 0.52);
      if (def.locked) {
        part(scene, cast, CreateSphere("lock", { diameter: 0.8, segments: 14 }, scene), "#f0c04f", this.mesh, 0, 0, side * d * 0.45).scaling.z = 0.4;
        part(scene, cast, box(scene, [0.13, 0.34, 0.1], 0.04), "#33232e", this.mesh, 0, -0.02, side * (d * 0.45 + 0.15));
      } else {
        // A sleepy moon shows this door opens by itself.
        part(scene, cast, CreateSphere("moon", { diameter: 0.7, segments: 14 }, scene), "#fff1c4", this.mesh, 0, 0, side * d * 0.45, 0.3).scaling.z = 0.35;
      }
    }
    this.draw();
  }

  /** Start open, for saved games. */
  openNow(): void {
    this.open = true;
    this.sunk = this.def.size[1] + 0.15;
    this.move();
  }

  /** Whether the hero is between the door posts. Nobody can be while the door is shut. */
  isInDoorway(hero: Vector3): boolean {
    const yaw = this.def.yaw ?? 0;
    const dx = hero.x - this.at.x;
    const dz = hero.z - this.at.z;
    const across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const through = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return Math.abs(across) < this.def.size[0] / 2 && Math.abs(through) < 0.5;
  }

  update(dt: number, hero: Vector3): void {
    const goal = this.open ? this.def.size[1] + 0.15 : 0;
    // Never rise up underneath someone.
    if (!this.open && Math.hypot(hero.x - this.at.x, hero.z - this.at.z) < 2.2) return;
    if (this.sunk === goal) return;
    this.sunk = approach(this.sunk, goal, 3.4 * dt);
    this.move();
  }

  private move(): void {
    this.box.position.y = this.at.y + this.def.size[1] / 2 - this.sunk;
    this.box.node.computeWorldMatrix(true);
  }

  draw(): void {
    this.mesh.position.copyFrom(this.box.position);
  }
}

export class Plate {
  pressed = false;
  readonly at: Vector3;
  private readonly pad: Mesh;

  constructor(scene: Scene, cast: AddCaster, readonly def: PlateDef, floor: number) {
    this.at = new Vector3(def.x, floor, def.z);
    part(scene, cast, box(scene, [2.1, 0.06, 2.1], 0.03), "#8d7b9e", null, def.x, floor + 0.03, def.z);
    this.pad = part(scene, cast, box(scene, [1.7, 0.2, 1.7], 0.06), def.sticky ? "#f0c04f" : "#4fb0a8", null, def.x, floor + 0.08, def.z, 0.15);
    // A paw for plates you stand on, a square for plates that want a block.
    const marks: [number, number, number][] = def.sticky
      ? [[0, -0.12, 0.5], [-0.32, 0.22, 0.22], [0, 0.36, 0.22], [0.32, 0.22, 0.22]]
      : [];
    for (const [x, z, d] of marks) {
      part(scene, cast, CreateCylinder("mark", { height: 0.03, diameter: d, tessellation: 16 }, scene), "#8d5f3c", this.pad, x, 0.1, z);
    }
    if (!def.sticky) part(scene, cast, box(scene, [0.9, 0.03, 0.9], 0.01), "#2d7a73", this.pad, 0, 0.1, 0);
  }

  isOn(x: number, y: number, z: number): boolean {
    return Math.abs(x - this.at.x) < 0.95 && Math.abs(z - this.at.z) < 0.95 && Math.abs(y - this.at.y) < 0.5;
  }

  draw(dt: number): void {
    this.pad.position.y = lerp(this.pad.position.y, this.at.y + (this.pressed ? -0.03 : 0.08), damp(14, dt));
  }
}

const PUSH_SPEED = 2;

/** Slides along a rail when pushed, from either end. */
export class PushBlock {
  moving = false;
  /** How the hero should walk to stay squarely behind the block. */
  readonly pace = { x: 0, z: 0 };
  done = false;
  private slid = 0;
  private readonly box: MovingBox;
  private readonly mesh: TransformNode;
  private readonly start: Vector3;

  constructor(scene: Scene, cast: AddCaster, readonly def: BlockDef, private readonly floor: number) {
    const s = def.size;
    this.start = new Vector3(def.x, floor + s / 2 + 0.02, def.z);
    this.box = new MovingBox(scene, this.start, [s, s, s]);
    this.mesh = new TransformNode("pushBlock", scene);
    part(scene, cast, box(scene, [s, s, s], 0.16), "#ee8a6f", this.mesh, 0, 0, 0);
    for (const side of [-1, 1]) {
      // Round handles on the faces that can be pushed.
      const ring = CreateTorus("handle", { diameter: 0.8, thickness: 0.12, tessellation: 20 }, scene);
      const at = side * (s / 2);
      part(scene, cast, ring, "#fff1c4", this.mesh, def.axis === "x" ? at : 0, 0, def.axis === "z" ? at : 0);
      ring.rotation.set(def.axis === "z" ? Math.PI / 2 : 0, 0, def.axis === "x" ? Math.PI / 2 : 0);
    }
    const long = def.travel + s;
    const size: Vec3 = def.axis === "x" ? [long, 0.04, 0.5] : [0.5, 0.04, long];
    const mid = def.travel / 2;
    part(scene, cast, box(scene, size, 0.02), "#8d7b9e", null, def.x + (def.axis === "x" ? mid : 0), floor + 0.02, def.z + (def.axis === "z" ? mid : 0));
    this.draw();
  }

  finishNow(): void {
    this.done = true;
    this.slid = this.def.travel;
    this.move();
  }

  get position(): Vector3 {
    return this.box.position;
  }

  /** Returns true when it arrives at the end of the rail. */
  update(dt: number, hero: Vector3, wish: { x: number; z: number }, grounded: boolean): boolean {
    this.moving = false;
    if (this.done || !grounded || Math.abs(hero.y - this.floor) > 0.5) return false;
    const { axis, size, travel } = this.def;
    const other = axis === "x" ? "z" : "x";
    const along = hero[axis] - this.position[axis];
    const across = hero[other] - this.position[other];
    const gap = Math.abs(along) - size / 2 - TUNING.body.radius;
    const push = -Math.sign(along);
    if (Math.abs(across) > size / 2 + 0.1 || gap < -0.1 || gap > 0.22 || wish[axis] * push < 0.4) return false;
    if (Math.abs(wish[other]) > Math.abs(wish[axis])) return false; // Steering away lets go.
    const before = this.slid;
    this.slid = clamp(this.slid + push * PUSH_SPEED * dt, 0, travel);
    this.moving = this.slid !== before;
    this.pace[axis] = push * (PUSH_SPEED + (gap - 0.1) * 6); // Settles at arm's length.
    this.pace[other] = clamp(-across * 5, -1.5, 1.5);
    this.move();
    if (this.slid < travel) return false;
    this.done = true;
    return true;
  }

  private move(): void {
    this.position[this.def.axis] = this.start[this.def.axis] + this.slid;
    this.box.node.computeWorldMatrix(true);
  }

  draw(): void {
    this.mesh.position.copyFrom(this.position);
  }
}

/** Three hanging tubes that answer the whistle. */
export class Chime {
  readonly at: Vector3;
  rung = false;
  private swing = 0;
  private time = 0;
  private readonly tubes: TransformNode[] = [];
  private readonly lamp: Mesh;
  private readonly glow: Mesh;

  constructor(scene: Scene, cast: AddCaster, readonly signal: string, at: Vector3) {
    this.at = at;
    const root = new TransformNode("chime", scene);
    root.position.copyFrom(at);
    for (const x of [-0.8, 0.8]) part(scene, cast, CreateCylinder("post", { height: 2.6, diameter: 0.16, tessellation: 12 }, scene), "#8d5f3c", root, x, 1.3, 0);
    part(scene, cast, box(scene, [2, 0.22, 0.28], 0.1), "#8d5f3c", root, 0, 2.6, 0);
    [0.9, 1.15, 0.75].forEach((length, i) => {
      const pivot = new TransformNode("tube", scene);
      pivot.parent = root;
      pivot.position.set((i - 1) * 0.42, 2.48, 0);
      part(scene, cast, CreateCylinder("tubeMesh", { height: length, diameter: 0.15, tessellation: 12 }, scene), "#f0c04f", pivot, 0, -length / 2, 0, 0.15);
      this.tubes.push(pivot);
    });
    // Unlit and hollow while asleep, bright and full once rung.
    this.lamp = part(scene, cast, CreateTorus("lampRing", { diameter: 0.5, thickness: 0.1, tessellation: 20 }, scene), "#8d7b9e", root, 0, 3.05, 0);
    this.lamp.rotation.x = Math.PI / 2;
    this.glow = part(scene, cast, CreateSphere("lamp", { diameter: 0.46, segments: 12 }, scene), "#ffe58a", root, 0, 3.05, 0, 0.7);
    solidPillar(scene, at, 0.5, 8); // Taller than it looks, so nobody can climb it and skip a wall.
  }

  ring(): void {
    this.rung = true;
    this.swing = 0.6;
    this.time = 0;
  }

  draw(dt: number): void {
    this.time += dt;
    this.swing *= Math.exp(-1.1 * dt);
    this.tubes.forEach((tube, i) => {
      tube.rotation.z = Math.sin(this.time * 8 + i * 1.3) * this.swing;
    });
    this.glow.setEnabled(this.rung);
  }
}

export class Glass {
  broken = false;
  readonly at: Vector3;
  private readonly box: MovingBox;
  private readonly pane: TransformNode;
  private readonly shards: { mesh: Mesh; velocity: Vector3 }[] = [];
  private age = 0;

  constructor(private readonly scene: Scene, cast: AddCaster, readonly signal: string, at: Vector3, private readonly size: Vec3) {
    const centre = at.add(new Vector3(0, size[1] / 2, 0));
    this.at = centre;
    this.box = new MovingBox(scene, centre, size);
    this.pane = new TransformNode("glass", scene);
    this.pane.position.copyFrom(centre);
    const sheet = part(scene, () => {}, box(scene, size, 0.04), "#a9e4ef", this.pane, 0, 0, 0, 0.3);
    sheet.visibility = 0.6;
    // Cracks show that it is ready to break.
    const wide = size[2] > size[0];
    for (const [a, along, up, length] of [[0.7, 0.1, 0.5, 1.5], [-0.5, -0.2, -0.1, 1.3], [1.3, 0.4, -0.5, 1], [0.1, -0.45, 0.7, 0.8]] as const) {
      const crack = box(scene, wide ? [size[0] + 0.05, length, 0.05] : [0.05, length, size[2] + 0.05], 0.01);
      part(scene, cast, crack, "#ffffff", this.pane, wide ? 0 : along, up, wide ? along : 0, 0.4);
      crack.rotation.set(wide ? a : 0, 0, wide ? 0 : a);
    }
  }

  removeNow(): void {
    if (this.broken) return;
    this.broken = true;
    this.box.dispose();
    this.pane.dispose();
  }

  shatter(): void {
    if (this.broken) return;
    this.removeNow();
    for (let i = 0; i < 16; i++) {
      const mesh = box(this.scene, [0.3, 0.3, 0.06], 0.02);
      mesh.material = matte(this.scene, "#c5eff6", 0.4);
      mesh.position.copyFrom(this.at).addInPlaceFromFloats(
        (Math.random() - 0.5) * this.size[0], (Math.random() - 0.5) * this.size[1], (Math.random() - 0.5) * this.size[2],
      );
      this.shards.push({ mesh, velocity: new Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4) });
    }
  }

  draw(dt: number): void {
    if (!this.shards.length) return;
    this.age += dt;
    for (const s of this.shards) {
      s.velocity.y -= 12 * dt;
      s.mesh.position.addInPlace(s.velocity.scale(dt));
      s.mesh.rotation.addInPlaceFromFloats(5 * dt, 4 * dt, 3 * dt);
      s.mesh.scaling.setAll(Math.max(0.01, 1 - this.age));
    }
    if (this.age < 1) return;
    for (const s of this.shards) s.mesh.dispose();
    this.shards.length = 0;
  }
}

export class Chest {
  opened = false;
  private readonly lid: TransformNode;

  constructor(scene: Scene, cast: AddCaster, readonly id: string, readonly gives: "whistle" | "treats", readonly at: Vector3, yaw: number) {
    const root = new TransformNode("chest", scene);
    root.position.copyFrom(at);
    root.rotation.y = yaw;
    part(scene, cast, box(scene, [1.3, 0.7, 0.9], 0.12), "#b98253", root, 0, 0.35, 0);
    for (const x of [-0.42, 0.42]) part(scene, cast, box(scene, [0.16, 0.74, 0.95], 0.04), "#f0c04f", root, x, 0.35, 0);
    this.lid = new TransformNode("chestLid", scene);
    this.lid.parent = root;
    this.lid.position.set(0, 0.68, -0.42);
    part(scene, cast, box(scene, [1.36, 0.36, 0.96], 0.17), "#a06a3a", this.lid, 0, 0.14, 0.42);
    part(scene, cast, CreateSphere("clasp", { diameter: 0.24, segments: 10 }, scene), "#f0c04f", this.lid, 0, 0.02, 0.92);
    solidPillar(scene, at, 0.6, 0.9);
  }

  openNow(): void {
    this.opened = true;
    this.lid.rotation.x = -1.7;
  }

  draw(dt: number): void {
    if (this.opened) this.lid.rotation.x = lerp(this.lid.rotation.x, -1.7, damp(7, dt));
  }
}

export class FloorKey {
  taken = false;
  private time = 0;
  private readonly root: TransformNode;

  constructor(scene: Scene, cast: AddCaster, readonly id: string, readonly at: Vector3) {
    this.root = new TransformNode("key", scene);
    this.root.position.copyFrom(at);
    this.root.scaling.setAll(1.3);
    const ring = part(scene, cast, CreateTorus("keyRing", { diameter: 0.3, thickness: 0.09, tessellation: 20 }, scene), "#f0c04f", this.root, 0, 0.25, 0, 0.2);
    ring.rotation.x = Math.PI / 2;
    part(scene, cast, box(scene, [0.09, 0.5, 0.09], 0.03), "#f0c04f", this.root, 0, -0.12, 0, 0.2);
    for (const y of [-0.3, -0.16]) part(scene, cast, box(scene, [0.18, 0.08, 0.08], 0.03), "#f0c04f", this.root, 0.1, y, 0, 0.2);
  }

  take(): void {
    this.taken = true;
    this.root.dispose();
  }

  draw(dt: number): void {
    if (this.taken) return;
    this.time += dt;
    this.root.position.y = this.at.y + 0.9 + Math.sin(this.time * 2.5) * 0.1;
    this.root.rotation.y = this.time * 1.8;
  }
}

export class GreatBell {
  readonly at: Vector3;
  private swing = 0;
  private time = 0;
  private readonly pivot: TransformNode;

  constructor(scene: Scene, cast: AddCaster, at: Vector3) {
    this.at = at;
    for (const x of [-2.4, 2.4]) {
      const foot = at.add(new Vector3(x, 0, 0));
      part(scene, cast, box(scene, [0.5, 5.2, 0.5], 0.15), "#8d5f3c", null, foot.x, foot.y + 2.6, foot.z);
      solidPillar(scene, foot, 0.35, 5);
    }
    part(scene, cast, box(scene, [5.6, 0.5, 0.6], 0.2), "#a06a3a", null, at.x, at.y + 5.2, at.z);
    this.pivot = new TransformNode("bellPivot", scene);
    this.pivot.position.set(at.x, at.y + 5, at.z);
    const shape = [[0, -0.2], [0.5, -0.25], [0.75, -0.7], [0.9, -1.6], [1.25, -2.3], [1.35, -2.5]].map(([r, y]) => new Vector3(r, y, 0));
    part(scene, cast, CreateLathe("bell", { shape, tessellation: 32, sideOrientation: Mesh.DOUBLESIDE }, scene), "#f0c04f", this.pivot, 0, 0, 0, 0.12);
    part(scene, cast, CreateTorus("bellBand", { diameter: 2.65, thickness: 0.16, tessellation: 32 }, scene), "#d19a35", this.pivot, 0, -2.45, 0);
    part(scene, cast, CreateSphere("clapper", { diameter: 0.6, segments: 12 }, scene), "#a06a3a", this.pivot, 0, -2.6, 0);
    // Closed, sleepy eyes.
    for (const x of [-0.32, 0.32]) part(scene, cast, box(scene, [0.34, 0.07, 0.08], 0.03), "#5f4a6e", this.pivot, x, -1.45, -0.9);
  }

  ring(): void {
    this.swing = 0.55;
    this.time = 0;
  }

  draw(dt: number): void {
    this.time += dt;
    this.swing *= Math.exp(-0.35 * dt);
    this.pivot.rotation.x = Math.sin(this.time * 3) * this.swing;
  }
}

/** The village flag: a coral cloth with a cream paw print, hanging out to +X from its pole. */
export function buildFlagCloth(scene: Scene, add: (mesh: Mesh, hex: string, x: number, y: number, z: number) => Mesh, size: number): void {
  add(box(scene, [size, size * 0.64, 0.05], 0.025), "#ee8a6f", size / 2, 0, 0);
  for (const [x, y, d] of [[0.5, -0.08, 0.26], [0.33, 0.1, 0.13], [0.5, 0.17, 0.13], [0.67, 0.1, 0.13]] as const) {
    add(CreateSphere("flagPaw", { diameter: d * size, segments: 10 }, scene), "#fff6e4", x * size, y * size, 0).scaling.z = 0.1 / (d * size);
  }
}

/** The flag where the Grabbits left it, waiting to be taken. */
export class LostFlag {
  private time = 0;
  private readonly root: TransformNode;

  constructor(scene: Scene, cast: AddCaster, readonly at: Vector3) {
    this.root = new TransformNode("lostFlag", scene);
    this.root.position.copyFrom(at);
    const add = (mesh: Mesh, hex: string, x: number, y: number, z: number): Mesh => part(scene, cast, mesh, hex, this.root, x, y, z, 0.15);
    add(CreateCylinder("flagStick", { height: 2.2, diameter: 0.09, tessellation: 10 }, scene), "#8d5f3c", 0, 1.1, 0);
    add(CreateSphere("flagKnob", { diameter: 0.2, segments: 10 }, scene), "#f0c04f", 0, 2.25, 0);
    const cloth = new TransformNode("lostCloth", scene);
    cloth.parent = this.root;
    cloth.position.y = 1.75;
    buildFlagCloth(scene, (mesh, hex, x, y, z) => part(scene, cast, mesh, hex, cloth, x, y, z, 0.15), 1.1);
  }

  take(): void {
    this.root.dispose();
  }

  draw(dt: number): void {
    if (this.root.isDisposed()) return;
    this.time += dt;
    this.root.rotation.y = Math.sin(this.time * 1.2) * 0.35;
  }
}

/** Low enough for the raised flag to be in view from the doorway. */
const POLE_HEIGHT = 3.8;

/** Bare until the flag is brought back; then the flag climbs to the top. */
export class FlagPole {
  raised = false;
  private time = 0;
  private readonly cloth: TransformNode;

  constructor(scene: Scene, cast: AddCaster, readonly at: Vector3) {
    const add = (mesh: Mesh, hex: string, y: number): Mesh => part(scene, cast, mesh, hex, null, at.x, at.y + y, at.z);
    add(CreateCylinder("poleFoot", { height: 0.3, diameterTop: 1, diameterBottom: 1.3, tessellation: 24 }, scene), "#a9a3b8", 0.15);
    add(CreateCylinder("pole", { height: POLE_HEIGHT, diameter: 0.16, tessellation: 14 }, scene), "#efe0c2", POLE_HEIGHT / 2);
    add(CreateSphere("poleKnob", { diameter: 0.36, segments: 12 }, scene), "#f0c04f", POLE_HEIGHT + 0.1);
    this.cloth = new TransformNode("raisedCloth", scene);
    this.cloth.position.set(at.x, at.y + 1.2, at.z);
    buildFlagCloth(scene, (mesh, hex, x, y, z) => part(scene, cast, mesh, hex, this.cloth, x, y, z, 0.15), 1.7);
    this.cloth.setEnabled(false);
    solidPillar(scene, at, 0.6, 8); // Taller than it looks, so nobody can climb it.
  }

  raise(): void {
    this.raised = true;
    this.cloth.setEnabled(true);
  }

  /** Already at the top, for saved games. */
  raiseNow(): void {
    this.raise();
    this.cloth.position.y = this.at.y + POLE_HEIGHT - 0.7;
  }

  draw(dt: number): void {
    if (!this.raised) return;
    this.time += dt;
    this.cloth.position.y = approach(this.cloth.position.y, this.at.y + POLE_HEIGHT - 0.7, 1.6 * dt);
    this.cloth.rotation.y = Math.PI + Math.sin(this.time * 1.5) * 0.25;
  }
}

export class Sign {
  constructor(scene: Scene, cast: AddCaster, readonly at: Vector3, yaw: number, readonly text: string) {
    const root = new TransformNode("sign", scene);
    root.position.copyFrom(at);
    root.rotation.y = yaw;
    part(scene, cast, CreateCylinder("signPost", { height: 1.2, diameter: 0.14, tessellation: 10 }, scene), "#8d5f3c", root, 0, 0.6, 0);
    part(scene, cast, box(scene, [1.3, 0.75, 0.14], 0.06), "#d9a566", root, 0, 1.15, 0.05);
    for (const [y, w] of [[1.3, 0.9], [1.15, 0.7], [1, 0.8]] as const) part(scene, cast, box(scene, [w, 0.05, 0.04], 0.02), "#8d5f3c", root, 0, y, 0.13);
    solidPillar(scene, at, 0.3, 1.5);
  }
}
