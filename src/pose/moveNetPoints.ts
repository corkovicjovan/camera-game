import { LANDMARK_COUNT, LM, MIN_VISIBILITY, type Landmark } from './PoseDetector'

/*
 * MoveNet MultiPose (pose/MoveNet) gives 17 points per person, the COCO points: nose, eyes,
 * ears, shoulders, elbows, wrists, hips, knees and ankles. The games, the tracker and the
 * drawing read the 33 MediaPipe points (LM in pose/PoseDetector). This file maps one to the
 * other, so Party mode needs no change in the game rules.
 *
 * The 17 points go to their MediaPipe places. MoveNet has no point for the fingers, the heels,
 * the toes, the mouth or the inner and outer eye corners. Those get a place guessed from the
 * nearest points, with the visibility of the point they come from: a hand point lies past the
 * wrist on the line of the forearm, a foot point below the ankle on the line of the shin, the
 * mouth below the nose. The guesses are good for drawing (the figure, the Avatar robot) and for
 * hit areas (Magic Playroom), not for a move that reads the fingers or the toes.
 *
 * No DOM and no TF.js here, so `node --test` can test it (scripts/party.test.mjs).
 */

/** Points per person in the MoveNet output. */
export const MOVENET_POINTS = 17
/** Numbers per person in the output: 17 times (y, x, score), then the box (ymin, xmin, ymax, xmax, score). */
export const MOVENET_STRIDE = 56
/** People in one output of MoveNet MultiPose. */
export const MOVENET_PEOPLE = 6

/** The MediaPipe place (LM) of each MoveNet point, in MoveNet order. */
export const MOVENET_TO_LM: readonly number[] = [
  LM.nose, LM.leftEye, LM.rightEye, LM.leftEar, LM.rightEar,
  LM.leftShoulder, LM.rightShoulder, LM.leftElbow, LM.rightElbow, LM.leftWrist, LM.rightWrist,
  LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle
]

/**
 * A person counts from this MoveNet person score. 0.25 is the default of Google's MoveNet
 * code (tfjs-models pose-detection, `minPoseScore`).
 */
export const MIN_PERSON_SCORE = 0.25
/**
 * The MoveNet point score that counts as seen. Google's MoveNet demos draw a point from 0.3.
 * It maps to MIN_VISIBILITY, so the games use the same cut for both models.
 */
export const SEEN_SCORE = 0.3

/** MoveNet point score to the 0-1 visibility of the games: SEEN_SCORE becomes MIN_VISIBILITY. */
export function scoreToVisibility(score: number): number {
  return Math.max(0, Math.min(1, (score / SEEN_SCORE) * MIN_VISIBILITY))
}

/** Hand points past the wrist, in forearm lengths (elbow to wrist). */
const HAND_REACH = { pinky: 0.3, index: 0.35, thumb: 0.25 }
/** Foot points below the ankle, in shin lengths (knee to ankle). */
const HEEL_REACH = 0.08
const TOE_REACH = 0.18
/** The toes stand out to the side of the heel by this part of the shin length. */
const TOE_OUT = 0.08
/** The mouth is this far below the nose, in nose-to-eyes lengths. */
const MOUTH_DROP = 0.9
/** The corners of the mouth are this far from its middle, in eye-to-eye lengths. */
const MOUTH_HALF = 0.35
/** The inner and outer eye corners are this far from the eye, in eye-to-eye lengths. */
const EYE_CORNER = 0.15

/**
 * The 33 points of one person from MoveNet output (`data`, normalized, not mirrored) at
 * `offset`. The points come out mirrored, like the MediaPipe points: x = 1 - x.
 */
export function moveNetPerson(data: ArrayLike<number>, offset: number): Landmark[] {
  const out: Landmark[] = new Array(LANDMARK_COUNT)
  for (let k = 0; k < MOVENET_POINTS; k++) {
    const at = offset + k * 3
    out[MOVENET_TO_LM[k]] = { x: 1 - data[at + 1], y: data[at], z: 0, visibility: scoreToVisibility(data[at + 2]) }
  }
  fillGuesses(out)
  return out
}

/** A point at `from` plus `k` times the step from `a` to `b`, with the visibility of `from`. */
function past(from: Landmark, a: Landmark, b: Landmark, k: number, side = 0): Landmark {
  const dx = b.x - a.x
  const dy = b.y - a.y
  // `side` moves the point across the line, by its length
  return { x: from.x + dx * k - dy * side, y: from.y + dy * k + dx * side, z: 0, visibility: from.visibility }
}

/** Fills the MediaPipe points that MoveNet does not have; see the comment at the top. */
function fillGuesses(lm: Landmark[]): void {
  const nose = lm[LM.nose]
  const le = lm[LM.leftEye]
  const re = lm[LM.rightEye]
  // From the left eye to the right eye, and the eye middle
  const eyeX = re.x - le.x
  const eyeY = re.y - le.y
  const eyeVisibility = Math.min(le.visibility, re.visibility)
  lm[1] = { x: le.x + eyeX * EYE_CORNER, y: le.y + eyeY * EYE_CORNER, z: 0, visibility: le.visibility }
  lm[3] = { x: le.x - eyeX * EYE_CORNER, y: le.y - eyeY * EYE_CORNER, z: 0, visibility: le.visibility }
  lm[4] = { x: re.x - eyeX * EYE_CORNER, y: re.y - eyeY * EYE_CORNER, z: 0, visibility: re.visibility }
  lm[6] = { x: re.x + eyeX * EYE_CORNER, y: re.y + eyeY * EYE_CORNER, z: 0, visibility: re.visibility }
  const mouthX = nose.x + (nose.x - (le.x + re.x) / 2) * MOUTH_DROP
  const mouthY = nose.y + (nose.y - (le.y + re.y) / 2) * MOUTH_DROP
  const mouthVisibility = Math.min(nose.visibility, eyeVisibility)
  lm[9] = { x: mouthX - eyeX * MOUTH_HALF, y: mouthY - eyeY * MOUTH_HALF, z: 0, visibility: mouthVisibility }
  lm[10] = { x: mouthX + eyeX * MOUTH_HALF, y: mouthY + eyeY * MOUTH_HALF, z: 0, visibility: mouthVisibility }

  const sides = [
    { elbow: LM.leftElbow, wrist: LM.leftWrist, pinky: 17, index: LM.leftIndex, thumb: 21, knee: LM.leftKnee, ankle: LM.leftAnkle, heel: 29, toe: LM.leftFootIndex, out: -1 },
    { elbow: LM.rightElbow, wrist: LM.rightWrist, pinky: 18, index: LM.rightIndex, thumb: 22, knee: LM.rightKnee, ankle: LM.rightAnkle, heel: 30, toe: LM.rightFootIndex, out: 1 }
  ]
  for (const s of sides) {
    const elbow = lm[s.elbow]
    const wrist = lm[s.wrist]
    lm[s.pinky] = past(wrist, elbow, wrist, HAND_REACH.pinky)
    lm[s.index] = past(wrist, elbow, wrist, HAND_REACH.index)
    lm[s.thumb] = past(wrist, elbow, wrist, HAND_REACH.thumb)
    const knee = lm[s.knee]
    const ankle = lm[s.ankle]
    lm[s.heel] = past(ankle, knee, ankle, HEEL_REACH)
    // The player's left foot points to the left of the mirrored screen
    lm[s.toe] = past(ankle, knee, ankle, TOE_REACH, -s.out * TOE_OUT)
  }
}

/**
 * The people of one MoveNet MultiPose output (`data`: MOVENET_PEOPLE rows of MOVENET_STRIDE
 * numbers), as 33 mirrored points each. People under `minScore` are left out.
 */
export function moveNetPeople(data: ArrayLike<number>, minScore = MIN_PERSON_SCORE): Landmark[][] {
  const people: Landmark[][] = []
  const rows = Math.floor(data.length / MOVENET_STRIDE)
  for (let i = 0; i < rows; i++) {
    const offset = i * MOVENET_STRIDE
    if (data[offset + MOVENET_STRIDE - 1] < minScore) continue
    people.push(moveNetPerson(data, offset))
  }
  return people
}

/** The longest side of the picture that MoveNet MultiPose sees (Google's default, 256). */
export const MOVENET_SIDE = 256

/**
 * The size of the picture for MoveNet MultiPose: the longest side MOVENET_SIDE, both sides a
 * multiple of 32 (the model needs it). The picture is stretched a little to that size; the
 * points are relative to the picture, so they map back without a change.
 */
export function moveNetInputSize(width: number, height: number): { width: number; height: number } {
  const round = (side: number) => Math.max(32, Math.round(side / 32) * 32)
  if (width >= height) return { width: MOVENET_SIDE, height: round((MOVENET_SIDE * height) / Math.max(1, width)) }
  return { width: round((MOVENET_SIDE * width) / Math.max(1, height)), height: MOVENET_SIDE }
}
