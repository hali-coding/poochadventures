import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import type { Graphics } from "../rules/settings";

/** What a surface is made of. Each number travels in the alpha of the colours, so one material can paint a whole character. */
export const FEELS = { plain: 0, fur: 0.1, cloth: 0.2, leather: 0.3, shell: 0.4, dust: 0.5, eye: 0.6, metal: 0.7 } as const;
export type Feel = keyof typeof FEELS;

export interface Paint {
  readonly hex: string;
  readonly feel: Feel;
}

const as = (feel: Feel) => (hex: string): Paint => ({ hex, feel });
/** Even and unshaded, for stars, bubbles and gusts. */
export const plain = as("plain");
export const fur = as("fur");
export const cloth = as("cloth");
/** Boots, belts, noses and claws. */
export const leather = as("leather");
export const shell = as("shell");
/** The powder on the wings of a moth. */
export const dust = as("dust");
export const eye = as("eye");
export const metal = as("metal");

export const EYE_WHITE = eye("#fffdf7");
export const GLINT = plain("#ffffff");
export const PUPIL = eye("#33232e");
/** Mouths and brows. */
export const INK = leather("#33232e");

const VERTEX_DEFINITIONS = "varying vec3 bodyPos;";
const VERTEX_MAIN = "bodyPos = positionUpdated;";
// Babylon leaves the alpha of the colours out unless a mesh is see-through.
const VERTEX_END = "vColor.a = color.a;";

const DEFINITIONS = `
varying vec3 bodyPos;
float bodyHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float bodyNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(bodyHash(i), bodyHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(bodyHash(i + vec3(0.0, 1.0, 0.0)), bodyHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(bodyHash(i + vec3(0.0, 0.0, 1.0)), bodyHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(bodyHash(i + vec3(0.0, 1.0, 1.0)), bodyHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// 1 while a pattern is large enough on screen to draw smoothly, and 0 once it would only flicker.
float bodyClear(vec3 p) { vec3 w = fwidth(p); return 1.0 - smoothstep(0.25, 0.9, max(w.x, max(w.y, w.z))); }
const vec3 BODY_SUN = vec3(0.4185, 0.8370, -0.3515);
`;

/** Patterns. Runs before the lights, so shade and shadows fall on them as well. */
const PATTERN = `
float bodyFeel = floor(vColor.a * 10.0 + 0.5);
float bodyFuzz = 0.5;
float bodyEdge = 1.0 - max(dot(normalW, viewDirectionW), 0.0);
if (bodyFeel == 6.0) {
  // Eyes: shaded by the lid above, with light caught low in the dark part.
  float dark = 1.0 - smoothstep(0.1, 0.6, dot(baseColor.rgb, vec3(0.333)));
  baseColor.rgb *= 1.0 - 0.2 * smoothstep(0.1, 0.9, normalW.y) * (1.0 - dark);
  baseColor.rgb += dark * vec3(0.30, 0.19, 0.14) * smoothstep(0.05, 0.75, -normalW.y);
}
#ifdef BODY_RICH
else if (bodyFeel == 1.0) {
  // Short hair that lies downwards, in soft tufts.
  vec3 fine = bodyPos * vec3(130.0, 34.0, 130.0);
  vec3 tuft = bodyPos * vec3(34.0, 11.0, 34.0);
  float hair = (bodyNoise(fine) - 0.5) * bodyClear(fine);
  float lock = (bodyNoise(tuft + hair) - 0.5) * bodyClear(tuft);
  bodyFuzz = 0.5 + hair * 0.7 + lock * 0.5;
  baseColor.rgb *= 1.0 + hair * 0.17 + lock * 0.13;
  normalW = normalize(normalW + (hair * 0.22 + lock * 0.2) * vec3(0.6, -0.5, 0.6));
}
else if (bodyFeel == 2.0) {
  vec3 thread = bodyPos * 270.0;
  float weave = sin(thread.x) * sin(thread.y) * sin(thread.z) * bodyClear(thread * 0.35);
  vec3 wool = bodyPos * 26.0;
  float soft = (bodyNoise(wool) - 0.5) * bodyClear(wool);
  bodyFuzz = 0.5 + weave * 0.4;
  baseColor.rgb *= 1.0 + weave * 0.085 + soft * 0.09;
}
else if (bodyFeel == 3.0) {
  vec3 grain = bodyPos * 48.0;
  baseColor.rgb *= 1.0 + (bodyNoise(grain) - 0.5) * 0.13 * bodyClear(grain);
}
else if (bodyFeel == 4.0) {
  // A little lighter on top, with fine freckles.
  vec3 spot = bodyPos * 42.0;
  float freckle = smoothstep(0.68, 0.82, bodyNoise(spot)) * bodyClear(spot);
  baseColor.rgb *= 1.0 - 0.06 * freckle + 0.07 * normalW.y;
}
else if (bodyFeel == 5.0) {
  // Veins that spread from the shoulder, under a fine powder.
  float vein = smoothstep(0.86, 1.0, abs(sin(atan(bodyPos.z + 0.12, abs(bodyPos.x) + 0.08) * 7.0)));
  vec3 powder = bodyPos * 60.0;
  baseColor.rgb *= 1.0 - 0.16 * vein + (bodyNoise(powder) - 0.5) * 0.16 * bodyClear(powder);
  baseColor.rgb = mix(baseColor.rgb, vec3(1.0, 0.86, 0.93), 0.35 * bodyEdge * bodyEdge);
}
#endif
`;

/** Rounder shade, a light edge and shine. Runs last, on top of the normal light. */
const SHINE = `
if (bodyFeel > 0.5) {
  float edge = 1.0 - max(dot(normalW, viewDirectionW), 0.0);
  float sun = dot(normalW, BODY_SUN);
  // Light wraps a little way around, slightly warm, so the shade starts softly.
  float wrap = max(0.0, (sun + 0.4) / 1.4) - max(0.0, sun);
  color.rgb += baseColor.rgb * vec3(1.0, 0.86, 0.80) * wrap * 0.22;
  // A light edge, mostly from the sky.
  float rim = edge * edge * edge * (0.45 + 0.55 * normalW.y);
  float strength = bodyFeel < 1.5 ? 0.42 : bodyFeel < 2.5 ? 0.30 : bodyFeel == 5.0 ? 0.40 : bodyFeel == 6.0 ? 0.0 : 0.22;
  color.rgb += (baseColor.rgb * 0.65 + 0.3) * rim * strength * (0.6 + 0.8 * bodyFuzz);
  vec3 halfway = normalize(viewDirectionW + BODY_SUN);
  float glance = max(dot(normalW, halfway), 0.0);
  if (bodyFeel == 6.0) {
    color.rgb += vec3(0.9) * pow(glance, 160.0) + vec3(0.75, 0.88, 1.0) * edge * edge * 0.12;
  }
#ifdef BODY_RICH
  else if (bodyFeel == 3.0) {
    color.rgb += vec3(1.0, 0.92, 0.82) * (0.10 * pow(glance, 22.0)) * (0.4 + 0.6 * shadow);
  }
  else if (bodyFeel == 4.0) {
    vec3 bounce = reflect(-viewDirectionW, normalW);
    float sky = smoothstep(0.1, 0.9, bounce.y);
    color.rgb += vec3(1.0, 0.95, 0.88) * (0.42 * pow(glance, 60.0) + 0.10 * pow(glance, 9.0)) * (0.35 + 0.65 * shadow) + vec3(0.85, 0.93, 1.0) * sky * (0.03 + 0.14 * edge * edge);
  }
  else if (bodyFeel == 7.0) {
    vec3 bounce = reflect(-viewDirectionW, normalW);
    float band = smoothstep(-0.25, 0.1, bounce.y) * (1.0 - 0.45 * smoothstep(0.15, 0.6, bounce.y));
    color.rgb *= 0.82 + 0.32 * band;
    color.rgb += vec3(1.0, 0.9, 0.65) * 0.4 * pow(glance, 50.0) * (0.35 + 0.65 * shadow);
  }
#endif
}
`;

/** Paints fur, cloth, shell and the rest on top of Babylon's own material. */
class BodyPlugin extends MaterialPluginBase {
  private rich = false;

  constructor(material: StandardMaterial) {
    super(material, "Body", 220, { BODY_RICH: false });
    this._enable(true);
  }

  override getClassName(): string {
    return "BodyPlugin";
  }

  setRich(rich: boolean): void {
    if (rich === this.rich) return;
    this.rich = rich;
    this.markAllDefinesAsDirty();
  }

  override prepareDefines(defines: MaterialDefines): void {
    defines["BODY_RICH"] = this.rich;
  }

  override getCustomCode(shaderType: string): Record<string, string> {
    if (shaderType === "vertex") {
      return { CUSTOM_VERTEX_DEFINITIONS: VERTEX_DEFINITIONS, CUSTOM_VERTEX_UPDATE_POSITION: VERTEX_MAIN, CUSTOM_VERTEX_MAIN_END: VERTEX_END };
    }
    return { CUSTOM_FRAGMENT_DEFINITIONS: DEFINITIONS, CUSTOM_FRAGMENT_UPDATE_DIFFUSE: PATTERN, CUSTOM_FRAGMENT_BEFORE_FOG: SHINE };
  }
}

const NAME = "character";

/** The one material that every character in a level shares. It goes away with the level. */
export function characterMaterial(scene: Scene): StandardMaterial {
  const existing = scene.getMaterialByName(NAME);
  if (existing) return existing as StandardMaterial;
  const material = new StandardMaterial(NAME, scene);
  material.specularColor = Color3.Black();
  material.emissiveColor = new Color3(0.06, 0.06, 0.06);
  new BodyPlugin(material);
  return material;
}

/** Can be changed at any time. */
export function setCharacterLook(scene: Scene, graphics: Graphics): void {
  (characterMaterial(scene).pluginManager!.getPlugin("Body") as BodyPlugin).setRich(graphics === "high");
}
