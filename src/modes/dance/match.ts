import { LM, type Landmark } from '../../pose/PoseDetector'
import { SEG_COUNT, TORSO, type DancePose } from './poses'

/** Start and end landmark of each limb segment, in the order of poses.ts. */
export const SEG_JOINTS: readonly (readonly [number, number])[] = [
  [LM.leftShoulder, LM.leftElbow], [LM.leftElbow, LM.leftWrist],
  [LM.rightShoulder, LM.rightElbow], [LM.rightElbow, LM.rightWrist],
  [LM.leftHip, LM.leftKnee], [LM.leftKnee, LM.leftAnkle],
  [LM.rightHip, LM.rightKnee], [LM.rightKnee, LM.rightAnkle]
]

/** A segment counts only when the model sees both ends this well. */
const MIN_VISIBILITY = 0.5
/** Angle error (radians) that still scores full, and the error that scores nothing. Arms, then legs and torso. */
const ARM_FULL = 22 * Math.PI / 180
const ARM_ZERO = 70 * Math.PI / 180
const LEG_FULL = 28 * Math.PI / 180
const LEG_ZERO = 85 * Math.PI / 180

/**
 * Reads segment directions from landmarks and compares them with a target pose.
 * Angles ignore body size and distance from the camera.
 */
export class PoseMatcher {
  /** Measured screen angle of each segment. */
  readonly angles = new Float32Array(SEG_COUNT)
  readonly visible = new Uint8Array(SEG_COUNT)
  /** 0-1 per segment for the last compare(); 1 also for free segments. */
  readonly scores = new Float32Array(SEG_COUNT)
  hasPose = false

  /** `aspect` = camera width / height, so angles are measured in square pixels. */
  measure(landmarks: readonly Landmark[], aspect: number): void {
    for (let i = 0; i < SEG_JOINTS.length; i++) {
      const a = landmarks[SEG_JOINTS[i][0]]
      const b = landmarks[SEG_JOINTS[i][1]]
      this.visible[i] = a.visibility >= MIN_VISIBILITY && b.visibility >= MIN_VISIBILITY ? 1 : 0
      this.angles[i] = Math.atan2((b.x - a.x) * aspect, b.y - a.y)
    }
    const ls = landmarks[LM.leftShoulder]
    const rs = landmarks[LM.rightShoulder]
    const lh = landmarks[LM.leftHip]
    const rh = landmarks[LM.rightHip]
    this.visible[TORSO] = Math.min(ls.visibility, rs.visibility, lh.visibility, rh.visibility) >= MIN_VISIBILITY ? 1 : 0
    this.angles[TORSO] = Math.atan2(((ls.x + rs.x) - (lh.x + rh.x)) * 0.5 * aspect, ((ls.y + rs.y) - (lh.y + rh.y)) * 0.5)
    this.hasPose = true
  }

  /** Overall match 0-1 with the target; fills `scores`. Segments out of view do not count. */
  compare(target: DancePose): number {
    if (!this.hasPose) {
      this.scores.fill(0)
      return 0
    }
    let total = 0
    let weight = 0
    for (let i = 0; i < SEG_COUNT; i++) {
      const w = target.weights[i]
      if (w === 0) {
        this.scores[i] = 1
        continue
      }
      const arm = i < 4
      const d = Math.abs(angleDiff(this.angles[i], target.angles[i]))
      const full = arm ? ARM_FULL : LEG_FULL
      const zero = arm ? ARM_ZERO : LEG_ZERO
      const s = Math.max(0, Math.min(1, (zero - d) / (zero - full)))
      this.scores[i] = s
      if (!this.visible[i]) continue
      total += s * w
      weight += w
    }
    return weight > 0 ? total / weight : 0
  }
}

/** Shortest signed difference a - b, in (-PI, PI]. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  else if (d <= -Math.PI) d += Math.PI * 2
  return d
}
