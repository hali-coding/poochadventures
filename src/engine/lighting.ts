import type { Camera } from "@babylonjs/core/Cameras/camera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ColorCurves } from "@babylonjs/core/Materials/colorCurves";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { FxaaPostProcess } from "@babylonjs/core/PostProcesses/fxaaPostProcess";
import { SSAO2RenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline";
import type { Scene } from "@babylonjs/core/scene";
import type { Graphics } from "../rules/settings";

/** How far the sun stands from the hero, along its own direction. */
const SUN_DISTANCE = 45;
/** Half the width of the area around the hero that has shadows. */
const SHADOW_REACH = 24;

/** Sun, sky, shadows and colour for one level. */
export class Lighting {
  private readonly sky: HemisphericLight;
  private readonly sun: DirectionalLight;
  private readonly shadows: ShadowGenerator;
  private contact: SSAO2RenderingPipeline | null = null;
  private smoothing: FxaaPostProcess | null = null;
  private graphics: Graphics | null = null;

  constructor(private readonly scene: Scene, private readonly camera: Camera) {
    this.sky = new HemisphericLight("sky", new Vector3(0.2, 1, 0.1), scene);
    this.sky.diffuse = Color3.FromHexString("#f8f7f8");
    this.sky.groundColor = Color3.FromHexString("#c4b4b4");

    this.sun = new DirectionalLight("sun", new Vector3(-0.5, -1, 0.42).normalize(), scene);
    this.sun.intensity = 0.5;
    this.sun.diffuse = Color3.FromHexString("#ffe9c8");
    this.sun.autoUpdateExtends = false;
    this.sun.autoCalcShadowZBounds = false;
    this.sun.orthoLeft = this.sun.orthoBottom = -SHADOW_REACH;
    this.sun.orthoRight = this.sun.orthoTop = SHADOW_REACH;
    this.sun.shadowMinZ = 10;
    this.sun.shadowMaxZ = 80;

    this.shadows = new ShadowGenerator(2048, this.sun);
    this.shadows.usePercentageCloserFiltering = true;
    this.shadows.darkness = 0.25;
    // Small enough that a hat shades the face below it, large enough to keep round things free of stripes.
    this.shadows.bias = 0.002;
    this.shadows.normalBias = 0.06;
  }

  /** Makes a mesh cast shadows and catch those of others. */
  readonly cast = (mesh: AbstractMesh): void => {
    this.shadows.addShadowCaster(mesh, false);
    mesh.receiveShadows = true;
    mesh.onDisposeObservable.addOnce(() => this.shadows.removeShadowCaster(mesh, false));
  };

  /** Can be changed at any time. */
  setGraphics(graphics: Graphics): void {
    if (graphics === this.graphics) return;
    this.graphics = graphics;
    this.grade(graphics === "high");
    this.sky.intensity = graphics === "high" ? 0.62 : 0.7; // The colour grading also brightens the shade.
    if (graphics === "high") this.addContactShading();
    else this.removeContactShading();
  }

  /** Keeps the shadow area around the hero, moving in whole metres to avoid shimmer. */
  follow(at: Vector3): void {
    const centre = new Vector3(Math.round(at.x), Math.round(at.y), Math.round(at.z));
    this.sun.position.copyFrom(centre.subtract(this.sun.direction.scale(SUN_DISTANCE)));
  }

  /** Bright storybook colours. The materials do this themselves, so it is cheap and needs no extra pass. */
  private grade(on: boolean): void {
    const image = this.scene.imageProcessingConfiguration;
    image.toneMappingEnabled = on;
    image.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_STANDARD;
    image.exposure = on ? 1.6 : 1;
    image.contrast = on ? 1.3 : 1;
    const curves = new ColorCurves();
    curves.globalSaturation = 18;
    image.colorCurves = curves;
    image.colorCurvesEnabled = on;
  }

  /** Soft darkening where things meet. */
  private addContactShading(): void {
    if (!SSAO2RenderingPipeline.IsSupported) return;
    const contact = new SSAO2RenderingPipeline("contact", this.scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [this.camera]);
    contact.textureSamples = 2;
    contact.samples = 8;
    contact.radius = 0.6;
    contact.totalStrength = 0.8;
    contact.maxZ = 60;
    contact.epsilon = 0.04;
    contact.bilateralSamples = 8;
    contact.bilateralSoften = 0.3;
    contact.bilateralTolerance = 0.1;
    this.contact = contact;
    // The extra passes lose half of the canvas's own edge smoothing, and this makes up for it.
    this.smoothing = new FxaaPostProcess("smoothing", 1, this.camera);
  }

  private removeContactShading(): void {
    if (!this.contact) return;
    this.smoothing?.dispose(this.camera);
    this.smoothing = null;
    this.contact.dispose();
    this.contact = null;
    this.scene.disablePrePassRenderer();
  }
}
