import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { clamp } from "../rules/math";
import { characterMaterial, FEELS, type Paint, plain } from "./look";
import {
  ballOutline, type Distance, drumOutline, ellipsoid, limbOutline, melt, type Outline, type Shape, type Triple, turn, turned, withInside,
} from "./solid";

const GOLD_STAR = plain("#f7d154");

interface Part {
  mesh: Mesh;
  paint: Paint;
  /** For melting: the distance to its surface, given its full size. */
  solid?: (size: Triple) => Distance;
  /** Colours after melting. */
  colors?: number[];
  moving: boolean;
}

interface Skin {
  positions: number[];
  normals: number[];
  colors: number[];
}

/** Melting takes a moment, and everyone of a kind melts the same way, so each kind only does it once. */
const melted = new Map<string, Skin[]>();

/** Where something sits compared to the figure's own root. */
function placeOf(node: TransformNode, root: TransformNode | null): Matrix {
  let at = Matrix.Identity();
  for (let n: TransformNode | null = node; n && n !== root; n = n.parent as TransformNode | null) {
    const turnOf = n.rotationQuaternion ?? Quaternion.RotationYawPitchRoll(n.rotation.y, n.rotation.x, n.rotation.z);
    at = at.multiply(Matrix.Compose(n.scaling, turnOf, n.position));
  }
  return at;
}

const sizeOf = (m: Matrix): Triple => {
  const a = m.m;
  return [Math.hypot(a[0]!, a[1]!, a[2]!), Math.hypot(a[4]!, a[5]!, a[6]!), Math.hypot(a[8]!, a[9]!, a[10]!)];
};

/**
 * Builds a character out of soft shapes on a small skeleton of nodes.
 * Call `finish` when everything is in place: it joins whatever moves as one, so that a character is quick to draw.
 */
export class Figure {
  private parts: Part[] = [];
  private melts = 0;

  /** Figures of the same `kind` must be built in exactly the same way. */
  constructor(private readonly scene: Scene, private readonly kind: string, private readonly addCaster: (mesh: AbstractMesh) => void) {}

  node(parent: TransformNode | null, x = 0, y = 0, z = 0): TransformNode {
    const n = new TransformNode("joint", this.scene);
    n.parent = parent;
    n.position.set(x, y, z);
    return n;
  }

  add(mesh: Mesh, parent: TransformNode, paint: Paint, x = 0, y = 0, z = 0): Mesh {
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    this.parts.push({ mesh, paint, moving: false });
    return mesh;
  }

  private shape({ positions, normals, indices }: Shape): Mesh {
    const mesh = new Mesh("part", this.scene);
    Object.assign(new VertexData(), { positions, normals, indices }).applyToMesh(mesh);
    return mesh;
  }

  /** A round shape from its outline, as [radius, height] pairs. */
  lathe(parent: TransformNode, outline: Outline, paint: Paint, x = 0, y = 0, z = 0, columns = 26): Mesh {
    const mesh = this.add(this.shape(turn(outline, columns)), parent, paint, x, y, z);
    const distance = turned(outline);
    this.parts.at(-1)!.solid = ([sx, sy, sz]) => {
      const least = Math.min(sx, sy, sz);
      return (px, py, pz) => distance(px / sx, py / sy, pz / sz) * least;
    };
    return mesh;
  }

  ball(parent: TransformNode, size: Triple, paint: Paint, x = 0, y = 0, z = 0): Mesh {
    const rows = Math.round(clamp(10 + Math.max(...size) * 11, 10, 30));
    const mesh = this.add(this.shape(turn(ballOutline(rows), rows * 2)), parent, paint, x, y, z);
    mesh.scaling.set(...size);
    this.parts.at(-1)!.solid = ellipsoid;
    return mesh;
  }

  /** The top half of a ball, for eyelids. */
  dome(parent: TransformNode, size: Triple, paint: Paint, x = 0, y = 0, z = 0): Mesh {
    const mesh = this.add(this.shape(turn(ballOutline(20).slice(10), 20)), parent, paint, x, y, z);
    mesh.scaling.set(...size);
    return mesh;
  }

  /** A limb with round ends centred on the two heights. */
  limb(parent: TransformNode, low: number, lowRadius: number, high: number, highRadius: number, paint: Paint, x = 0, y = 0, z = 0): Mesh {
    return this.lathe(parent, limbOutline(low, lowRadius, high, highRadius), paint, x, y, z, 16);
  }

  rod(parent: TransformNode, radius: number, height: number, paint: Paint, x = 0, y = 0, z = 0): Mesh {
    const reach = height / 2 - radius;
    return this.lathe(parent, limbOutline(-reach, radius, reach, radius, 4), paint, x, y, z, 12);
  }

  ring(parent: TransformNode, diameter: number, thickness: number, paint: Paint, x = 0, y = 0, z = 0): Mesh {
    return this.add(CreateTorus("ring", { diameter, thickness, tessellation: 26 }, this.scene), parent, paint, x, y, z);
  }

  tube(parent: TransformNode, height: number, top: number, bottom: number, paint: Paint, x = 0, y = 0, z = 0, columns = 26): Mesh {
    return this.lathe(parent, drumOutline(height, top / 2, bottom / 2), paint, x, y, z, columns);
  }

  /** The little stars that circle a dizzy head. */
  stars(parent: TransformNode, y: number, radius: number, size = 0.13): TransformNode {
    const stars = this.node(parent, 0, y, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      this.ball(stars, [size, size, size], GOLD_STAR, Math.sin(a) * radius, 0, Math.cos(a) * radius);
    }
    return stars;
  }

  /** Marks a part that is moved, resized or hidden on its own. */
  moving(mesh: Mesh): Mesh {
    this.partOf(mesh).moving = true;
    return mesh;
  }

  /** Gives a thin sheet a back. */
  sheet(mesh: Mesh): Mesh {
    const { positions, normals, indices } = VertexData.ExtractFromMesh(mesh);
    const both = withInside({ positions: [...positions!], normals: [...normals!], indices: [...indices!] });
    Object.assign(new VertexData(), both).applyToMesh(mesh);
    return mesh;
  }

  /**
   * Melts parts that touch into one smooth skin, with colours that run into each other.
   * They keep following their own joints, so do this in a relaxed pose.
   */
  melt(meshes: readonly Mesh[], soft: number, blend = soft * 0.35): void {
    const parts = meshes.map((m) => this.partOf(m));
    const key = `${this.kind} ${this.melts++}`;
    const skins = melted.get(key) ?? this.meltedSkins(parts, soft, blend);
    melted.set(key, skins);
    parts.forEach((part, i) => {
      const { positions, normals, colors } = skins[i]!;
      part.colors = colors;
      Object.assign(new VertexData(), { positions, normals, indices: part.mesh.getIndices() }).applyToMesh(part.mesh);
    });
  }

  private meltedSkins(parts: readonly Part[], soft: number, blend: number): Skin[] {
    const meshes = parts.map((p) => p.mesh);
    const places = meshes.map((m) => placeOf(m, null));
    const solids = parts.map((part, i): Distance => {
      const place = places[i]!;
      const size = sizeOf(place);
      const distance = part.solid!(size);
      const back = place.clone().invert().m;
      return (x, y, z) =>
        distance(
          (x * back[0]! + y * back[4]! + z * back[8]! + back[12]!) * size[0],
          (x * back[1]! + y * back[5]! + z * back[9]! + back[13]!) * size[1],
          (x * back[2]! + y * back[6]! + z * back[10]! + back[14]!) * size[2],
        );
    });
    const paints = parts.map((p) => Color3.FromHexString(p.paint.hex));
    return parts.map((part, own) => {
      const place = places[own]!;
      const back = place.clone().invert();
      const upright = Matrix.Transpose(place);
      const data = VertexData.ExtractFromMesh(part.mesh);
      const [positions, normals] = [[...data.positions!], [...data.normals!]];
      const colors: number[] = [];
      const v = new Vector3();
      for (let i = 0; i < positions.length; i += 3) {
        Vector3.TransformCoordinatesFromFloatsToRef(positions[i]!, positions[i + 1]!, positions[i + 2]!, place, v);
        const found = melt([v.x, v.y, v.z], own, solids, soft, blend);
        const c = [0, 0, 0];
        if (!found) {
          paints[own]!.toArray(c);
        } else {
          Vector3.TransformCoordinatesFromFloatsToRef(...found.at, back, v);
          v.toArray(positions, i);
          Vector3.TransformNormalFromFloatsToRef(...found.normal, upright, v);
          v.normalize().toArray(normals, i);
          found.share.forEach((s, k) => {
            const from = paints[k]!;
            c[0]! += from.r * s;
            c[1]! += from.g * s;
            c[2]! += from.b * s;
          });
        }
        colors.push(c[0]!, c[1]!, c[2]!, FEELS[part.paint.feel]);
      }
      return { positions, normals, colors };
    });
  }

  private partOf(mesh: Mesh): Part {
    return this.parts.find((p) => p.mesh === mesh)!;
  }

  finish(): void {
    const material = characterMaterial(this.scene);
    const groups = new Map<object, Part[]>();
    for (const part of this.parts) {
      const key = part.moving ? part : part.mesh.parent!;
      groups.set(key, [...(groups.get(key) ?? []), part]);
    }
    for (const parts of groups.values()) {
      const first = parts[0]!;
      const mesh = first.moving ? first.mesh : new Mesh("figure", this.scene);
      const all = { positions: [] as number[], normals: [] as number[], indices: [] as number[], colors: [] as number[] };
      const v = new Vector3();
      for (const part of parts) {
        const { positions, normals, indices } = VertexData.ExtractFromMesh(part.mesh);
        const start = all.positions.length / 3;
        const place = part.moving ? Matrix.Identity() : placeOf(part.mesh, part.mesh.parent as TransformNode);
        const upright = Matrix.Transpose(place.clone().invert());
        const flat = Color3.FromHexString(part.paint.hex);
        for (let i = 0; i < positions!.length; i += 3) {
          Vector3.TransformCoordinatesFromFloatsToRef(positions![i]!, positions![i + 1]!, positions![i + 2]!, place, v);
          all.positions.push(v.x, v.y, v.z);
          Vector3.TransformNormalFromFloatsToRef(normals![i]!, normals![i + 1]!, normals![i + 2]!, upright, v);
          v.normalize();
          all.normals.push(v.x, v.y, v.z);
          if (!part.colors) all.colors.push(flat.r, flat.g, flat.b, FEELS[part.paint.feel]);
        }
        if (part.colors) for (const c of part.colors) all.colors.push(c);
        for (const i of indices!) all.indices.push(i + start);
      }
      if (!first.moving) {
        mesh.parent = first.mesh.parent;
        for (const part of parts) part.mesh.dispose();
      }
      Object.assign(new VertexData(), all).applyToMesh(mesh);
      mesh.material = material;
      this.addCaster(mesh);
    }
    this.parts = [];
  }
}
