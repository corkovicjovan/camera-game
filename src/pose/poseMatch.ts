import { angleDiff } from '../game/math'
import { LM, MIN_VISIBILITY, type Landmark } from './PoseDetector'

/*
 * Pose matching by body part angles, for Dance Party and Copy Cat. Each part (upper arm,
 * forearm, thigh, shin, torso) is a line between two joints. Its angle on screen does not
 * change with body size or distance to the camera, so a small kid can copy a tall kid.
 */

export const L_UPPER = 0
export const L_FORE = 1
export const R_UPPER = 2
export const R_FORE = 3
export const L_THIGH = 4
export const L_SHIN = 5
export const R_THIGH = 6
export const R_SHIN = 7
/** Hip middle to shoulder middle. */
export const TORSO = 8
export const PART_COUNT = 9

/** Start and end landmark of each limb part, in part order (the torso is not a limb). */
export const LIMB_JOINTS: readonly (readonly [number, number])[] = [
  [LM.leftShoulder, LM.leftElbow], [LM.leftElbow, LM.leftWrist],
  [LM.rightShoulder, LM.rightElbow], [LM.rightElbow, LM.rightWrist],
  [LM.leftHip, LM.leftKnee], [LM.leftKnee, LM.leftAnkle],
  [LM.rightHip, LM.rightKnee], [LM.rightKnee, LM.rightAnkle]
]

/** Angle difference in radians that still counts as a full match, and the difference that counts as none. */
export interface Tolerance {
  full: number
  zero: number
}

/**
 * The part angles of one pose, in radians on screen with square units: 0 points straight
 * down, PI / 2 points to the right of the screen.
 */
export class PoseAngles {
  readonly angle = new Float32Array(PART_COUNT)
  /** 1 where the camera saw both ends of the part. */
  readonly ok = new Uint8Array(PART_COUNT)

  /** From landmarks; `aspect` (camera width / height) makes the units square. */
  measure(landmarks: readonly Landmark[], aspect: number): void {
    const seen = (i: number) => landmarks[i].visibility >= MIN_VISIBILITY
    for (let i = 0; i < LIMB_JOINTS.length; i++) {
      const [from, to] = LIMB_JOINTS[i]
      this.ok[i] = seen(from) && seen(to) ? 1 : 0
      this.angle[i] = Math.atan2((landmarks[to].x - landmarks[from].x) * aspect, landmarks[to].y - landmarks[from].y)
    }
    const ls = landmarks[LM.leftShoulder], rs = landmarks[LM.rightShoulder]
    const lh = landmarks[LM.leftHip], rh = landmarks[LM.rightHip]
    this.ok[TORSO] = seen(LM.leftShoulder) && seen(LM.rightShoulder) && seen(LM.leftHip) && seen(LM.rightHip) ? 1 : 0
    this.angle[TORSO] = Math.atan2(((ls.x + rs.x) - (lh.x + rh.x)) * 0.5 * aspect, ((ls.y + rs.y) - (lh.y + rh.y)) * 0.5)
  }

  /** From joints in screen pixels: x, y pairs by landmark index, and 1 where each joint was seen. */
  measurePixels(xy: ArrayLike<number>, seen: ArrayLike<number>): void {
    const x = (i: number) => xy[i * 2]
    const y = (i: number) => xy[i * 2 + 1]
    for (let i = 0; i < LIMB_JOINTS.length; i++) {
      const [from, to] = LIMB_JOINTS[i]
      this.ok[i] = seen[from] && seen[to] ? 1 : 0
      this.angle[i] = Math.atan2(x(to) - x(from), y(to) - y(from))
    }
    const { leftShoulder: ls, rightShoulder: rs, leftHip: lh, rightHip: rh } = LM
    this.ok[TORSO] = seen[ls] && seen[rs] && seen[lh] && seen[rh] ? 1 : 0
    this.angle[TORSO] = Math.atan2((x(ls) + x(rs) - x(lh) - x(rh)) / 2, (y(ls) + y(rs) - y(lh) - y(rh)) / 2)
  }

  copy(from: PoseAngles): void {
    this.angle.set(from.angle)
    this.ok.set(from.ok)
  }
}

/**
 * How well `pose` matches the target angles, 0-1: the weighted mean of the part scores. A part
 * scores 1 within its `full` tolerance and 0 from its `zero` tolerance. Parts with weight 0 are
 * free; parts the camera did not see in `pose` (or in the target, when `targetOk` is given) do
 * not count. `scores` gets each part's score: 1 for a free part, -1 for a part not seen.
 */
export function matchPose(
  target: ArrayLike<number>,
  targetOk: ArrayLike<number> | null,
  pose: PoseAngles,
  weights: ArrayLike<number>,
  tolerance: readonly Tolerance[],
  scores: Float32Array | null
): number {
  let sum = 0
  let total = 0
  for (let i = 0; i < PART_COUNT; i++) {
    const w = weights[i]
    if (w === 0) {
      if (scores) scores[i] = 1
      continue
    }
    if (!pose.ok[i] || (targetOk && !targetOk[i])) {
      if (scores) scores[i] = -1
      continue
    }
    const d = Math.abs(angleDiff(target[i], pose.angle[i]))
    const { full, zero } = tolerance[i]
    const s = d <= full ? 1 : d >= zero ? 0 : 1 - (d - full) / (zero - full)
    if (scores) scores[i] = s
    sum += s * w
    total += w
  }
  return total > 0 ? sum / total : 0
}
