/**
 * The hand gestures of the MediaPipe gesture model (GestureRecognizer.ts), and a hold timer for a
 * gesture that must stay for a moment, such as a thumbs up on a button or a rock on "Shoot!".
 * No imports, so `node --test` can load this file as it is (scripts/rps.test.mjs).
 * i18n-ignore-file: the gesture names are names of the model, never shown.
 */

/** The canned gestures of the model. `None`: a hand, but no gesture the model knows. */
export const GESTURES = [
  'None', 'Closed_Fist', 'Open_Palm', 'Pointing_Up', 'Thumb_Down', 'Thumb_Up', 'Victory', 'ILoveYou'
] as const

export type Gesture = typeof GESTURES[number]

/** A gesture counts from this model score; a lower score gives `None`. */
export const MIN_GESTURE_SCORE = 0.5

/** A thumbs up held this long presses the "yes" button of a panel (game/HandsFree.ts). */
export const THUMB_UP_MS = 500

/**
 * A hold survives a gap this long without the gesture: the model can miss a hand, or give
 * `None` for one frame while the fingers move.
 */
export const GAP_MS = 150

/** How long one value (a gesture, a throw) is shown without a break. */
export class GestureHold<T extends string> {
  private value: T | null = null
  private since = -1
  private lastSeen = -Infinity

  constructor(private readonly gapMs: number = GAP_MS) {}

  /** The value held now, or null. */
  get held(): T | null {
    return this.value
  }

  /**
   * One reading: the value seen in this frame, or null when none shows. Returns how long the
   * held value shows, in ms: 0 when it starts now, -1 when no value is held. A null reading
   * keeps the hold for up to `gapMs`; another value starts a new hold.
   */
  update(value: T | null, now: number): number {
    if (value === null) {
      if (this.value !== null && now - this.lastSeen <= this.gapMs) return now - this.since
      this.reset()
      return -1
    }
    if (value !== this.value) {
      this.value = value
      this.since = now
    }
    this.lastSeen = now
    return now - this.since
  }

  reset(): void {
    this.value = null
    this.since = -1
    this.lastSeen = -Infinity
  }
}
