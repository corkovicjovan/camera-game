import type { TrackedFace } from '../../pose/faces'
import { LM, MIN_HAND_VISIBILITY, type Landmark, type TrackedPerson } from '../../pose/PoseDetector'

/**
 * What the camera sees of one kid in one frame:
 * - 'away': nobody in this place, or the head is out of the picture. A kid who walks out is
 *   not hiding.
 * - 'face': the face model found the kid's face.
 * - 'hidden': no face, and the hands are at the face: the kid hides behind the hands.
 * - 'open': no face, and the hands are not at the face (the kid looks away, or the model
 *   missed the face).
 */
export type Signal = 'away' | 'face' | 'hidden' | 'open'

/** A hand this close to the nose, in shoulder widths, is at the face. */
export const FACE_REACH = 0.8
/** The reach is at least this part of the view height, for a kid who stands side-on. */
const MIN_REACH = 0.05

/**
 * How many hands (0, 1 or 2) are at the face: the wrist or the index finger of the hand is
 * within FACE_REACH of the nose. `aspect` is the width / height of the view, because the
 * landmarks are 0-1 of each side.
 */
export function handsAtFace(landmarks: readonly Landmark[], aspect: number): number {
  const nose = landmarks[LM.nose]
  const span = (a: Landmark, b: Landmark) => Math.hypot((a.x - b.x) * aspect, a.y - b.y)
  const reach = Math.max(MIN_REACH, span(landmarks[LM.leftShoulder], landmarks[LM.rightShoulder]) * FACE_REACH)
  let count = 0
  for (const hand of [[LM.leftWrist, LM.leftIndex], [LM.rightWrist, LM.rightIndex]]) {
    if (hand.some((k) => landmarks[k].visibility >= MIN_HAND_VISIBILITY && span(landmarks[k], nose) < reach)) count++
  }
  return count
}

/** What the camera sees of `person` (null: nobody in this place); `hands` hands at the face hide it. */
export function signalOf(
  person: TrackedPerson | null,
  faces: readonly TrackedFace[],
  hands: number,
  aspect: number
): Signal {
  if (!person) return 'away'
  const nose = person.landmarks[LM.nose]
  if (!(nose.x >= 0 && nose.x <= 1 && nose.y >= 0 && nose.y <= 1)) return 'away'
  if (faces.some((face) => face.personId === person.id)) return 'face'
  return handsAtFace(person.landmarks, aspect) >= hands ? 'hidden' : 'open'
}
