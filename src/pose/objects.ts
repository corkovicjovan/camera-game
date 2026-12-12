import type { Detection } from '@mediapipe/tasks-vision'
import { LM, MIN_HAND_VISIBILITY, type TrackedPerson } from './PoseDetector'

/**
 * The parts of the object model (pose/ObjectDetector) that need no browser, so `node --test`
 * can test them (scripts/objects.test.mjs): which things the model may report, the boxes in
 * view coordinates, and whether a kid holds a thing up.
 */

/**
 * The COCO labels that the object model reports; it drops all others (`categoryAllowlist`).
 * Each one is in most homes, light, and safe for a kid of 3 to carry and hold up:
 * - 'cup': a kid's own cup or mug. The model finds it well, from many sides.
 * - 'book': every home has one; a picture book is big and easy to see.
 * - 'teddy bear': the one toy that COCO knows. Other soft toys often count as a teddy bear too.
 * - 'banana', 'apple', 'orange': fruit from the bowl; Feed the Monster eats them.
 * - 'sports ball': any ball a kid can hold, a soft ball too.
 *
 * Left out on purpose: knife, fork, scissors, wine glass and bottle (sharp, or glass that can
 * break), baseball bat and tennis racket (a kid swings them in the room), backpack, chair and
 * laptop (heavy or not a kid's to carry), spoon and toothbrush (thin: the model often misses
 * them in a hand at 1 to 2 m), and 'person'.
 */
// i18n-ignore: labels of the model, never shown
export const OBJECT_LABELS = ['cup', 'book', 'teddy bear', 'banana', 'apple', 'orange', 'sports ball'] as const

export type ObjectLabel = typeof OBJECT_LABELS[number]

/** The fruit of the list: the food of Feed the Monster. */
export const FRUIT_LABELS: readonly ObjectLabel[] = ['banana', 'apple', 'orange']

/**
 * A thing the object model found in one camera frame, in the same mirrored, normalized view
 * coordinates as the body landmarks. It lives for one frame and stays in memory only (PRIVACY.md).
 */
export interface SeenObject {
  label: ObjectLabel
  /** 0-1, how sure the model is. */
  score: number
  /** The box around the thing: left and top edge, width and height, 0-1 of the view. */
  box: { x: number; y: number; width: number; height: number }
}

export function isObjectLabel(name: string): name is ObjectLabel {
  return (OBJECT_LABELS as readonly string[]).includes(name)
}

/**
 * The detections of the model on a picture `width` x `height` pixels (not mirrored), as
 * SeenObjects in mirrored 0-1 view coordinates. Labels outside OBJECT_LABELS are dropped.
 */
export function objectsFromDetections(detections: readonly Detection[], width: number, height: number): SeenObject[] {
  const out: SeenObject[] = []
  for (const detection of detections) {
    const category = detection.categories[0]
    const box = detection.boundingBox
    if (!category || !box || !isObjectLabel(category.categoryName)) continue
    out.push({
      label: category.categoryName,
      score: category.score,
      box: {
        x: 1 - (box.originX + box.width) / width,
        y: box.originY / height,
        width: box.width / width,
        height: box.height / height
      }
    })
  }
  return out
}

/** A point in mirrored 0-1 view coordinates. */
export interface ViewPoint {
  x: number
  y: number
}

/** The wrists and index fingers of these people that the pose model sees well enough. */
export function handPoints(people: readonly (TrackedPerson | null)[]): ViewPoint[] {
  const points: ViewPoint[] = []
  for (const person of people) {
    if (!person) continue
    for (const k of [LM.leftWrist, LM.leftIndex, LM.rightWrist, LM.rightIndex]) {
      const p = person.landmarks[k]
      if (p.visibility >= MIN_HAND_VISIBILITY) points.push({ x: p.x, y: p.y })
    }
  }
  return points
}

/**
 * A hand point this far from the box counts as holding the thing: this part of the longer side
 * of the box, and at least MIN_REACH. A hand around a cup often hides part of it, so the box
 * can end before the fingers.
 */
export const HOLD_REACH = 0.5
/** The least reach, in view heights, for a small thing such as an apple held far away. */
export const MIN_REACH = 0.06
/**
 * A thing this tall or taller (part of the view height) is held up close to the camera, also
 * when the hand points are hidden behind it.
 */
export const BIG_OBJECT = 0.3

/**
 * Distance from the point to the box, in view heights (0 inside the box). `aspect` is the
 * width / height of the view, because the coordinates are 0-1 of each side.
 */
export function boxDistance(box: SeenObject['box'], p: ViewPoint, aspect: number): number {
  const dx = Math.max(box.x - p.x, 0, p.x - (box.x + box.width)) * aspect
  const dy = Math.max(box.y - p.y, 0, p.y - (box.y + box.height))
  return Math.hypot(dx, dy)
}

/**
 * The kid holds the thing up: a hand point is at the box, or the thing is big in the picture.
 * A cup that stands on a table in the back of the room does not count.
 */
export function isHeld(object: SeenObject, hands: readonly ViewPoint[], aspect: number): boolean {
  if (object.box.height >= BIG_OBJECT) return true
  const reach = Math.max(MIN_REACH, HOLD_REACH * Math.max(object.box.width * aspect, object.box.height))
  return hands.some((p) => boxDistance(object.box, p, aspect) <= reach)
}

/**
 * The best thing with one of these labels that a kid holds up, with a score of at least
 * `minScore`; null when there is none.
 */
export function heldObject(
  objects: readonly SeenObject[],
  labels: readonly ObjectLabel[],
  minScore: number,
  hands: readonly ViewPoint[],
  aspect: number
): SeenObject | null {
  let best: SeenObject | null = null
  for (const object of objects) {
    if (!labels.includes(object.label) || object.score < minScore || (best && best.score >= object.score)) continue
    if (isHeld(object, hands, aspect)) best = object
  }
  return best
}
