import { boxDistance, FRUIT_LABELS, type SeenObject, type ViewPoint } from '../../pose/objects'
import type { TrackedPerson } from '../../pose/PoseDetector'
import { besideBody } from '../showfind/rules'

/**
 * The mouth of the monster: beside the kid at shoulder height, on `side` (-1 left on the
 * screen, 1 right), where a stretched arm brings a fruit without a step.
 */
export function mouthSpot(person: TrackedPerson, aspect: number, side: -1 | 1): ViewPoint {
  return besideBody(person, aspect, side, 2, 0.2)
}

/**
 * The best fruit at the mouth: a banana, an apple or an orange with a score of at least
 * `minScore` whose box is within `radius` view heights of the middle of the mouth. Null when
 * there is none. The mouth is in the air beside the kid, so a fruit there is in a hand.
 */
export function fruitAtMouth(
  objects: readonly SeenObject[],
  mouth: ViewPoint,
  radius: number,
  minScore: number,
  aspect: number
): SeenObject | null {
  let best: SeenObject | null = null
  for (const object of objects) {
    if (!FRUIT_LABELS.includes(object.label) || object.score < minScore || (best && best.score >= object.score)) continue
    if (boxDistance(object.box, mouth, aspect) <= radius) best = object
  }
  return best
}
