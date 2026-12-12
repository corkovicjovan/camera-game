import type { ViewPoint } from '../../pose/objects'
import { LM, type TrackedPerson } from '../../pose/PoseDetector'

/** The least shoulder width, in view heights, for a kid who stands side-on. */
const MIN_SHOULDERS = 0.06

/**
 * A spot beside the upper body of the kid, in mirrored 0-1 view coordinates: `out` shoulder
 * widths to the `side` (-1 left on the screen, 1 right) of the middle of the shoulders and `up`
 * shoulder widths above them. A spot in reach of a stretched arm stays in the view.
 */
export function besideBody(person: TrackedPerson, aspect: number, side: -1 | 1, out: number, up: number): ViewPoint {
  const left = person.landmarks[LM.leftShoulder]
  const right = person.landmarks[LM.rightShoulder]
  // Shoulder width in view heights; x is 0-1 of the width, so it scales with the aspect
  const width = Math.max(MIN_SHOULDERS, Math.hypot((left.x - right.x) * aspect, left.y - right.y))
  const x = (left.x + right.x) / 2 + (side * out * width) / aspect
  const y = (left.y + right.y) / 2 - up * width
  return { x: Math.min(0.9, Math.max(0.1, x)), y: Math.min(0.9, Math.max(0.1, y)) }
}

/** The side of the screen away from the middle, where the kid has room: -1 left, 1 right. */
export function outerSide(person: TrackedPerson): -1 | 1 {
  const x = (person.landmarks[LM.leftShoulder].x + person.landmarks[LM.rightShoulder].x) / 2
  return x < 0.5 ? -1 : 1
}

/** The skip arrow: beside the head of the kid on the outer side, where a raised hand reaches it. */
export function skipSpot(person: TrackedPerson, aspect: number): ViewPoint {
  return besideBody(person, aspect, outerSide(person), 1.7, 1.2)
}

/** A hand this close to the middle of the skip arrow, in view heights, is on it. */
export const SKIP_RADIUS = 0.09

/** One of the hand points is within `radius` view heights of the spot. */
export function onSpot(hands: readonly ViewPoint[], spot: ViewPoint, radius: number, aspect: number): boolean {
  return hands.some((p) => Math.hypot((p.x - spot.x) * aspect, p.y - spot.y) <= radius)
}
