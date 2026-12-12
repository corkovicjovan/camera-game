import { NeutralFace, PUFF } from '../../pose/expressions'

/** The lift of one puff, in radians of arm swing (as FlapState counts a flap): a strong flap. */
export const PUFF_LIFT = 0.9
/**
 * A puff ends when its level (pose/expressions, 1 counts) falls under this, so a puff that
 * wobbles around its threshold lifts only once.
 */
export const PUFF_OFF = 0.6

/**
 * Space Flap: Puff. Each new puff of the cheeks (or blow with round lips) is one flap, and a
 * held puff glides. The frames before the round (the countdown) are the calm face of the kid,
 * so glasses or hair over the face do not puff by themselves (pose/expressions NeutralFace).
 */
export class PuffFlap {
  readonly neutral = new NeutralFace()
  /** The cheeks are puffed now. */
  puffing = false
  private calm = true

  reset(): void {
    this.neutral.reset()
    this.puffing = false
    this.calm = true
  }

  /**
   * One frame of the face: blendshape scores, or null without a face. `playing` is false
   * before the round, while the face is the calm face. Returns the lift of a new puff, else 0.
   */
  face(scores: Readonly<Record<string, number>> | null, playing: boolean): number {
    if (!playing) {
      if (scores) this.neutral.add(scores)
      return 0
    }
    if (this.calm) {
      this.calm = false
      this.neutral.finish()
    }
    if (!scores) {
      this.puffing = false
      return 0
    }
    const level = this.neutral.moveLevel(PUFF, scores)
    if (!this.puffing && level >= 1) {
      this.puffing = true
      return PUFF_LIFT
    }
    if (this.puffing && level < PUFF_OFF) this.puffing = false
    return 0
  }
}
