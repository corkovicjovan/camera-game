import type { Landmark } from './PoseDetector'
import type { Gesture } from './gestures'
import { HAND_SHAPE, Tracker } from './tracking'

/** MediaPipe hand landmark indices: the wrist, then 4 points per finger from the palm out. */
export const HAND = {
  wrist: 0,
  thumbBase: 1,
  thumbKnuckle: 2,
  thumbTip: 4,
  indexKnuckle: 5,
  indexTip: 8,
  middleKnuckle: 9,
  middleTip: 12,
  ringKnuckle: 13,
  ringTip: 16,
  pinkyKnuckle: 17,
  pinkyTip: 20
} as const

export const HAND_POINT_COUNT = 21

/** One hand, in the same mirrored, normalized view coordinates as the body landmarks. */
export interface TrackedHand {
  /** Same number for the same hand from frame to frame; a new number means a new hand. */
  id: number
  /** HAND_POINT_COUNT points, see HAND; lightly smoothed. `visibility` is always 1. */
  landmarks: readonly Landmark[]
  /** The player's own hand: 'Right' is the right hand, which is on the right of the mirrored screen. */
  handedness: 'Left' | 'Right'
  /** 0-1, how sure the model is that this is a hand. */
  score: number
  /**
   * The gesture of the hand in this frame (pose/gestures). `None` when the model is not sure
   * (MIN_GESTURE_SCORE), and in a frame where the model missed the hand.
   */
  gesture: Gesture
}

/** A hand the model found in one frame, before tracking. */
export interface RawHand {
  points: Landmark[]
  handedness: 'Left' | 'Right'
  score: number
  gesture: Gesture
}

/** How long a hand stays after the model misses it, so one bad frame does not drop a puppet. */
const HOLD_MS = 250

/**
 * Keeps each hand's id across frames (matched by palm position, like people), smooths
 * its points, and steadies the left/right guess, which can flip for a frame.
 */
export class HandFrameBuilder {
  private readonly tracker: Tracker
  /** Per hand id: -1 sure it is a left hand ... 1 sure it is a right hand. */
  private readonly sides = new Map<number, number>()

  constructor(smooth: boolean, holdMs: number = HOLD_MS) {
    this.tracker = new Tracker(smooth, holdMs, HAND_SHAPE)
  }

  build(hands: readonly RawHand[], timestamp: number): TrackedHand[] {
    const { tracks, seen } = this.tracker
    this.tracker.update(hands.map(h => h.points), timestamp)
    const out: TrackedHand[] = []
    for (const track of tracks) {
      // A seen track holds the very array the detection came in
      const hand = seen.has(track) ? hands.find(h => h.points === track.raw) : undefined
      let side = this.sides.get(track.id) ?? 0
      if (hand) side += ((hand.handedness === 'Right' ? 1 : -1) - side) * 0.4 * hand.score
      this.sides.set(track.id, side)
      out.push({
        id: track.id,
        landmarks: track.points,
        handedness: side >= 0 ? 'Right' : 'Left', // i18n-ignore: a hand side, not text
        score: hand?.score ?? 0,
        gesture: hand?.gesture ?? 'None' // i18n-ignore: a gesture name
      })
    }
    for (const id of this.sides.keys()) {
      if (!tracks.some(t => t.id === id)) this.sides.delete(id)
    }
    return out
  }
}
