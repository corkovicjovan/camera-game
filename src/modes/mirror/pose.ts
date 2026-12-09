import { LANDMARK_COUNT, LM } from '../../pose/PoseDetector'

/**
 * Pose matching by body part angles. Each body part (upper arm, forearm, thigh, shin,
 * torso) is a line between two joints; its angle on screen does not change with body
 * size or distance to the camera, so a small kid can copy a tall kid.
 */

/** Joints: the 33 landmarks, then two extra points between the shoulders and between the hips. */
export const MID_SHOULDER = LANDMARK_COUNT
export const MID_HIP = LANDMARK_COUNT + 1
export const JOINT_COUNT = LANDMARK_COUNT + 2

export interface Part {
  from: number
  to: number
  weight: number
  /** Angle difference in radians that still counts as a full match. */
  full: number
  /** Angle difference in radians that counts as no match at all. */
  zero: number
}

const DEG = Math.PI / 180
const arm = (from: number, to: number, weight: number): Part => ({ from, to, weight, full: 24 * DEG, zero: 72 * DEG })
const leg = (from: number, to: number, weight: number): Part => ({ from, to, weight, full: 20 * DEG, zero: 62 * DEG })

/** Arms count most: kids pose mostly with their arms, and the camera sees them best. */
export const PARTS: readonly Part[] = [
  arm(LM.leftShoulder, LM.leftElbow, 1.5),
  arm(LM.leftElbow, LM.leftWrist, 1.2),
  arm(LM.rightShoulder, LM.rightElbow, 1.5),
  arm(LM.rightElbow, LM.rightWrist, 1.2),
  leg(LM.leftHip, LM.leftKnee, 0.8),
  leg(LM.leftKnee, LM.leftAnkle, 0.6),
  leg(LM.rightHip, LM.rightKnee, 0.8),
  leg(LM.rightKnee, LM.rightAnkle, 0.6),
  { from: MID_HIP, to: MID_SHOULDER, weight: 1, full: 8 * DEG, zero: 32 * DEG }
]
export const PART_COUNT = PARTS.length

/** Body part angles of one pose. */
export interface Angles {
  angle: Float32Array
  /** 1 when both joints of the part were seen. */
  ok: Uint8Array
}

export function createAngles(): Angles {
  return { angle: new Float32Array(PART_COUNT), ok: new Uint8Array(PART_COUNT) }
}

/** Fills `out` from joints in screen pixels (x, y pairs) and their visibility. */
export function measure(joints: Float32Array, seen: Uint8Array, out: Angles): void {
  for (let k = 0; k < PART_COUNT; k++) {
    const { from, to } = PARTS[k]
    const ok = seen[from] && seen[to]
    out.ok[k] = ok ? 1 : 0
    if (ok) out.angle[k] = Math.atan2(joints[to * 2 + 1] - joints[from * 2 + 1], joints[to * 2] - joints[from * 2])
  }
}

function angleDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2)
  return d > Math.PI ? Math.PI * 2 - d : d
}

/**
 * How well `copy` matches `target`, 0-1: the weighted mean over the parts seen in both.
 * `perPart` gets each part's score, or -1 where it was not compared.
 */
export function match(target: Angles, copy: Angles, perPart: Float32Array | null): number {
  let sum = 0
  let weights = 0
  for (let k = 0; k < PART_COUNT; k++) {
    if (!target.ok[k] || !copy.ok[k]) {
      if (perPart) perPart[k] = -1
      continue
    }
    const { weight, full, zero } = PARTS[k]
    const d = angleDiff(target.angle[k], copy.angle[k])
    const score = d <= full ? 1 : d >= zero ? 0 : 1 - (d - full) / (zero - full)
    if (perPart) perPart[k] = score
    sum += score * weight
    weights += weight
  }
  return weights > 0 ? sum / weights : 0
}

/** Just standing: arms and legs hang down, the torso points up (screen y grows down). */
export const STANDING: Angles = (() => {
  const a = createAngles()
  for (let k = 0; k < PART_COUNT; k++) {
    a.angle[k] = k === PART_COUNT - 1 ? -Math.PI / 2 : Math.PI / 2
    a.ok[k] = 1
  }
  return a
})()

/** 0 for just standing, higher the more the pose differs from it. */
export function boldness(pose: Angles): number {
  return 1 - match(STANDING, pose, null)
}
