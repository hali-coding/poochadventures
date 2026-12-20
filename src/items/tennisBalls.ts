import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeSphere } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import { LAYER_BALL, LAYER_WORLD } from "../engine/physics";
import { matte } from "../engine/shapes";
import type { LevelDef } from "../levels/types";
import { Basket, pointOnThrow, type Throw } from "../rules/throwArc";
import { TUNING } from "../rules/tuning";

const B = TUNING.ball;

export function makeBallMesh(scene: Scene): Mesh {
  const ball = CreateSphere("tennisBall", { diameter: B.radius * 2, segments: 14 }, scene);
  ball.material = matte(scene, "#d6e64c", 0.15);
  // Two bent rings suggest the seam.
  for (const side of [-1, 1]) {
    const seam = CreateTorus("seam", { diameter: B.radius * 1.5, thickness: 0.022, tessellation: 20 }, scene);
    seam.material = matte(scene, "#fffbe8", 0.1);
    seam.parent = ball;
    seam.position.x = side * B.radius * 0.64;
    seam.rotation.z = Math.PI / 2;
  }
  return ball;
}

export interface LooseBall {
  node: TransformNode;
  mesh: Mesh;
  body: PhysicsBody;
  previous: Vector3;
  previousTurn: Quaternion;
  lastSpeedY: number;
  age: number;
  /** It has bounced at least once, so enemies can hear it. */
  landed: boolean;
}

/** Real bouncing balls, plus the baskets they come from and the aiming arc. */
export class TennisBalls {
  readonly loose: LooseBall[] = [];
  readonly baskets: { rules: Basket; at: Vector3; balls: Mesh[]; cooldown: number }[] = [];
  onBounce: (strength: number) => void = () => {};
  private readonly shape: PhysicsShapeSphere;
  private readonly dots: Mesh[] = [];
  private readonly landing: Mesh;

  constructor(
    private readonly scene: Scene,
    def: LevelDef,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly addCaster: (mesh: AbstractMesh) => void,
  ) {
    this.shape = new PhysicsShapeSphere(Vector3.Zero(), B.radius, scene);
    this.shape.filterMembershipMask = LAYER_BALL;
    this.shape.filterCollideMask = LAYER_WORLD;
    this.shape.material = { friction: 0.7, restitution: 0.62 };
    for (const b of def.baskets) this.buildBasket(b.x, b.y ?? groundAt(b.x, b.z), b.z);

    const dotMaterial = matte(scene, "#fffbe8", 0.5);
    for (let i = 0; i < 14; i++) {
      const dot = CreateSphere("aimDot", { diameter: 0.15 - i * 0.004, segments: 6 }, scene);
      dot.material = dotMaterial;
      dot.setEnabled(false);
      this.dots.push(dot);
    }
    this.landing = CreateTorus("aimRing", { diameter: 1, thickness: 0.09, tessellation: 28 }, scene);
    this.landing.material = dotMaterial;
    this.landing.setEnabled(false);
  }

  private buildBasket(x: number, y: number, z: number): void {
    const root = new TransformNode("basket", this.scene);
    root.position.set(x, y, z);
    const profile: [number, number][] = [[0, 0.03], [0.3, 0.03], [0.36, 0.2], [0.42, 0.38]];
    const shape = profile.map(([r, h]) => new Vector3(r, h, 0));
    const side = CreateLathe("basketSide", { shape, tessellation: 20, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    side.material = matte(this.scene, "#c98f56");
    side.parent = root;
    this.addCaster(side);
    for (const [d, h] of [[0.84, 0.38], [0.76, 0.22], [0.64, 0.06]] as const) {
      const band = CreateTorus("basketBand", { diameter: d, thickness: 0.06, tessellation: 22 }, this.scene);
      band.material = matte(this.scene, "#a06a3a");
      band.parent = root;
      band.position.y = h;
      this.addCaster(band);
    }
    const spots: [number, number, number][] = [[-0.15, 0.36, -0.08], [0.16, 0.36, -0.06], [0, 0.38, 0.17]];
    const balls = spots.map(([bx, by, bz], i) => {
      const ball = makeBallMesh(this.scene);
      ball.parent = root;
      ball.position.set(bx, by, bz);
      ball.rotation.set(i, i * 2, 0);
      this.addCaster(ball);
      return ball;
    });
    this.baskets.push({ rules: new Basket(), at: root.position, balls, cooldown: 0 });
  }

  spawn(at: Vector3, velocity: Vector3): LooseBall {
    if (this.loose.length >= 8) this.remove(this.loose[0]!);
    const node = new TransformNode("looseBall", this.scene);
    node.position.copyFrom(at);
    node.rotationQuaternion = Quaternion.Identity();
    const body = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, this.scene);
    body.shape = this.shape;
    body.setMassProperties({ mass: 0.2 });
    body.setLinearDamping(0);
    body.setAngularDamping(1.5);
    body.setLinearVelocity(velocity);
    body.setAngularVelocity(new Vector3(velocity.z, 0, -velocity.x));
    const mesh = makeBallMesh(this.scene);
    mesh.rotationQuaternion = Quaternion.Identity();
    mesh.position.copyFrom(at);
    this.addCaster(mesh);
    const ball: LooseBall = {
      node, mesh, body, previous: at.clone(), previousTurn: Quaternion.Identity(), lastSpeedY: velocity.y, age: 0, landed: false,
    };
    this.loose.push(ball);
    return ball;
  }

  remove(ball: LooseBall): void {
    const i = this.loose.indexOf(ball);
    if (i < 0) return;
    this.loose.splice(i, 1);
    ball.body.dispose();
    ball.node.dispose();
    ball.mesh.dispose();
  }

  /** Call just before the physics step, so drawing can blend between steps. */
  beforeStep(): void {
    for (const b of this.loose) {
      b.previous.copyFrom(b.node.position);
      b.previousTurn.copyFrom(b.node.rotationQuaternion!);
    }
  }

  /** Call after the physics step. Returns how many balls the hero picked up. */
  update(dt: number, hero: Vector3, room: number): number {
    let picked = 0;
    for (const b of [...this.loose]) {
      b.age += dt;
      const p = b.node.position;
      const speedY = b.body.getLinearVelocity().y;
      if (b.lastSpeedY < -1 && speedY > b.lastSpeedY + 1.5) {
        b.landed = true;
        this.onBounce(Math.min(1, -b.lastSpeedY / 10));
      }
      if (b.age > 2.5) b.landed = true;
      b.lastSpeedY = speedY;
      const lost = p.y < -2.6 || p.y < this.groundAt(p.x, p.z) - 1 || b.age > B.lifetime;
      const near = Math.hypot(p.x - hero.x, p.z - hero.z) < B.pickUpRange && Math.abs(p.y - hero.y) < 1.6;
      if (lost) {
        this.remove(b);
      } else if (near && b.age > B.pickUpDelay && picked < room) {
        picked++;
        this.remove(b);
      }
    }
    for (const b of this.baskets) {
      b.rules.update(dt);
      b.cooldown -= dt;
      const near = Math.hypot(b.at.x - hero.x, b.at.z - hero.z) < 1.2 && Math.abs(b.at.y - hero.y) < 1.2;
      if (near && b.cooldown <= 0 && picked < room && b.rules.take()) {
        picked++;
        b.cooldown = 0.18;
      }
      b.balls.forEach((mesh, i) => mesh.setEnabled(i < b.rules.balls));
    }
    return picked;
  }

  /** Nearest ball an enemy could hear, if any. */
  nearestLanded(x: number, y: number, z: number): LooseBall | null {
    let best: LooseBall | null = null;
    let bestDistance: number = B.noticeRange;
    for (const b of this.loose) {
      const p = b.node.position;
      const d = Math.hypot(p.x - x, p.z - z);
      if (!b.landed || d > bestDistance || Math.abs(p.y - y) > 1.5) continue;
      best = b;
      bestDistance = d;
    }
    return best;
  }

  showArc(t: Throw | null): void {
    this.landing.setEnabled(t !== null);
    this.dots.forEach((dot, i) => {
      dot.setEnabled(t !== null);
      if (t) {
        const p = pointOnThrow(t, (t.time * (i + 1)) / (this.dots.length + 0.5));
        dot.position.set(p.x, p.y, p.z);
      }
    });
    if (!t) return;
    const end = pointOnThrow(t, t.time);
    this.landing.position.set(end.x, end.y + 0.06, end.z);
  }

  draw(alpha: number): void {
    for (const b of this.loose) {
      Vector3.LerpToRef(b.previous, b.node.position, alpha, b.mesh.position);
      Quaternion.SlerpToRef(b.previousTurn, b.node.rotationQuaternion!, alpha, b.mesh.rotationQuaternion!);
    }
  }
}
