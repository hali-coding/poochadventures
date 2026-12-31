import { Constants } from "@babylonjs/core/Engines/constants";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { LevelDef } from "../levels/types";
import type { Graphics } from "../rules/settings";
import { groundNormal, groundTone, growthOf, heightMap, seededRandom } from "./meadow";

/** Something that pushes the grass aside. */
export interface Walker {
  at: Vector3;
  radius: number;
}

const LOOKS = {
  /** `share` is how much of the grass is drawn, and `reach` how far away it can be seen. */
  high: { share: 1, reach: 62, walkers: 12, flowers: 1 },
  low: { share: 0.2, reach: 32, walkers: 4, flowers: 0.6 },
} as const;
/** Flowers are few, so they can be seen from further away. */
const FLOWER_REACH = 110;
/** Share of the reach where the grass starts to thin out. */
const THINNING = 0.25;
/** Tufts per square metre where the grass is lush. Few but wide ones are quicker to draw. */
const DENSITY = 6.5;
const CHUNK = 10;
/** Blades in a tuft. Half of them have shrunk away at `SPARSE` metres, where nobody can count them. */
const BLADES = 12;
const SPARSE = 15;
const MOST_WALKERS = LOOKS.high.walkers;

/** What every blade needs to know, shared by the grass and the flowers. */
class Breeze {
  time = 0;
  calm = 1;
  look: (typeof LOOKS)[Graphics] = LOOKS.low;
  /** Share of the planted tufts that is drawn. */
  part = 1;
  readonly eye = new Vector3();
  readonly walkers = new Float32Array(MOST_WALKERS * 4);
}

const DEFINITIONS = `
attribute float plantRank;
#ifdef PLANT_GRASS
attribute vec2 plantSide;
#endif
`;

/** Moves whole plants in the world: smaller with distance, swaying at the top, and leaning away from feet. */
const MOVE = `
vec3 plantRoot = finalWorld[3].xyz;
float plantTop = positionUpdated.y * positionUpdated.y;
float plantAway = distance(plantRoot, plantEye.xyz);
// Every plant has its own distance at which it shrinks into the ground, so none of them pops in or out.
float plantEnd = plantInfo.z * mix(1.0, ${THINNING.toFixed(2)}, plantRank / plantInfo.w);
float plantSize = 1.0 - smoothstep(plantEnd * 0.75, plantEnd, plantAway);
// Plants right in front of the camera would hide the hero.
plantSize *= smoothstep(1.5, 4.5, plantAway);
vec3 plantPart = (worldPos.xyz - plantRoot) * plantSize;
#ifdef PLANT_GRASS
// The alpha of the colour marks the blades that are only there close up.
float plantSparse = smoothstep(${(SPARSE * 0.5).toFixed(1)}, ${SPARSE.toFixed(1)}, plantAway);
float plantKeep = 1.0 - plantSparse * (1.0 - colorUpdated.a);
plantPart *= plantKeep;
// Fewer but wider blades far away cover the ground just as well. The tuft itself never spreads, so it stays off ledges.
#ifdef PLANT_RICH
float plantWiden = 0.0;
#else
float plantWiden = 0.4;
#endif
plantWiden += 0.6 * plantSparse + min(plantAway, 60.0) * 0.04;
plantPart += mat3(finalWorld) * vec3(plantSide.x, 0.0, plantSide.y) * plantWiden * plantKeep * plantSize;
#endif
float plantGust = sin(dot(plantRoot.xz, vec2(0.23, 0.17)) - plantInfo.x * 1.5);
#ifdef PLANT_RICH
plantGust += 0.5 * sin(dot(plantRoot.xz, vec2(-0.41, 0.62)) - plantInfo.x * 2.3);
vec2 plantFlutter = 0.022 * vec2(sin(plantInfo.x * 4.1 + plantRoot.x * 5.0), cos(plantInfo.x * 3.7 + plantRoot.z * 5.0));
#else
vec2 plantFlutter = vec2(0.0);
#endif
vec2 plantLean = (vec2(0.8, 0.6) * (0.03 + 0.05 * plantGust) + plantFlutter) * plantInfo.y;
float plantPress = 0.0;
// Roots never move, and far away nobody sees the grass bend.
if (plantTop > 0.0 && plantAway < 28.0) for (int i = 0; i < PLANT_WALKERS; i++) {
  vec4 w = plantWalkers[i];
  vec2 off = plantRoot.xz - w.xz;
  float d = length(off);
  float push = (1.0 - smoothstep(w.w * 0.35, w.w, d)) * step(abs(plantRoot.y - w.y), 0.9);
  plantLean += off / max(d, 0.05) * push * 0.2;
  plantPress = max(plantPress, push);
}
plantPart.xz += plantLean * plantTop * plantSize;
plantPart.y *= 1.0 - 0.6 * plantPress;
worldPos.xyz = plantRoot + plantPart;
`;

/** Tips take the colour of the ground as they shrink, so the meadow has no visible edge. */
const TINT = `
#ifdef PLANT_GRASS
vColor.rgb = mix(instanceColor.rgb, vColor.rgb * (1.0 + 0.05 * plantGust * plantTop * plantInfo.y), plantSize * (1.0 - 0.6 * smoothstep(10.0, 60.0, plantAway)));
#endif
`;

class PlantPlugin extends MaterialPluginBase {
  constructor(
    material: StandardMaterial,
    private readonly breeze: Breeze,
    private readonly grass: boolean,
  ) {
    super(material, "Plant", 210, { PLANT_GRASS: false, PLANT_RICH: false, PLANT_WALKERS: 0 });
    this._enable(true);
  }

  override getClassName(): string {
    return "PlantPlugin";
  }

  refresh(): void {
    this.markAllDefinesAsDirty();
  }

  override prepareDefines(defines: MaterialDefines): void {
    defines["PLANT_GRASS"] = this.grass;
    defines["PLANT_RICH"] = this.breeze.look === LOOKS.high;
    defines["PLANT_WALKERS"] = this.breeze.look.walkers;
  }

  override getAttributes(attributes: string[]): void {
    attributes.push("plantRank");
    if (this.grass) attributes.push("plantSide");
  }

  override getUniforms() {
    return {
      ubo: [
        { name: "plantInfo", size: 4, type: "vec4" },
        { name: "plantEye", size: 4, type: "vec4" },
        { name: "plantWalkers", size: 4, type: "vec4", arraySize: MOST_WALKERS },
      ],
    };
  }

  override bindForSubMesh(uniforms: UniformBuffer): void {
    const { time, calm, look, part, eye, walkers } = this.breeze;
    if (this.grass) uniforms.updateFloat4("plantInfo", time, calm, look.reach, part);
    else uniforms.updateFloat4("plantInfo", time, calm, FLOWER_REACH, 1);
    uniforms.updateFloat4("plantEye", eye.x, eye.y, eye.z, 0);
    uniforms.updateFloatArray("plantWalkers", walkers);
  }

  override getCustomCode(shaderType: string): Record<string, string> | null {
    if (shaderType !== "vertex") return null;
    return {
      CUSTOM_VERTEX_DEFINITIONS: DEFINITIONS,
      CUSTOM_VERTEX_UPDATE_WORLDPOS: MOVE,
      CUSTOM_VERTEX_MAIN_END: TINT,
    };
  }
}

/** Collects triangles for a small plant. Heights run from 0 to 1, and it is lit like the ground it stands on. */
class PlantShape {
  /** For each point of a blade, how far it is from the middle of that blade. */
  readonly sides: number[] = [];
  private readonly data = { positions: [] as number[], normals: [] as number[], colors: [] as number[], indices: [] as number[] };

  point(x: number, y: number, z: number, c: Color3, mark = 1): number {
    const { positions, normals, colors } = this.data;
    positions.push(x, y, z);
    normals.push(0, 1, 0);
    colors.push(c.r, c.g, c.b, mark);
    return positions.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.data.indices.push(a, b, c);
  }

  build(name: string, scene: Scene): Mesh {
    const mesh = new Mesh(name, scene);
    Object.assign(new VertexData(), this.data).applyToMesh(mesh);
    if (this.sides.length) mesh.setVerticesData("plantSide", this.sides, false, 2);
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    return mesh;
  }
}

/** Blades that fan out, the ones that stay far away first. Their colour is multiplied by that of the ground. */
function tuftShape(random: () => number): PlantShape {
  const shape = new PlantShape();
  const simple: [number, number, number][] = [];
  const full: [number, number, number][] = [];
  const grey = (v: number): Color3 => new Color3(v, v, v * 0.94);
  for (let i = 0; i < BLADES; i++) {
    const stays = i < BLADES / 2;
    const angle = ((i * 2 + (stays ? 0 : 1) + random()) / BLADES) * Math.PI * 2;
    const [ox, oz] = [Math.sin(angle), Math.cos(angle)];
    const out = 0.36 * Math.sqrt(0.03 + 0.97 * random());
    const lean = 0.03 + random() * 0.07;
    const tall = 0.65 + random() * 0.35;
    const half = 0.024 + random() * 0.01;
    // Blades face any way, not only outwards.
    const turn = angle + random() * 2;
    const [sx, sz] = [Math.cos(turn) * half, -Math.sin(turn) * half];
    const at = (y: number, side: number, light: number): number => {
      const reach = out + lean * y * y;
      shape.sides.push(sx * side, sz * side);
      return shape.point(ox * reach + sx * side, y * tall, oz * reach + sz * side, grey(light), stays ? 1 : 0);
    };
    const [a, b, c, d, tip] = [at(0, -1, 0.93), at(0, 1, 0.93), at(0.55, -0.8, 1.05), at(0.55, 0.8, 1.05), at(1, 0, 1.2)];
    simple.push([a, b, tip]);
    full.push([a, b, c], [b, d, c], [c, d, tip]);
  }
  // First every blade as one triangle, then every blade in full. A tuft draws one run of these.
  for (const t of [...simple, ...full]) shape.triangle(...t);
  return shape;
}

interface FlowerKind {
  petals: number;
  /** Length of a petal, how wide it is, and how far its tip rises. */
  size: readonly [length: number, half: number, rise: number];
  petal: string;
  heart: string;
  height: number;
}

const FLOWERS: readonly FlowerKind[] = [
  { petals: 8, size: [0.12, 0.034, 0.03], petal: "#fffaf0", heart: "#f6c445", height: 0.32 },
  { petals: 5, size: [0.095, 0.05, 0.12], petal: "#f9d55c", heart: "#eda93a", height: 0.26 },
  { petals: 4, size: [0.12, 0.085, 0.14], petal: "#f38d7d", heart: "#7c4a5e", height: 0.36 },
  { petals: 6, size: [0.07, 0.045, 0.3], petal: "#b79be0", heart: "#8d6fc0", height: 0.38 },
  { petals: 5, size: [0.085, 0.05, 0.05], petal: "#f9b4c6", heart: "#fff3c4", height: 0.24 },
];

function flowerShape(kind: FlowerKind): PlantShape {
  const shape = new PlantShape();
  const green = Color3.FromHexString("#69ab52");
  const petal = Color3.FromHexString(kind.petal);
  const base = petal.scale(0.86);
  const heart = Color3.FromHexString(kind.heart);
  const top = 0.82;
  for (const [x, z] of [[0.012, 0], [0, 0.012]] as const) {
    const [a, b, c, d] = [shape.point(-x, 0, -z, green), shape.point(x, 0, z, green), shape.point(-x, top, -z, green), shape.point(x, top, z, green)];
    shape.triangle(a, b, c);
    shape.triangle(b, d, c);
  }
  // Two leaves near the ground.
  for (const side of [-1, 1]) {
    shape.triangle(shape.point(0, 0.05, 0.02, green), shape.point(0, 0.05, -0.02, green), shape.point(side * 0.1, 0.4, 0.03, green.scale(1.12)));
  }
  const [length, half, rise] = kind.size;
  for (let i = 0; i < kind.petals; i++) {
    const angle = (i / kind.petals) * Math.PI * 2;
    const [ox, oz] = [Math.sin(angle), Math.cos(angle)];
    const at = (out: number, side: number, y: number, c: Color3): number =>
      shape.point(ox * out + oz * side, top + y, oz * out - ox * side, c);
    const [root, left, right, tip] = [at(0.01, 0, 0, base), at(length * 0.6, -half, rise * 0.6, petal), at(length * 0.6, half, rise * 0.6, petal), at(length, 0, rise, petal)];
    shape.triangle(root, left, right);
    shape.triangle(left, tip, right);
  }
  const crown = shape.point(0, top + 0.1, 0, heart.scale(1.08));
  const ring = [0, 1, 2, 3, 4, 5].map((i) => shape.point(Math.sin(i * 1.047) * 0.034, top + 0.03, Math.cos(i * 1.047) * 0.034, heart));
  ring.forEach((p, i) => shape.triangle(crown, p, ring[(i + 1) % 6]!));
  return shape;
}

/** Many copies of one plant, kept as plain numbers for the graphics card. */
class Bed {
  private readonly matrices: number[] = [];
  private readonly colors: number[] = [];
  private readonly ranks: number[] = [];

  get count(): number {
    return this.ranks.length;
  }

  add(at: Vector3, up: Vector3, yaw: number, width: number, height: number, color: readonly [number, number, number]): void {
    const turn = Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, up, new Quaternion()).multiply(Quaternion.RotationAxis(Vector3.UpReadOnly, yaw));
    this.matrices.push(...Matrix.Compose(new Vector3(width, height, width), turn, at).asArray());
    this.colors.push(...color, 1);
    this.ranks.push(0);
  }

  /** Plants were added in any order, so the first part of them is always spread evenly. */
  fill(mesh: Mesh): void {
    const n = this.count;
    mesh.thinInstanceSetBuffer("matrix", new Float32Array(this.matrices), 16, true);
    mesh.thinInstanceSetBuffer("color", new Float32Array(this.colors), 4, true);
    mesh.thinInstanceSetBuffer("plantRank", new Float32Array(this.ranks.map((_, i) => i / n)), 1, true);
    mesh.thinInstanceRefreshBoundingInfo(true);
    mesh.freezeWorldMatrix();
  }
}

/** A soft speckle that repeats without a seam, so plain ground looks less flat. */
export function groundSpeckle(scene: Scene): RawTexture {
  const size = 256;
  const random = seededRandom(23);
  const value = new Float32Array(size * size);
  for (const [cells, weight] of [[8, 0.35], [21, 0.3], [64, 0.35]] as const) {
    const grid = Array.from({ length: cells * cells }, random);
    const ease = (t: number): number => t * t * (3 - 2 * t);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const [u, v] = [(i / size) * cells, (j / size) * cells];
        const [a, b] = [Math.floor(u), Math.floor(v)];
        const [s, t] = [ease(u - a), ease(v - b)];
        const at = (x: number, y: number): number => grid[(y % cells) * cells + (x % cells)]!;
        const near = at(a, b) + (at(a + 1, b) - at(a, b)) * s;
        const far = at(a, b + 1) + (at(a + 1, b + 1) - at(a, b + 1)) * s;
        value[j * size + i]! += (near + (far - near) * t) * weight;
      }
    }
  }
  const pixels = new Uint8Array(size * size * 4);
  value.forEach((v, i) => pixels.fill(Math.round(255 * (0.86 + 0.14 * v)), i * 4, i * 4 + 4));
  const speckle = RawTexture.CreateRGBATexture(pixels, size, size, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  speckle.hasAlpha = false;
  speckle.anisotropicFilteringLevel = 8;
  speckle.wrapU = speckle.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE;
  return speckle;
}

/** Grass, flowers and treetops of an outdoor level. They are only for the eye: nothing bumps into them. */
export class Meadow {
  private readonly breeze = new Breeze();
  private readonly plugins: PlantPlugin[] = [];
  private readonly heightAt: (x: number, z: number) => number;
  private readonly growth: (x: number, z: number) => number;
  private readonly grass: StandardMaterial;
  /** Share of all tufts that has been planted. */
  private sown = 0;
  private readonly flowers: { mesh: Mesh; count: number }[] = [];
  private chunks: { mesh: Mesh; x: number; z: number; count: number }[] = [];

  constructor(private readonly scene: Scene, private readonly def: LevelDef, private readonly crowns: readonly TransformNode[]) {
    this.heightAt = heightMap(def);
    this.growth = growthOf(def, this.heightAt);
    this.grass = this.material("grass", true);
    this.plantFlowers(this.growth);
  }

  /** Can be changed at any time. */
  setLook(graphics: Graphics, reduceMotion: boolean): void {
    this.breeze.calm = reduceMotion ? 0.3 : 1;
    const look = LOOKS[graphics];
    // Low plants only the few tufts it shows, which loads faster. They are the first ones that High plants too.
    if (look.share > this.sown) this.sowGrass(look.share);
    this.breeze.part = look.share / this.sown;
    if (this.breeze.look === look) return;
    this.breeze.look = look;
    for (const { mesh, count } of this.flowers) mesh.thinInstanceCount = Math.ceil(count * look.flowers);
    for (const plugin of this.plugins) plugin.refresh();
  }

  /** Tufts drawn at the moment, for tests. */
  get tufts(): number {
    return this.chunks.reduce((sum, c) => sum + (c.mesh.isEnabled() ? c.mesh.thinInstanceCount : 0), 0);
  }

  /** `walkers` starts with the most important ones, because only a few of them fit. */
  draw(dt: number, eye: Vector3, walkers: readonly Walker[]): void {
    const { breeze } = this;
    breeze.time += dt * (0.4 + 0.6 * breeze.calm);
    breeze.eye.copyFrom(eye);
    breeze.walkers.fill(0);
    walkers.slice(0, MOST_WALKERS).forEach(({ at, radius }, i) => breeze.walkers.set([at.x, at.y, at.z, radius], i * 4));

    const { part: shown, look: { reach } } = breeze;
    for (const chunk of this.chunks) {
      const dx = Math.max(0, Math.abs(eye.x - chunk.x) - CHUNK / 2);
      const dz = Math.max(0, Math.abs(eye.z - chunk.z) - CHUNK / 2);
      // Leave out the tufts that the distance has shrunk to nothing.
      const near = Math.hypot(dx, dz);
      const part = Math.min(1, (1 - near / reach) / (1 - THINNING));
      const count = Math.ceil(chunk.count * shown * Math.max(0, part));
      chunk.mesh.setEnabled(count > 0);
      if (!count) continue;
      chunk.mesh.thinInstanceCount = count;
      const run = chunk.mesh.subMeshes[0]!;
      const full = breeze.look === LOOKS.high && near <= SPARSE;
      run.indexStart = full ? BLADES * 3 : 0;
      run.indexCount = full ? BLADES * 9 : near > SPARSE ? (BLADES * 3) / 2 : BLADES * 3;
    }

    this.crowns.forEach((crown, i) => {
      crown.rotation.x = 0.014 * breeze.calm * Math.sin(breeze.time * 0.9 + i * 1.9);
      crown.rotation.z = 0.018 * breeze.calm * Math.sin(breeze.time * 1.15 + i * 2.7);
    });
  }

  private material(name: string, grass: boolean): StandardMaterial {
    const material = new StandardMaterial(name, this.scene);
    material.specularColor = Color3.Black();
    material.backFaceCulling = false;
    this.plugins.push(new PlantPlugin(material, this.breeze, grass));
    return material;
  }

  private sowGrass(share: number): void {
    const { scene, def, growth } = this;
    for (const { mesh } of this.chunks) mesh.dispose();
    this.chunks = [];
    this.sown = share;
    const shape = tuftShape(seededRandom(11));
    const half = Math.ceil(def.size / 2 / CHUNK) * CHUNK;
    for (let cx = -half + CHUNK / 2; cx < half; cx += CHUNK) {
      for (let cz = -half + CHUNK / 2; cz < half; cz += CHUNK) {
        if (Math.hypot(cx, cz) > def.size / 2 + CHUNK) continue;
        const random = seededRandom(Math.round(cx * 7919 + cz * 104729) + 5);
        const bed = new Bed();
        for (let i = 0; i < DENSITY * CHUNK * CHUNK * share; i++) {
          const x = cx + (random() - 0.5) * CHUNK;
          const z = cz + (random() - 0.5) * CHUNK;
          const [luck, yaw, size, shade] = [random(), random() * Math.PI * 2, random(), random()];
          const lush = growth(x, z);
          if (lush <= luck * 0.9 + 0.05) continue;
          const y = this.heightAt(x, z);
          const patch = 0.5 + 0.5 * Math.sin(x * 0.37 + Math.sin(z * 0.29) * 2) * Math.cos(z * 0.33);
          const height = (0.14 + 0.07 * patch + 0.07 * size) * (0.5 + 0.5 * lush);
          const [r, g, b] = groundTone(def, x, z, y, 0.2);
          const light = 0.92 + shade * 0.1;
          bed.add(new Vector3(x, y - 0.01, z), new Vector3(...groundNormal(this.heightAt, x, z)), yaw, 0.85 + size * 0.4, height, [r * light, g * light, b * light]);
        }
        if (!bed.count) continue;
        const mesh = shape.build("grass", scene);
        mesh.material = this.grass;
        bed.fill(mesh);
        this.chunks.push({ mesh, x: cx, z: cz, count: bed.count });
      }
    }
  }

  /** Flowers grow in small groups of one kind. */
  private plantFlowers(growth: (x: number, z: number) => number): void {
    const { scene, def } = this;
    const random = seededRandom(31);
    const material = this.material("flowers", false);
    const beds = FLOWERS.map(() => new Bed());
    const groups = Math.round(def.size * def.size * 0.009);
    for (let i = 0; i < groups; i++) {
      const angle = random() * Math.PI * 2;
      const far = Math.sqrt(random()) * def.size * 0.43;
      const kind = Math.floor(random() * FLOWERS.length);
      const many = 2 + Math.floor(random() * 7);
      for (let j = 0; j < many; j++) {
        const x = Math.sin(angle) * far + (random() - 0.5) * 3;
        const z = Math.cos(angle) * far + (random() - 0.5) * 3;
        const [yaw, size] = [random() * Math.PI * 2, 0.8 + random() * 0.45];
        if (growth(x, z) < 0.6) continue;
        const at = new Vector3(x, this.heightAt(x, z), z);
        beds[kind]!.add(at, new Vector3(...groundNormal(this.heightAt, x, z)), yaw, size, size * FLOWERS[kind]!.height, [1, 1, 1]);
      }
    }
    beds.forEach((bed, i) => {
      if (!bed.count) return;
      const mesh = flowerShape(FLOWERS[i]!).build("flowers", scene);
      mesh.material = material;
      bed.fill(mesh);
      mesh.thinInstanceCount = Math.ceil(bed.count * LOOKS.low.flowers);
      this.flowers.push({ mesh, count: bed.count });
    });
  }
}
