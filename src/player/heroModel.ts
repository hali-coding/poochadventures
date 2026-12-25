import type { Material } from "@babylonjs/core/Materials/material";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { matte, roundedBox, surface } from "../engine/shapes";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { buildFlagCloth } from "../world/contraptions";

const COAT = "#6f86a8";
const COAT_DARK = "#566b8c";
const CREAM = "#f6e8d0";
const PLUM = "#7d3f6b";
const PLUM_DARK = "#5f2d52";
const TEAL = "#2fa79b";
const TAN = "#d9a566";
const TAN_DARK = "#b97f45";
const BOOT = "#8a5236";
const SOLE = "#5d3626";
const DARK = "#2c2430";
const GOLD = "#f0c04f";

/** Two-part limb: rotate `upper` at the shoulder or hip, `lower` at the elbow or knee. */
export interface Limb {
  upper: TransformNode;
  lower: TransformNode;
}

/** Tumble the greyhound: rigid parts on a small skeleton of nodes. Faces +Z. */
export class HeroModel {
  readonly root: TransformNode;
  /** Pivot at hip height: leaning, bobbing and rolling happen here. */
  readonly hips: TransformNode;
  readonly chest: TransformNode;
  readonly neck: TransformNode;
  readonly head: TransformNode;
  readonly hat: TransformNode;
  readonly ears: [TransformNode, TransformNode];
  readonly eyelids: [TransformNode, TransformNode];
  readonly tongue: TransformNode;
  readonly jaw: TransformNode;
  readonly scarfTail: TransformNode;
  readonly poncho: TransformNode;
  readonly arms: [Limb, Limb];
  readonly legs: [Limb, Limb];
  /** The bedroll, worn on the back or held in the paws. */
  readonly bedroll: TransformNode;
  /** The village flag, worn on the back while it is being carried. */
  readonly flag: TransformNode;
  readonly tail: TransformNode[] = [];
  readonly meshes: Mesh[] = [];
  static readonly HIP_HEIGHT = 0.76;
  static readonly HAT_HEIGHT = 0.145;

  constructor(private readonly scene: Scene) {
    this.root = new TransformNode("hero", scene);
    this.hips = this.node("hips", this.root, 0, HeroModel.HIP_HEIGHT, 0);
    this.chest = this.node("chest", this.hips, 0, 0.1, 0);
    this.buildTorso();
    this.poncho = this.node("poncho", this.chest, 0, 0.47, 0);
    this.buildPoncho();
    this.neck = this.node("neck", this.chest, 0, 0.44, 0.02);
    this.capsule("neckMesh", this.neck, 0.085, 0.28, COAT, 0, 0.07, 0);
    this.scarfTail = this.node("scarfTail", this.neck, 0, 0.03, -0.12);
    this.buildNeckerchief();
    this.head = this.node("head", this.neck, 0, 0.24, 0.04);
    this.eyelids = [this.node("lidL", this.head, -0.098, 0.065, 0.115), this.node("lidR", this.head, 0.098, 0.065, 0.115)];
    this.jaw = this.node("jaw", this.head, 0, -0.055, 0.1);
    this.tongue = this.node("tongue", this.jaw, 0, 0.005, 0.16);
    this.ears = [this.node("earL", this.head, -0.14, 0.085, -0.05), this.node("earR", this.head, 0.14, 0.085, -0.05)];
    this.buildHead();
    this.hat = this.node("hat", this.head, 0, HeroModel.HAT_HEIGHT, -0.04);
    this.buildHat();
    this.head.scaling.setAll(1.3); // A big head reads as friendly and shows the face.
    this.arms = [this.buildArm(-1), this.buildArm(1)];
    this.legs = [this.buildLeg(-1), this.buildLeg(1)];
    this.buildTail();
    this.bedroll = this.node("bedroll", this.chest, 0, 0, 0);
    this.buildBedroll();
    this.wearBedroll();
    this.flag = this.node("carriedFlag", this.chest, 0.12, 0.15, -0.36);
    this.buildFlag();
  }

  private node(name: string, parent: TransformNode, x: number, y: number, z: number): TransformNode {
    const n = new TransformNode(name, this.scene);
    n.parent = parent;
    n.position.set(x, y, z);
    return n;
  }

  private add(mesh: Mesh, parent: TransformNode, color: string | Material, x = 0, y = 0, z = 0): Mesh {
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = typeof color === "string" ? matte(this.scene, color, 0.06) : color;
    this.meshes.push(mesh);
    return mesh;
  }

  private ball(
    name: string,
    parent: TransformNode,
    size: [number, number, number],
    color: string,
    x = 0,
    y = 0,
    z = 0,
  ): Mesh {
    const m = this.add(CreateSphere(name, { diameter: 1, segments: 14 }, this.scene), parent, color, x, y, z);
    m.scaling.set(...size);
    return m;
  }

  private capsule(
    name: string,
    parent: TransformNode,
    radius: number,
    height: number,
    color: string,
    x = 0,
    y = 0,
    z = 0,
    radiusTop = radius,
  ): Mesh {
    const options = { radius, radiusTop, radiusBottom: radius, height, tessellation: 14, capSubdivisions: 5 };
    return this.add(CreateCapsule(name, options, this.scene), parent, color, x, y, z);
  }

  private lathe(name: string, parent: TransformNode, profile: [number, number][], color: string): Mesh {
    const shape = profile.map(([r, y]) => new Vector3(r, y, 0));
    const m = CreateLathe(name, { shape, tessellation: 22, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    return this.add(m, parent, color);
  }

  private buildTorso(): void {
    this.ball("pelvis", this.hips, [0.31, 0.26, 0.27], COAT_DARK, 0, 0, 0);
    const belt = this.add(
      CreateTorus("belt", { diameter: 0.25, thickness: 0.055, tessellation: 22 }, this.scene),
      this.hips, BOOT, 0, 0.09, 0,
    );
    belt.scaling.y = 1.1;
    this.ball("buckle", this.hips, [0.09, 0.075, 0.04], GOLD, 0, 0.09, 0.15);
    // Greyhound silhouette: pinched waist rising to a deep chest.
    const trunk = this.lathe(
      "trunk",
      this.chest,
      [[0, -0.06], [0.115, -0.05], [0.11, 0.04], [0.135, 0.14], [0.175, 0.25], [0.175, 0.35], [0.12, 0.44], [0, 0.47]],
      COAT,
    );
    trunk.scaling.z = 1.12;
    this.ball("bib", this.chest, [0.25, 0.38, 0.2], CREAM, 0, 0.22, 0.095);
  }

  private buildPoncho(): void {
    const bell = this.lathe("ponchoMesh", this.poncho, [[0.09, 0.03], [0.17, -0.005], [0.25, -0.09], [0.315, -0.225]], TAN);
    const stripe = this.lathe("ponchoStripe", this.poncho, [[0.262, -0.1], [0.284, -0.14]], TEAL);
    const hem = this.lathe("ponchoHem", this.poncho, [[0.306, -0.19], [0.322, -0.228]], TAN_DARK);
    stripe.scaling.set(1.015, 1, 1.015);
    hem.scaling.set(1.015, 1, 1.015);
    for (const m of [bell, stripe, hem]) m.scaling.z *= 0.9;
    const count = 26;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const strand = CreateCylinder("fringe", { height: 0.075, diameterTop: 0.034, diameterBottom: 0.012, tessellation: 5 }, this.scene);
      this.add(strand, this.poncho, TAN_DARK, Math.sin(a) * 0.318, -0.258, Math.cos(a) * 0.286);
    }
  }

  private buildNeckerchief(): void {
    const wrap = this.add(
      CreateTorus("scarf", { diameter: 0.2, thickness: 0.085, tessellation: 22 }, this.scene),
      this.neck, TEAL, 0, 0.03, 0,
    );
    wrap.scaling.y = 1.1;
    const bib = this.add(
      CreateCylinder("scarfBib", { height: 0.19, diameterTop: 0.25, diameterBottom: 0.01, tessellation: 16 }, this.scene),
      this.neck, TEAL, 0, -0.055, 0.1,
    );
    bib.scaling.z = 0.35;
    bib.rotation.x = -0.45;
    this.ball("knot", this.scarfTail, [0.085, 0.075, 0.07], TEAL);
    for (const side of [-1, 1]) {
      const end = this.capsule("scarfEnd", this.scarfTail, 0.036, 0.2, TEAL, side * 0.045, -0.09, -0.03, 0.018);
      end.scaling.z = 0.5;
      end.rotation.set(0.25, 0, side * 0.35);
    }
  }

  private buildHead(): void {
    this.ball("skull", this.head, [0.32, 0.29, 0.33], COAT);
    const muzzle = this.lathe("muzzle", this.head, [[0.112, 0], [0.098, 0.08], [0.077, 0.17], [0.063, 0.25], [0.045, 0.29], [0, 0.305]], COAT);
    muzzle.rotation.x = Math.PI / 2 + 0.1;
    muzzle.position.set(0, -0.012, 0.095);
    muzzle.scaling.z = 0.8;
    this.ball("blaze", this.head, [0.07, 0.05, 0.28], CREAM, 0, 0.048, 0.2).rotation.x = 0.2;
    this.ball("nose", this.head, [0.085, 0.066, 0.065], DARK, 0, -0.012, 0.4);
    this.ball("noseShine", this.head, [0.026, 0.016, 0.016], "#ffffff", 0.012, 0.015, 0.422);
    const chin = this.ball("chin", this.jaw, [0.125, 0.055, 0.26], CREAM, 0, 0, 0.11);
    chin.rotation.x = 0.06;
    const tongue = this.ball("tongueMesh", this.tongue, [0.058, 0.022, 0.15], "#f08a94", 0, 0, 0.05);
    tongue.rotation.x = 0.35;

    for (const side of [-1, 1]) {
      const x = side * 0.098;
      this.ball("eyeWhite", this.head, [0.115, 0.135, 0.09], "#fffdf7", x, 0.065, 0.118);
      this.ball("iris", this.head, [0.076, 0.096, 0.05], "#8a5a2c", x * 0.96, 0.063, 0.146);
      this.ball("pupil", this.head, [0.052, 0.07, 0.034], DARK, x * 0.95, 0.063, 0.159);
      this.ball("glint", this.head, [0.023, 0.026, 0.014], "#ffffff", x * 0.95 + 0.013, 0.086, 0.173);
      const lid = this.eyelids[side < 0 ? 0 : 1];
      const dome = CreateSphere("lid", { diameter: 1, segments: 12, slice: 0.5 }, this.scene);
      this.add(dome, lid, COAT_DARK).scaling.set(0.129, 0.15, 0.125);

      const ear = this.ears[side < 0 ? 0 : 1];
      const flap = this.ball("ear", ear, [0.09, 0.045, 0.23], COAT_DARK, side * 0.02, 0, -0.1);
      flap.rotation.y = side * -0.25;
      this.ball("earTip", ear, [0.06, 0.036, 0.1], COAT_DARK, side * 0.055, -0.022, -0.2).rotation.x = -0.5;
    }
  }

  private buildHat(): void {
    // Wide brim: dips front and back, curls up at the sides, notched for the ears.
    const brim = surface("brim", this.scene, 48, 6, (u, v) => {
      const a = u * Math.PI * 2;
      const side = Math.abs(Math.sin(a));
      const notch = Math.exp(-(((Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) - 2.15) / 0.2) ** 2));
      const r = 0.12 + v * (0.2 + 0.025 * Math.cos(a) ** 2 - 0.095 * notch);
      return [Math.sin(a) * r, 0.115 * v * v * side ** 2.5 - 0.035 * v * v * Math.cos(a) ** 2, Math.cos(a) * r * 1.05];
    });
    const felt = matte(this.scene, PLUM, 0.061);
    felt.backFaceCulling = false;
    felt.twoSidedLighting = true;
    this.add(brim, this.hat, felt);
    const crown = this.lathe("crown", this.hat, [[0.165, -0.01], [0.158, 0.06], [0.142, 0.14], [0.112, 0.178], [0.05, 0.172], [0, 0.16]], PLUM);
    crown.scaling.z = 1.12;
    const band = this.lathe("band", this.hat, [[0.17, 0.002], [0.166, 0.045]], GOLD);
    band.scaling.z = 1.12;
    this.ball("pinchL", this.hat, [0.1, 0.07, 0.12], PLUM_DARK, -0.11, 0.142, 0.06).rotation.z = 0.7;
    this.ball("pinchR", this.hat, [0.1, 0.07, 0.12], PLUM_DARK, 0.11, 0.142, 0.06).rotation.z = -0.7;
    // A small leaf-green feather tucked in the band.
    const feather = this.ball("feather", this.hat, [0.025, 0.2, 0.06], "#9ccf6a", 0.172, 0.105, -0.05);
    feather.rotation.set(-0.5, 0, -0.2);
  }

  private buildArm(side: -1 | 1): Limb {
    const upper = this.node("armUpper", this.chest, side * 0.185, 0.37, 0);
    this.capsule("upperArm", upper, 0.05, 0.27, COAT, 0, -0.11, 0, 0.058);
    const lower = this.node("armLower", upper, 0, -0.22, 0);
    this.capsule("foreArm", lower, 0.041, 0.25, COAT, 0, -0.09, 0, 0.048);
    const cuff = CreateCylinder("cuff", { height: 0.075, diameterTop: 0.105, diameterBottom: 0.13, tessellation: 14 }, this.scene);
    this.add(cuff, lower, TAN_DARK, 0, -0.14, 0);
    this.ball("paw", lower, [0.12, 0.13, 0.13], CREAM, 0, -0.225, 0.005);
    this.ball("thumb", lower, [0.045, 0.07, 0.05], CREAM, -side * 0.055, -0.205, 0.035);
    return { upper, lower };
  }

  private buildLeg(side: -1 | 1): Limb {
    const upper = this.node("legUpper", this.hips, side * 0.095, -0.03, 0);
    this.capsule("thigh", upper, 0.062, 0.42, COAT, 0, -0.15, 0, 0.092);
    const lower = this.node("legLower", upper, 0, -0.33, 0);
    this.capsule("shin", lower, 0.045, 0.34, COAT, 0, -0.1, 0, 0.056);
    const shaft = CreateCylinder("bootShaft", { height: 0.2, diameterTop: 0.175, diameterBottom: 0.14, tessellation: 16 }, this.scene);
    this.add(shaft, lower, BOOT, 0, -0.2, 0);
    const trim = CreateTorus("bootTrim", { diameter: 0.165, thickness: 0.03, tessellation: 18 }, this.scene);
    this.add(trim, lower, GOLD, 0, -0.105, 0);
    this.ball("bootFoot", lower, [0.165, 0.15, 0.3], BOOT, 0, -0.325, 0.055);
    const sole = roundedBox("sole", this.scene, [0.16, 0.05, 0.29], 0.024, Color3.White());
    this.add(sole, lower, SOLE, 0, -0.375, 0.055);
    return { upper, lower };
  }

  private buildTail(): void {
    let parent = this.node("tailBase", this.hips, 0, 0.02, -0.12);
    this.tail.push(parent);
    for (let i = 0; i < 5; i++) {
      const r = 0.034 - i * 0.004;
      const bone = this.capsule("tailPart", parent, r, 0.17, i === 4 ? CREAM : COAT, 0, 0, -0.065, r);
      bone.rotation.x = Math.PI / 2;
      if (i < 4) {
        parent = this.node("tailJoint", parent, 0, 0, -0.125);
        this.tail.push(parent);
      }
    }
  }

  private buildFlag(): void {
    this.flag.rotation.set(-0.12, 0, -0.18);
    const stick = CreateCylinder("carriedStick", { height: 1.5, diameter: 0.045, tessellation: 10 }, this.scene);
    this.add(stick, this.flag, BOOT, 0, 0.6, 0);
    const cloth = this.node("carriedCloth", this.flag, 0, 1.13, 0);
    buildFlagCloth(this.scene, (mesh, hex, x, y, z) => this.add(mesh, cloth, hex, x, y, z), 0.62);
    this.flag.setEnabled(false);
  }

  private placeBedroll(parent: TransformNode, at: [number, number, number], turn: [number, number, number], size: number): void {
    this.bedroll.parent = parent;
    this.bedroll.position.set(...at);
    this.bedroll.rotation.set(...turn);
    this.bedroll.scaling.setAll(size);
  }

  wearBedroll(): void {
    this.placeBedroll(this.chest, [0, 0.2, -0.235], [0, 0, 0.32], 1);
  }

  /** Gripped by one end in the right paw, like a big soft bat. */
  swingBedroll(): void {
    this.placeBedroll(this.arms[1].lower, [0, -0.28, 0.33], [0, Math.PI / 2, 0], 1.45);
  }

  /** Held across the body in both paws. */
  blockBedroll(): void {
    this.placeBedroll(this.chest, [0, 0.2, 0.43], [0, 0, 0.12], 1.5);
  }

  private buildBedroll(): void {
    const holder = this.bedroll;
    const roll = CreateCylinder("rollMesh", { height: 0.5, diameter: 0.17, tessellation: 20 }, this.scene);
    this.add(roll, holder, "#e7d3ae").rotation.z = Math.PI / 2;
    for (const x of [-0.14, 0.14]) {
      const strap = CreateTorus("strap", { diameter: 0.165, thickness: 0.03, tessellation: 18 }, this.scene);
      this.add(strap, holder, BOOT, x).rotation.z = Math.PI / 2;
    }
    for (const x of [-0.25, 0.25]) {
      for (const d of [0.12, 0.05]) {
        const ring = CreateTorus("rollEnd", { diameter: d, thickness: 0.018, tessellation: 16 }, this.scene);
        this.add(ring, holder, "#c98a5e", x).rotation.z = Math.PI / 2;
      }
    }
  }
}
