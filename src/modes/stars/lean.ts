import type { Landmark } from '../../pose/PoseDetector'
import { LM } from '../../pose/PoseDetector'

/*
 * Seated play: a kid in a chair cannot step, so the catcher follows a side lean of the
 * shoulders instead. The lean is the shoulder middle against a rest point: the hip middle
 * while the hips are in view (they stay put on the chair), else a slow average of the
 * shoulder middle (the hips of a seated kid are often below the view).
 */

/** A lean of this many torso lengths moves the catcher from the middle to an edge. */
const EDGE_LEAN = 0.6
/** Hips count as seen above this visibility. */
const SEEN = 0.5
/** Without the hips, the rest point follows the shoulders this slowly (time constant, ms). */
const REST_MS = 3000
/** A torso is about this many shoulder widths long, for when the hips are out of view. */
const TORSO_PER_SHOULDERS = 1.4

export class SeatedLean {
  private rest = NaN
  private torso = NaN
  private last = 0

  /**
   * Where the catcher goes, 0-1 of the play width, for the points of one pose frame.
   * `aspect` is the camera width / height, to measure x and y in the same unit.
   */
  update(lm: readonly Landmark[], aspect: number, now: number): number {
    const shoulders = (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2
    const shouldersY = (lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2
    const hipsSeen = lm[LM.leftHip].visibility > SEEN && lm[LM.rightHip].visibility > SEEN
    const dt = Math.min(Math.max(now - this.last, 0), 200)
    this.last = now
    if (hipsSeen) {
      const hips = (lm[LM.leftHip].x + lm[LM.rightHip].x) / 2
      const hipsY = (lm[LM.leftHip].y + lm[LM.rightHip].y) / 2
      this.rest = hips
      this.torso = Math.hypot((shoulders - hips) * aspect, shouldersY - hipsY)
    } else {
      const width = Math.abs(lm[LM.leftShoulder].x - lm[LM.rightShoulder].x) * aspect
      this.torso = width * TORSO_PER_SHOULDERS
      if (Number.isNaN(this.rest)) this.rest = shoulders
      else this.rest += (shoulders - this.rest) * (1 - Math.exp(-dt / REST_MS))
    }
    if (!(this.torso > 0)) return 0.5
    const lean = ((shoulders - this.rest) * aspect) / this.torso
    return Math.max(0, Math.min(1, 0.5 + (0.5 * lean) / EDGE_LEAN))
  }
}
