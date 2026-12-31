import { LM, type TrackedPerson } from '../pose/PoseDetector'
import type { Rect } from '../renderer/body'
import { aimHitPoints, HIT_VISIBILITY, newHitPoint, type HeadSpot, type HitPoint } from './hitPoints'

/*
 * The whole body as hit points: the hands and the head of hitPoints, plus the elbows, the
 * knees and the feet. For games that ask for a body part ("Knee!") or wipe with the arms.
 * Ease them every display frame with easeHitPoints, as the hands.
 */

export type BodyPart = 'hand' | 'head' | 'elbow' | 'knee' | 'foot'

/** The body part of each point of BodyPoints. Even joints are the player's left side. */
export const POINT_PARTS: readonly BodyPart[] = ['hand', 'hand', 'head', 'elbow', 'elbow', 'knee', 'knee', 'foot', 'foot']

/** Index of each point in BodyPoints. */
export const BP = {
  leftHand: 0, rightHand: 1, head: 2, leftElbow: 3, rightElbow: 4, leftKnee: 5, rightKnee: 6, leftFoot: 7, rightFoot: 8
} as const

/** Left hand, right hand, head (as HitPoints), then left and right elbow, knee and foot. */
export type BodyPoints = readonly HitPoint[]

/** Landmarks of points 3 to 8. A foot is the middle of the ankle and the toes. */
const JOINTS: readonly (readonly number[])[] = [
  [LM.leftElbow], [LM.rightElbow], [LM.leftKnee], [LM.rightKnee],
  [LM.leftAnkle, LM.leftFootIndex], [LM.rightAnkle, LM.rightFootIndex]
]
/** Radius of the joint points in hand radii: a foot is bigger than a knee. */
const JOINT_SIZE = [1, 1, 1, 1, 1.15, 1.15]

export function newBodyPoints(): BodyPoints {
  return Array.from({ length: POINT_PARTS.length }, newHitPoint)
}

/**
 * New camera positions for all points of one player, in screen px (`rect` is the camera frame
 * on screen, see coverRect). `radius` is the hand radius. True when the camera saw any of them.
 */
export function aimBodyPoints(points: BodyPoints, person: TrackedPerson, rect: Rect, radius: number, head: HeadSpot): boolean {
  let seen = aimHitPoints(points, person, rect, radius, head)
  const lm = person.landmarks
  for (let k = 0; k < JOINTS.length; k++) {
    const pt = points[3 + k]
    const ids = JOINTS[k]
    let x = 0
    let y = 0
    let visibility = 1
    for (const id of ids) {
      x += lm[id].x / ids.length
      y += lm[id].y / ids.length
      visibility = Math.min(visibility, lm[id].visibility)
    }
    pt.radius = radius * JOINT_SIZE[k]
    pt.targetX = rect.x + x * rect.width
    pt.targetY = rect.y + y * rect.height
    pt.targetVisible = visibility > HIT_VISIBILITY
    pt.stops = points[0].stops
    if (pt.targetVisible) seen = true
  }
  return seen
}
