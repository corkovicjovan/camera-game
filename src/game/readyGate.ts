/**
 * The wait before the hands can press a button on the game-over panel. Kids who still flap,
 * jump or cheer with their arms up when the round ends must not start the next round at once.
 *
 * The gate opens when both are true:
 * - LOCK_MS passed since the panel opened.
 * - The hands were down (no wrist above its shoulder) for DOWN_MS without a break. A child who
 *   still flaps lowers the arms only for a moment, so one flap does not open the gate.
 *
 * Until then "hands up" and the hand cursor press nothing. A tap or a key still works.
 *
 * After that, "hands up" still needs a clear, held gesture (HandsUpHold): both hands straight
 * up over the head, held still for HANDS_UP_MS. Arms that flap slowly at the sides also lift
 * the wrists above the nose for seconds, so "wrists above the nose" alone started new rounds.
 */

/** "Hands up" and the hand cursor wait this long after the game-over panel opens. */
export const LOCK_MS = 2500
/** Then the hands must stay down this long, without a break. */
export const DOWN_MS = 700

/** "Hands up" presses its button after both hands are up and still for this long. */
export const HANDS_UP_MS = 1500
/** Hands up: both wrists at least this far above the nose, in shoulder widths (over the head). */
export const OVER_HEAD = 0.4
/**
 * Hands up: both wrists at most this far to the side of the middle of the shoulders, in
 * shoulder widths. Arms that point up keep the hands about over the shoulders (0.5); arms
 * that flap at the sides go out further.
 */
export const OVER_WIDTH = 1.1
/**
 * While the hands are up, each wrist may move this far from where it was at the start of the
 * hold, in shoulder widths. A wrist that moves further (a flap, a wave) starts the hold again.
 */
export const HOLD_DRIFT = 0.5

/** A wrist in shoulder widths from the middle of the shoulders; y grows downward. */
export interface Point {
  x: number
  y: number
}

/**
 * Both wrists of one person over the head: above the nose by OVER_HEAD, and not further than
 * OVER_WIDTH to the side. `noseY` is in the units of the points.
 */
export function overHead(left: Point, right: Point, noseY: number): boolean {
  const top = noseY - OVER_HEAD
  return left.y <= top && right.y <= top && Math.abs(left.x) <= OVER_WIDTH && Math.abs(right.x) <= OVER_WIDTH
}

/** How long both hands are held up and still. */
export class HandsUpHold {
  private since = -1
  private readonly start: [Point, Point] = [{ x: 0, y: 0 }, { x: 0, y: 0 }]

  /**
   * One reading: the two wrists of a person with both hands over the head, or null. Returns the
   * time the hands are up without a break and without a move over HOLD_DRIFT, in ms; 0 when the
   * hold starts (again) now, -1 while the hands are not up.
   */
  update(hands: readonly [Point, Point] | null, now: number): number {
    if (!hands) {
      this.since = -1
      return -1
    }
    const [a, b] = this.start
    const drift = Math.max(Math.hypot(hands[0].x - a.x, hands[0].y - a.y), Math.hypot(hands[1].x - b.x, hands[1].y - b.y))
    if (this.since < 0 || drift > HOLD_DRIFT) {
      this.since = now
      this.start[0].x = hands[0].x
      this.start[0].y = hands[0].y
      this.start[1].x = hands[1].x
      this.start[1].y = hands[1].y
    }
    return now - this.since
  }

  reset(): void {
    this.since = -1
  }
}

export type GateState = 'locked' | 'lower' | 'ready'

export class ReadyGate {
  private from = 0
  private downSince = -1
  private open = true

  /** Closes the gate at `now` (the game-over panel opens). */
  close(now: number): void {
    this.from = now
    this.downSince = -1
    this.open = false
  }

  /** Opens the gate at once (another panel, or the hands-free buttons turn off). */
  clear(): void {
    this.open = true
  }

  get isOpen(): boolean {
    return this.open
  }

  /**
   * One reading of the hands. `locked`: the time did not pass yet; `lower`: the time passed,
   * but the hands did not stay down long enough yet; `ready`: the hands can press buttons.
   */
  update(handsDown: boolean, now: number): GateState {
    if (this.open) return 'ready'
    if (!handsDown) this.downSince = -1
    else if (this.downSince < 0) this.downSince = now
    if (now - this.from < LOCK_MS) return 'locked'
    if (this.downSince >= 0 && now - this.downSince >= DOWN_MS) {
      this.open = true
      return 'ready'
    }
    return 'lower'
  }
}
