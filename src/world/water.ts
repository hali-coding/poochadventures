import { Constants } from "@babylonjs/core/Engines/constants";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { MirrorTexture } from "@babylonjs/core/Materials/Textures/mirrorTexture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import type { Scene } from "@babylonjs/core/scene";
import type { LevelDef } from "../levels/types";
import type { Graphics } from "../rules/settings";
import { shoreDistances } from "./shore";
import { groundHeight } from "./terrain";

/** Height of the water. Only for looks: falling in is decided by the height of the hero alone. */
export const SEA_LEVEL = -2.6;
/** Shore distances are kept up to this many metres. */
const SHORE_REACH = 12;
/** Points along each side of the shore map. */
const SHORE_POINTS = 384;
/** Small things further away than this are left out of the reflection. */
const MIRROR_REACH = 45;

const vec3 = (hex: string): string => {
  const c = Color3.FromHexString(hex);
  return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`;
};

const DEFINITIONS = `
uniform sampler2D shoreMap;
#ifdef WATER_MIRROR
uniform sampler2D waterMirror;
#endif
float waterFoam;
vec2 waterTilt;
float waterHash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float waterNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), f.x), mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Slope of a few crossing waves. The smaller ones stop sooner, before they are too fine to draw smoothly.
vec2 waterSlope(vec2 p, float t, float away) {
  float small = exp(-away * 0.05);
  vec2 s = vec2(0.0);
  s += vec2(0.80, 0.60) * cos(dot(p, vec2(0.80, 0.60)) * 0.9 + t * 1.1);
  s += vec2(-0.45, 0.89) * cos(dot(p, vec2(-0.45, 0.89)) * 1.5 + t * 1.5 + 1.7);
  s += vec2(0.98, -0.20) * 0.7 * small * cos(dot(p, vec2(0.98, -0.20)) * 2.7 - t * 1.9 + s.y);
  s += vec2(0.30, 0.95) * 0.5 * small * small * cos(dot(p, vec2(0.30, 0.95)) * 4.3 + t * 2.4 + s.x * 1.5);
  return s;
}
`;

/** Colour, foam and waves. Runs before the lights, so the water gets the same light, fog and colours as everything else. */
const SURFACE = `
{
  vec2 p = vPositionW.xz;
  float t = waterInfo.x;
  float calm = waterInfo.y;
  float away = length(vEyePosition.xyz - vPositionW);
  float shore = texture2D(shoreMap, p / waterInfo.z + 0.5).r * ${SHORE_REACH.toFixed(1)};
  vec3 c = mix(${vec3("#a5e6d6")}, ${vec3("#5cc3cf")}, smoothstep(0.2, 3.5, shore));
  c = mix(c, ${vec3("#2f8fb8")}, smoothstep(2.5, 11.5, shore));
  waterTilt = waterSlope(p, t, away) * calm * exp(-away * 0.028);
  // Soft light and dark patches that drift along, fading out before they become too fine to draw.
  c *= 1.0 + 0.035 * (waterTilt.x + waterTilt.y);
  float close = 1.0 - smoothstep(45.0, 110.0, away);
  float rough = waterNoise(p * 1.3 + vec2(t * 0.25, -t * 0.18));
  float wobble = (rough - 0.5) * 1.1 + 0.18 * calm * sin(t * 0.9 + p.x * 0.35 + p.y * 0.25);
  // One steady edge, and a thinner line that washes in and fades.
  float edge = 1.0 - smoothstep(0.28, 0.46, shore + wobble * 0.45);
  float wash = fract(t * 0.13 + 0.12 * sin(p.x * 0.21 + p.y * 0.17));
  float line = abs(shore + wobble * 0.8 - mix(2.3, 0.4, wash));
  float ripple = (1.0 - smoothstep(0.07, 0.2, line)) * smoothstep(0.0, 0.25, wash) * (1.0 - smoothstep(0.75, 1.0, wash)) * smoothstep(0.3, 0.55, rough);
  waterFoam = max(edge, ripple * 0.75 * close);
  baseColor.rgb = mix(c, ${vec3("#ffffff")}, waterFoam * 0.92);
  normalW = normalize(vec3(-waterTilt.x * 0.06, 1.0, -waterTilt.y * 0.06));
}
`;

/** Reflections and glints, or only a hint of the sky without a mirror. Runs last, because the mirror picture already has its final colours. */
const SHINE = `
#ifdef WATER_MIRROR
{
  float t = waterInfo.x;
  float away = length(vEyePosition.xyz - vPositionW);
  vec2 uv = gl_FragCoord.xy * waterScreen.xy;
  uv += waterTilt * vec2(0.007, 0.016) * clamp(12.0 / away, 0.25, 1.0);
  vec3 mirrored = texture2D(waterMirror, clamp(uv, 0.002, 0.998)).rgb;
  float facing = clamp(viewDirectionW.y, 0.0, 1.0);
  float shine = 0.10 + 0.50 * pow(1.0 - facing, 3.0);
  color.rgb = mix(color.rgb, mirrored, shine * (1.0 - waterFoam));
  // Sunlight on the tops of the waves.
  vec3 n = normalize(vec3(-waterTilt.x * 0.16, 1.0, -waterTilt.y * 0.16));
  float sun = pow(max(dot(n, normalize(viewDirectionW + vec3(0.42, 0.84, -0.35))), 0.0), 220.0);
  vec2 q = vPositionW.xz * 2.2;
  float twinkle = smoothstep(0.93, 1.0, waterNoise(q + t * 0.5) * waterNoise(q * 1.7 - t * 0.4) * 1.6) * smoothstep(0.6, 1.6, waterTilt.x + waterTilt.y);
  color.rgb += vec3(1.0, 0.95, 0.8) * (sun * 0.45 + twinkle * 0.5) * exp(-away * 0.03) * (1.0 - waterFoam);
}
#else
color.rgb = mix(color.rgb, ${vec3("#dfe3da")}, 0.55 * pow(1.0 - clamp(viewDirectionW.y, 0.0, 1.0), 9.0) * (1.0 - waterFoam));
#endif
`;

/** Paints the sea on top of Babylon's own material. */
class WaterPlugin extends MaterialPluginBase {
  time = 0;
  calm = 1;
  reflecting = false;
  /** Stays for a moment after `reflecting` ends, because the old shader still draws until the new one is ready. */
  mirror: MirrorTexture | null = null;

  constructor(material: StandardMaterial, private readonly shore: RawTexture, private readonly size: number) {
    super(material, "Water", 200, { WATER_MIRROR: false });
    this._enable(true);
  }

  override getClassName(): string {
    return "WaterPlugin";
  }

  refresh(): void {
    this.markAllDefinesAsDirty();
  }

  override prepareDefines(defines: MaterialDefines): void {
    defines["WATER_MIRROR"] = this.reflecting;
  }

  override isReadyForSubMesh(): boolean {
    return this.shore.isReady();
  }

  override getSamplers(samplers: string[]): void {
    samplers.push("shoreMap", "waterMirror");
  }

  override getUniforms() {
    return {
      ubo: [{ name: "waterInfo", size: 4, type: "vec4" }, { name: "waterScreen", size: 4, type: "vec4" }],
      fragment: "",
    };
  }

  override bindForSubMesh(uniforms: UniformBuffer, _scene: Scene, engine: AbstractEngine): void {
    uniforms.updateFloat4("waterInfo", this.time, this.calm, this.size, 0);
    uniforms.updateFloat4("waterScreen", 1 / engine.getRenderWidth(), 1 / engine.getRenderHeight(), 0, 0);
    uniforms.setTexture("shoreMap", this.shore);
    if (this.mirror) uniforms.setTexture("waterMirror", this.mirror);
  }

  override getCustomCode(shaderType: string): Record<string, string> | null {
    if (shaderType !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: DEFINITIONS,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: SURFACE,
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: SHINE,
    };
  }
}

/** The sea around an island. It moves only for the eye: nothing in the game depends on its waves. */
export class Water {
  private readonly plugin: WaterPlugin;
  private readonly sea: AbstractMesh;
  private readonly small: AbstractMesh[] = [];

  /** `scenery` is always reflected: sky, clouds and ground. */
  constructor(private readonly scene: Scene, def: LevelDef, private readonly scenery: readonly AbstractMesh[]) {
    const sea = CreateDisc("sea", { radius: 380, tessellation: 48 }, scene);
    sea.rotation.x = Math.PI / 2;
    sea.position.y = SEA_LEVEL;
    sea.isPickable = false;
    const material = new StandardMaterial("sea", scene);
    material.specularColor = Color3.Black();
    sea.material = material;
    this.sea = sea;
    this.plugin = new WaterPlugin(material, this.buildShoreMap(def), def.size);
  }

  /** Adds something that moves about or stands on the island to the reflection. */
  reflect(mesh: AbstractMesh): void {
    this.small.push(mesh);
    mesh.onDisposeObservable.addOnce(() => {
      const i = this.small.indexOf(mesh);
      if (i >= 0) this.small.splice(i, 1);
    });
  }

  get reflecting(): boolean {
    return this.plugin.reflecting;
  }

  /** Can be changed at any time. */
  setLook(graphics: Graphics, reduceMotion: boolean): void {
    this.plugin.calm = reduceMotion ? 0.35 : 1;
    const wanted = graphics === "high";
    if (wanted === this.reflecting) return;
    const { plugin } = this;
    const targets = this.scene.customRenderTargets;
    plugin.reflecting = wanted;
    plugin.refresh();
    if (wanted) {
      plugin.mirror ??= this.buildMirror();
      targets.push(plugin.mirror);
    } else {
      // The mirror itself goes in `draw`, once nothing uses it any more.
      targets.splice(targets.indexOf(plugin.mirror!), 1);
    }
  }

  draw(dt: number): void {
    const { mirror, reflecting } = this.plugin;
    if (mirror && !reflecting && !this.sea.subMeshes[0]?.effect?.defines.includes("WATER_MIRROR")) {
      this.plugin.mirror = null;
      mirror.dispose();
    }
    // Calmer water also moves more slowly.
    this.plugin.time += dt * (0.4 + 0.6 * this.plugin.calm);
  }

  private buildMirror(): MirrorTexture {
    const mirror = new MirrorTexture("waterMirror", { ratio: 0.5 }, this.scene, false);
    mirror.mirrorPlane = new Plane(0, -1, 0, SEA_LEVEL);
    mirror.noPrePassRenderer = true;
    mirror.samples = 4; // Smooth edges at half the size.
    mirror.wrapU = mirror.wrapV = Texture.CLAMP_ADDRESSMODE;
    mirror.renderList = [];
    const near: AbstractMesh[] = [];
    mirror.getCustomRenderList = () => {
      near.length = 0;
      near.push(...this.scenery);
      const eye = this.scene.activeCamera!.globalPosition;
      for (const mesh of this.small) {
        const { centerWorld, radiusWorld } = mesh.getBoundingInfo().boundingSphere;
        const away = Math.hypot(centerWorld.x - eye.x, centerWorld.z - eye.z);
        // Large things, such as houses and the tower, can be seen from much further away.
        if (away < MIRROR_REACH * Math.max(1, radiusWorld)) near.push(mesh);
      }
      return near;
    };
    return mirror;
  }

  /** A picture of how far the shore is, for the foam and the shallows. Boxes that stand in the water count as shore. */
  private buildShoreMap(def: LevelDef): RawTexture {
    const inWater = def.boxes.filter((b) => b.at[1] < SEA_LEVEL && b.at[1] + b.size[1] > SEA_LEVEL && !b.tilt);
    const distances = shoreDistances(SHORE_POINTS, def.size, (x, z) => {
      let depth = SEA_LEVEL - groundHeight(def, x, z);
      for (const { at, size, yaw = 0 } of inWater) {
        const dx = x - at[0];
        const dz = z - at[2];
        const u = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) - size[0] / 2;
        const v = Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) - size[2] / 2;
        depth = Math.min(depth, Math.max(u, v));
      }
      return depth;
    });
    const pixels = new Uint8Array(distances.length * 4);
    distances.forEach((d, i) => pixels.fill(Math.round((Math.min(d, SHORE_REACH) / SHORE_REACH) * 255), i * 4, i * 4 + 4));
    const map = RawTexture.CreateRGBATexture(pixels, SHORE_POINTS, SHORE_POINTS, this.scene, false, false, Constants.TEXTURE_BILINEAR_SAMPLINGMODE);
    map.wrapU = map.wrapV = Texture.CLAMP_ADDRESSMODE;
    return map;
  }
}
