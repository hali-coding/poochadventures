import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Figure } from "../characters/figure";
import { cloth, eye, EYE_WHITE, fur, GLINT, leather, metal, type Paint, shell } from "../characters/look";
import { roundedBox, surface } from "../engine/shapes";
import { buildFlagCloth } from "../world/contraptions";

const COAT = fur("#6f86a8");
const COAT_DARK = fur("#566b8c");
const CREAM = fur("#f6e8d0");
const PLUM = cloth("#7d3f6b");
const PLUM_DARK = cloth("#5f2d52");
const TEAL = cloth("#2fa79b");
const TAN = cloth("#d9a566");
const TAN_DARK = cloth("#b97f45");
const BOOT = leather("#8a5236");
const SOLE = leather("#5d3626");
const NOSE = shell("#2c2430");
const PUPIL = eye("#2c2430");
const TONGUE = shell("#f08a94");
const IRIS = eye("#8a5a2c");
const FEATHER = fur("#9ccf6a");
const CUFF = leather("#b97f45");
const BAND = cloth("#f0c04f");
const BLANKET = cloth("#e7d3ae");
const BLANKET_EDGE = cloth("#c98a5e");
const GOLD = metal("#f0c04f");

/** Two-part limb: rotate `upper` at the shoulder or hip, `lower` at the elbow or knee. */
export interface Limb {
  upper: TransformNode;
  lower: TransformNode;
}

/** Tumble the greyhound: soft parts on a small skeleton of nodes. Faces +Z. */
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
  readonly meshes: AbstractMesh[] = [];
  private readonly figure: Figure;
  /** Parts that melt together, by where they are. */
  private readonly headParts: Mesh[] = [];
  private readonly bodyParts: Mesh[] = [];
  private readonly hatParts: Mesh[] = [];
  private readonly paws: Mesh[][] = [];
  private readonly boots: Mesh[][] = [];
  static readonly HIP_HEIGHT = 0.76;
  static readonly HAT_HEIGHT = 0.145;

  constructor(private readonly scene: Scene) {
    this.figure = new Figure(scene, "tumble", (mesh) => this.meshes.push(mesh));
    this.root = this.figure.node(null);
    this.hips = this.figure.node(this.root, 0, HeroModel.HIP_HEIGHT, 0);
    this.chest = this.figure.node(this.hips, 0, 0.1, 0);
    this.buildTorso();
    this.poncho = this.figure.node(this.chest, 0, 0.47, 0);
    this.buildPoncho();
    this.neck = this.figure.node(this.chest, 0, 0.44, 0.02);
    this.bodyParts.push(this.figure.limb(this.neck, -0.02, 0.092, 0.16, 0.085, COAT));
    this.scarfTail = this.figure.node(this.neck, 0, 0.03, -0.12);
    this.buildNeckerchief();
    this.head = this.figure.node(this.neck, 0, 0.24, 0.04);
    this.eyelids = [this.figure.node(this.head, -0.098, 0.065, 0.115), this.figure.node(this.head, 0.098, 0.065, 0.115)];
    this.jaw = this.figure.node(this.head, 0, -0.055, 0.1);
    this.tongue = this.figure.node(this.jaw, 0, 0.005, 0.16);
    this.ears = [this.figure.node(this.head, -0.14, 0.085, -0.05), this.figure.node(this.head, 0.14, 0.085, -0.05)];
    this.buildHead();
    this.hat = this.figure.node(this.head, 0, HeroModel.HAT_HEIGHT, -0.04);
    this.buildHat();
    this.head.scaling.setAll(1.3); // A big head reads as friendly and shows the face.
    this.arms = [this.buildArm(-1), this.buildArm(1)];
    this.legs = [this.buildLeg(-1), this.buildLeg(1)];
    this.buildTail();
    this.bedroll = this.figure.node(this.chest, 0, 0, 0);
    this.buildBedroll();
    this.wearBedroll();
    this.flag = this.figure.node(this.chest, 0.12, 0.15, -0.36);
    this.buildFlag();
    this.join();
  }

  private buildTorso(): void {
    const { figure } = this;
    const pelvis = figure.ball(this.hips, [0.31, 0.26, 0.27], COAT_DARK);
    figure.ring(this.hips, 0.25, 0.055, BOOT, 0, 0.09, 0).scaling.y = 1.1;
    figure.ball(this.hips, [0.09, 0.075, 0.04], GOLD, 0, 0.09, 0.15);
    // Greyhound silhouette: pinched waist rising to a deep chest.
    const trunk = figure.lathe(
      this.chest,
      [[0, -0.06], [0.08, -0.057], [0.115, -0.035], [0.111, 0.04], [0.135, 0.14], [0.163, 0.21], [0.178, 0.28], [0.174, 0.35], [0.155, 0.4], [0.12, 0.44], [0.06, 0.462], [0, 0.47]],
      COAT,
    );
    trunk.scaling.z = 1.12;
    const bib = figure.ball(this.chest, [0.25, 0.38, 0.2], CREAM, 0, 0.22, 0.095);
    this.bodyParts.push(pelvis, trunk, bib);
  }

  private buildPoncho(): void {
    const { figure } = this;
    // A bell that swells and dips in soft folds towards the hem.
    const bell = figure.sheet(
      surface("poncho", this.scene, 60, 12, (u, v) => {
        const a = u * Math.PI * 2;
        const r = 0.09 + 0.226 * Math.sin(v * 1.32) ** 0.92 / Math.sin(1.32) ** 0.92;
        const fold = 1 + 0.022 * v * v * Math.sin(a * 9);
        return [Math.sin(a) * r * fold, 0.03 - 0.255 * v ** 1.55, Math.cos(a) * r * fold * 0.9];
      }),
    );
    figure.add(bell, this.poncho, TAN);
    const band = (from: number, to: number, paint: Paint): void => {
      const strip = figure.sheet(
        surface("ponchoBand", this.scene, 60, 3, (u, t) => {
          const a = u * Math.PI * 2;
          const v = from + (to - from) * t;
          const r = 0.003 + 0.09 + 0.226 * Math.sin(v * 1.32) ** 0.92 / Math.sin(1.32) ** 0.92;
          const fold = 1 + 0.022 * v * v * Math.sin(a * 9);
          return [Math.sin(a) * r * fold, 0.034 - 0.255 * v ** 1.55, Math.cos(a) * r * fold * 0.9];
        }),
      );
      figure.add(strip, this.poncho, paint);
    };
    band(0.64, 0.78, TEAL);
    band(0.9, 1.01, TAN_DARK);
    const count = 26;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      figure.tube(this.poncho, 0.075, 0.034, 0.012, TAN_DARK, Math.sin(a) * 0.314, -0.256, Math.cos(a) * 0.283, 6);
    }
  }

  private buildNeckerchief(): void {
    const { figure } = this;
    figure.ring(this.neck, 0.2, 0.085, TEAL, 0, 0.03, 0).scaling.y = 1.1;
    const bib = figure.tube(this.neck, 0.19, 0.25, 0.01, TEAL, 0, -0.055, 0.1, 18);
    bib.scaling.z = 0.35;
    bib.rotation.x = -0.45;
    figure.ball(this.scarfTail, [0.085, 0.075, 0.07], TEAL);
    for (const side of [-1, 1]) {
      const end = figure.limb(this.scarfTail, -0.064, 0.036, 0.082, 0.018, TEAL, side * 0.045, -0.09, -0.03);
      end.scaling.z = 0.5;
      end.rotation.set(0.25, 0, side * 0.35);
    }
  }

  private buildHead(): void {
    const { figure } = this;
    const skull = figure.ball(this.head, [0.32, 0.29, 0.33], COAT);
    const muzzle = figure.lathe(
      this.head,
      [[0, -0.05], [0.09, -0.04], [0.112, 0], [0.107, 0.04], [0.098, 0.08], [0.087, 0.125], [0.077, 0.17], [0.069, 0.21], [0.062, 0.25], [0.045, 0.285], [0.024, 0.3], [0, 0.305]],
      COAT,
    );
    muzzle.rotation.x = Math.PI / 2 + 0.1;
    muzzle.position.set(0, -0.012, 0.095);
    muzzle.scaling.z = 0.8;
    const blaze = figure.ball(this.head, [0.07, 0.05, 0.28], CREAM, 0, 0.048, 0.2);
    blaze.rotation.x = 0.2;
    this.headParts.push(skull, muzzle, blaze);
    figure.ball(this.head, [0.085, 0.066, 0.065], NOSE, 0, -0.012, 0.4);
    figure.ball(this.head, [0.026, 0.016, 0.016], GLINT, 0.012, 0.015, 0.422);
    figure.ball(this.jaw, [0.125, 0.055, 0.26], CREAM, 0, 0, 0.11).rotation.x = 0.06;
    figure.ball(this.tongue, [0.058, 0.022, 0.15], TONGUE, 0, 0, 0.05).rotation.x = 0.35;

    for (const side of [-1, 1]) {
      const x = side * 0.098;
      figure.ball(this.head, [0.115, 0.135, 0.09], EYE_WHITE, x, 0.065, 0.118);
      figure.ball(this.head, [0.076, 0.096, 0.05], IRIS, x * 0.96, 0.063, 0.146);
      figure.ball(this.head, [0.052, 0.07, 0.034], PUPIL, x * 0.95, 0.063, 0.159);
      figure.ball(this.head, [0.023, 0.026, 0.014], GLINT, x * 0.95 + 0.013, 0.086, 0.173);
      figure.ball(this.head, [0.011, 0.012, 0.008], GLINT, x * 0.95 - 0.012, 0.045, 0.1735);
      figure.dome(this.eyelids[side < 0 ? 0 : 1], [0.13, 0.152, 0.144], COAT_DARK);

      const ear = this.ears[side < 0 ? 0 : 1];
      ear.rotation.set(-0.26, side * -0.55, side * -0.1); // As at rest, so that it melts into the head where it will be.
      const flap = figure.ball(ear, [0.09, 0.045, 0.23], COAT_DARK, side * 0.02, 0, -0.1);
      flap.rotation.y = side * -0.25;
      const tip = figure.ball(ear, [0.06, 0.036, 0.1], COAT_DARK, side * 0.055, -0.022, -0.2);
      tip.rotation.x = -0.5;
      this.headParts.push(flap, tip);
    }
  }

  private buildHat(): void {
    const { figure } = this;
    // Wide brim: dips front and back, curls up at the sides, notched for the ears.
    const brim = surface("brim", this.scene, 48, 6, (u, v) => {
      const a = u * Math.PI * 2;
      const side = Math.abs(Math.sin(a));
      const notch = Math.exp(-(((Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) - 2.15) / 0.2) ** 2));
      const r = 0.12 + v * (0.2 + 0.025 * Math.cos(a) ** 2 - 0.095 * notch);
      return [Math.sin(a) * r, 0.115 * v * v * side ** 2.5 - 0.035 * v * v * Math.cos(a) ** 2, Math.cos(a) * r * 1.05];
    });
    figure.add(figure.sheet(brim), this.hat, PLUM);
    const crown = figure.lathe(
      this.hat,
      [[0, -0.02], [0.15, -0.018], [0.165, -0.005], [0.163, 0.03], [0.158, 0.06], [0.151, 0.1], [0.142, 0.135], [0.13, 0.162], [0.108, 0.178], [0.08, 0.178], [0.05, 0.171], [0, 0.16]],
      PLUM,
    );
    crown.scaling.z = 1.12;
    figure.lathe(this.hat, [[0.17, 0.002], [0.166, 0.045]], BAND).scaling.z = 1.12;
    const pinches = [-1, 1].map((side) => {
      const pinch = figure.ball(this.hat, [0.1, 0.07, 0.12], PLUM_DARK, side * 0.11, 0.142, 0.06);
      pinch.rotation.z = side * -0.7;
      return pinch;
    });
    this.hatParts.push(crown, ...pinches);
    // A small leaf-green feather tucked in the band.
    figure.ball(this.hat, [0.025, 0.2, 0.06], FEATHER, 0.172, 0.105, -0.05).rotation.set(-0.5, 0, -0.2);
  }

  /** Both halves of a limb share a round end at the joint, so it stays smooth however it bends. */
  private buildArm(side: -1 | 1): Limb {
    const { figure } = this;
    const upper = figure.node(this.chest, side * 0.185, 0.37, 0);
    this.bodyParts.push(figure.limb(upper, -0.22, 0.049, -0.02, 0.058, COAT));
    const lower = figure.node(upper, 0, -0.22, 0);
    figure.limb(lower, -0.17, 0.041, 0, 0.049, COAT);
    figure.tube(lower, 0.075, 0.105, 0.13, CUFF, 0, -0.14, 0, 16);
    const paw = figure.ball(lower, [0.12, 0.13, 0.13], CREAM, 0, -0.225, 0.005);
    const thumb = figure.ball(lower, [0.045, 0.07, 0.05], CREAM, -side * 0.055, -0.205, 0.035);
    this.paws.push([paw, thumb]);
    return { upper, lower };
  }

  private buildLeg(side: -1 | 1): Limb {
    const { figure } = this;
    const upper = figure.node(this.hips, side * 0.095, -0.03, 0);
    this.bodyParts.push(figure.limb(upper, -0.33, 0.058, -0.02, 0.092, COAT));
    const lower = figure.node(upper, 0, -0.33, 0);
    figure.limb(lower, -0.22, 0.045, 0, 0.058, COAT);
    const shaft = figure.tube(lower, 0.2, 0.175, 0.14, BOOT, 0, -0.2, 0, 18);
    figure.ring(lower, 0.165, 0.03, GOLD, 0, -0.105, 0);
    const foot = figure.ball(lower, [0.165, 0.15, 0.3], BOOT, 0, -0.325, 0.055);
    this.boots.push([shaft, foot]);
    figure.add(roundedBox("sole", this.scene, [0.16, 0.05, 0.29], 0.024, Color3.White()), lower, SOLE, 0, -0.375, 0.055);
    return { upper, lower };
  }

  private buildTail(): void {
    let parent = this.figure.node(this.hips, 0, 0.02, -0.12);
    this.tail.push(parent);
    for (let i = 0; i < 5; i++) {
      const bone = this.figure.limb(parent, 0, 0.034 - i * 0.004, 0.125, 0.03 - i * 0.004, i === 4 ? CREAM : COAT);
      bone.rotation.x = -Math.PI / 2;
      if (i === 0) this.bodyParts.push(bone);
      if (i < 4) {
        parent = this.figure.node(parent, 0, 0, -0.125);
        this.tail.push(parent);
      }
    }
  }

  private buildFlag(): void {
    this.flag.rotation.set(-0.12, 0, -0.18);
    this.figure.tube(this.flag, 1.5, 0.045, 0.045, BOOT, 0, 0.6, 0, 10);
    const sheet = this.figure.node(this.flag, 0, 1.13, 0);
    buildFlagCloth(this.scene, (mesh, hex, x, y, z) => this.figure.add(mesh, sheet, cloth(hex), x, y, z), 0.62);
    this.flag.setEnabled(false);
  }

  /** Smooths the places where parts meet, then joins what moves as one. */
  private join(): void {
    const { figure } = this;
    figure.melt(this.headParts, 0.05);
    figure.melt(this.bodyParts, 0.045);
    figure.melt(this.hatParts, 0.03);
    for (const paw of this.paws) figure.melt(paw, 0.025);
    for (const boot of this.boots) figure.melt(boot, 0.05);
    figure.finish();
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
    const { figure, bedroll } = this;
    figure.tube(bedroll, 0.5, 0.17, 0.17, BLANKET, 0, 0, 0, 22).rotation.z = Math.PI / 2;
    for (const x of [-0.14, 0.14]) figure.ring(bedroll, 0.165, 0.03, BOOT, x).rotation.z = Math.PI / 2;
    for (const x of [-0.25, 0.25]) {
      for (const d of [0.12, 0.05]) figure.ring(bedroll, d, 0.018, BLANKET_EDGE, x).rotation.z = Math.PI / 2;
    }
  }
}
