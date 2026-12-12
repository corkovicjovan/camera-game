import type { ViewPoint } from '../../pose/objects'
import type { ToyAim } from '../../segmentation/toyMask'

/*
 * The steps of Toy Hero, without the screen: wait for a toy held up high, count "Hold still:
 * 3, 2, 1" while it stays put, cut it out once, then the "Wow!" moment. A grown-up can tap
 * the toy on the screen instead.
 */

/**
 * 'aim': waits for a raised hand. 'hold': counts 3, 2, 1. 'cut': the model runs. 'wow': shows
 * the toy. 'miss': the model found no toy; the kid tries again.
 */
export type ToyPhase = 'aim' | 'hold' | 'cut' | 'wow' | 'miss'

export interface ToyEvents {
  /** The hold count shows this number: 3, then 2, then 1; 3 again when the count starts over. */
  count(n: number): void
  /** Ask for the toy up high: at the start, and again while nobody holds one up. */
  raise(): void
  /** Time to cut, at this aim. Call `cutDone` with the result. */
  cut(aim: ToyAim): void
  wow(): void
  miss(): void
}

/** The hold count: 3 numbers of 1 s. */
export const COUNT_MS = 1000
const COUNTS = 3
/** The toy may move this far (part of the view) during the count; more starts the count over. */
const STEADY = 0.07
/** No raised hand for this long ends the count. */
const LOST_MS = 600
/** The cut starts this long after the count, so the screen shows the magic before the model runs. */
const CUT_DELAY_MS = 120
/** The "Wow!" moment, before the panel with "Keep it". */
export const WOW_MS = 2800
/** How long "No toy" shows before the kid can try again. */
const MISS_MS = 2500
/** The voice asks for the toy again after this long. */
const RAISE_REPEAT_MS = 8000

export class ToyState<T> {
  phase: ToyPhase = 'aim'
  /** When the phase started, ms. */
  phaseAt = 0
  /** Where the toy is: the last aim of the count. */
  aim: ToyAim | null = null
  /** The number of the hold count that shows. */
  count = COUNTS
  /** The toy of this round, from the cut. */
  toy: T | null = null
  private holdPoint: ViewPoint = { x: 0, y: 0 }
  private seenAt = 0
  private raisedAt = -Infinity
  private cutStarted = false
  /** A grown-up tapped the toy: the pose does not move the aim. */
  private tapped = false

  constructor(private readonly events: ToyEvents) {}

  reset(now: number): void {
    this.phase = 'aim'
    this.phaseAt = now
    this.aim = null
    this.toy = null
    this.tapped = false
    this.raisedAt = -Infinity
  }

  /** The aim of this pose frame (segmentation/toyMask `toyAim`); null without a raised hand. */
  see(aim: ToyAim | null, now: number): void {
    if (!aim || this.tapped || (this.phase !== 'aim' && this.phase !== 'hold')) return
    this.seenAt = now
    const moved = Math.hypot(aim.point.x - this.holdPoint.x, aim.point.y - this.holdPoint.y)
    if (this.phase === 'aim' || moved > STEADY) this.hold(aim, now)
    else this.aim = aim
  }

  /** A grown-up tapped the toy on the screen (view point): the count runs there, and nothing is trimmed. */
  tap(point: ViewPoint, now: number): void {
    if (this.phase !== 'aim' && this.phase !== 'hold') return
    this.tapped = true
    this.hold({ point, wrist: null, up: { x: 0, y: -1 } }, now)
  }

  private hold(aim: ToyAim, now: number): void {
    this.aim = aim
    this.holdPoint = aim.point
    this.phase = 'hold'
    this.phaseAt = now
    this.seenAt = now
    this.count = COUNTS
    this.events.count(COUNTS)
  }

  /** One game step. True when the "Wow!" moment is over: the round ends with the toy. */
  update(now: number): boolean {
    const elapsed = now - this.phaseAt
    switch (this.phase) {
      case 'aim':
        if (now - this.raisedAt >= RAISE_REPEAT_MS) {
          this.raisedAt = now
          this.events.raise()
        }
        return false
      case 'hold': {
        // The hand went down, or the kid left the picture (no pose frames then)
        if (!this.tapped && now - this.seenAt > LOST_MS) {
          this.phase = 'aim'
          this.phaseAt = now
          this.raisedAt = -Infinity
          return false
        }
        if (elapsed >= COUNTS * COUNT_MS) {
          this.phase = 'cut'
          this.phaseAt = now
          this.cutStarted = false
          return false
        }
        const count = COUNTS - Math.floor(elapsed / COUNT_MS)
        if (count !== this.count) {
          this.count = count
          this.events.count(count)
        }
        return false
      }
      case 'cut':
        if (!this.cutStarted && elapsed >= CUT_DELAY_MS && this.aim) {
          this.cutStarted = true
          this.events.cut(this.aim)
        }
        return false
      case 'wow':
        return elapsed >= WOW_MS
      case 'miss':
        if (elapsed >= MISS_MS) {
          this.phase = 'aim'
          this.phaseAt = now
          // The miss line already asked to try again
          this.raisedAt = now
        }
        return false
    }
  }

  /** The cut is back: the toy, or null when the model found none. */
  cutDone(toy: T | null, now: number): void {
    if (this.phase !== 'cut') return
    this.toy = toy
    this.tapped = false
    this.phase = toy ? 'wow' : 'miss'
    this.phaseAt = now
    if (toy) this.events.wow()
    else this.events.miss()
  }
}
