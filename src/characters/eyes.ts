import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { type Attention, Gaze, pupilStep, sightOf } from "../rules/gaze";
import { lerp } from "../rules/math";
import type { Figure } from "./figure";
import { EYE_WHITE, GLINT, type Paint, PUPIL } from "./look";
import type { Triple } from "./solid";

interface Point {
  x: number;
  y: number;
  z: number;
}

/** What to look at: a place, straight ahead, or nothing in particular. */
export type Watch = Point | "ahead" | null;

export interface EyeShape {
  size: Triple;
  pupil: Triple;
  /** Where the middle of the pupil rests, from the middle of the eye. */
  rest: Triple;
  glint: Triple;
  /** Where the glint sits, from the middle of the pupil. */
  shine: Triple;
}

/** A pair of eyes that can look about and blink. */
export class Eyes {
  private readonly gaze: Gaze;
  private readonly pupils: { node: TransformNode; shape: EyeShape }[] = [];
  private readonly lids: TransformNode[] = [];

  constructor(private readonly parts: Figure, headReach = 0) {
    this.gaze = new Gaze(headReach);
  }

  /** How far the head should turn, in radians. */
  get head(): number {
    return this.gaze.head;
  }

  /** `lid` is the colour to blink with. Leave it out if the eyelids are moved some other way. */
  add(parent: TransformNode, shape: EyeShape, x: number, y: number, z: number, lid?: Paint): void {
    const { parts } = this;
    const { size, pupil, rest, glint, shine } = shape;
    parts.ball(parent, size, EYE_WHITE, x, y, z);
    const centre = parts.node(parent, x, y, z);
    const node = parts.node(centre);
    parts.ball(node, pupil, PUPIL, ...rest);
    parts.ball(node, glint, GLINT, rest[0] + shine[0], rest[1] + shine[1], rest[2] + shine[2]);
    this.pupils.push({ node, shape });
    if (!lid) return;
    const fold = parts.node(centre);
    parts.dome(fold, [size[0] * 1.1, size[1] * 1.08, Math.max(size[2] * 1.2, size[1] * 0.92)], lid);
    fold.setEnabled(false);
    this.lids.push(fold);
  }

  /** `face` is where the eyes are, and `yaw` the way the body faces. */
  update(dt: number, face: Point, yaw: number, watch: Watch): void {
    const { gaze } = this;
    const attention: Attention = watch === null || watch === "ahead" ? watch : sightOf(face, yaw, watch);
    gaze.update(dt, attention);
    for (const { node, shape } of this.pupils) node.position.set(...pupilStep(shape.size, shape.pupil, shape.rest, gaze.turn, gaze.lift));
    for (const lid of this.lids) {
      lid.setEnabled(gaze.shut > 0);
      lid.rotation.x = lerp(-1.35, 1.15, gaze.shut);
    }
  }
}
