import { atLevel, type Level } from '../../game/level'
import { GestureHold, type Gesture } from '../../pose/gestures'
import type { TrackedHand } from '../../pose/HandDetector'
import { LEVELS, type Tuning } from './levels'
import { outcome, splitHands, THROWS, throwOf, WINS_NEEDED, type Throw } from './rules'

/**
 * One match of Rock Paper Scissors, without drawing or sound, so scripts/rps.test.mjs can run
 * it. Each throw goes:
 *
 *   wait    until the hands of the players show (a hint after NO_HAND_MS)
 *   count   "Rock! Paper! Scissors!", one beat each (`beatMs` of the level)
 *   throw   from "Shoot!": each player shows a hand and holds it for `holdMs`
 *   reveal  both throws show, and who won the throw; then wait again, or the match is over
 *
 * Solo: seat 0 is the player, seat 1 the robot. The robot picks at random when the count
 * starts, before the player can show a hand, and shows its pick only when the player's throw is
 * in: it never reads the player's hand. Two players: seat 0 Blue (left), seat 1 Pink (right).
 */

export type Phase = 'wait' | 'count' | 'throw' | 'reveal' | 'over'

/** The count: "Rock", "Paper", "Scissors", "Shoot". The throw starts with the last beat. */
export const BEATS_PER_COUNT = 4
/** The wait shows the hands at least this long before a new count. */
export const WAIT_MIN_MS = 700
/** At 5 hand frames/s a missed frame puts 400 ms between pairs. Pause the beat on a miss,
 *  but allow the same two hands to return on the next frame, with a little scheduling slack. */
const PAIR_GRACE_MS = 450
/** Without the hands this long in the wait, the game asks for them. */
export const NO_HAND_MS = 1500
/** The throws and who won show this long. */
export const REVEAL_MS = 2400

export interface RpsEvents {
  /** A beat of the count: 0 "Rock" to 3 "Shoot". */
  beat(beat: number): void
  /** These seats show no hand (in the wait, or when the throw time ran out). */
  showHand(seats: readonly number[]): void
  /** These seats show a hand, but no rock, paper or scissors, when the throw time ran out. */
  noThrow(seats: readonly number[]): void
  /** A player's throw is in. */
  locked(seat: number, pick: Throw): void
  /** Both throws are in: the winning seat, or -1 for a tie. */
  result(winner: number): void
}

export class RpsState {
  phase: Phase = 'wait'
  /** Game time in ms, from the start of the match. */
  clock = 0
  phaseAt = 0
  /** Throws won in this match, per seat. */
  readonly wins: [number, number] = [0, 0]
  ties = 0
  /** The throw of each seat, once it is in; the robot's shows at the reveal. */
  readonly picks: [Throw | null, Throw | null] = [null, null]
  /** What each seat shows now (a throw, or null), and whether its hand is in the picture. */
  readonly live: [Throw | null, Throw | null] = [null, null]
  readonly seen: [boolean, boolean] = [false, false]
  /** Seats the game asks to show a hand now; empty when nobody is missing. */
  missing: readonly number[] = []
  /** The winning seat of the last throw, -1 for a tie. */
  lastWinner = -1
  /** Solo: matches won against the robot in a row. A lost match sets it to 0; reset() keeps it. */
  streak = 0
  tuning: Tuning = atLevel(LEVELS, 1)
  private readonly handIds = [-1, -1]
  private lastFrameAt = -Infinity
  private lastPairAt = -Infinity
  private beatsDone = 0
  private robotPick: Throw = 'rock'
  private asked = false
  private readonly holds = [new GestureHold<Throw>(), new GestureHold<Throw>()]

  constructor(
    readonly solo: boolean,
    private readonly events: RpsEvents,
    private readonly random: () => number = Math.random
  ) {}

  /** The seats with a player's hand: only seat 0 alone, both with two players. */
  get seats(): readonly number[] {
    return this.solo ? [0] : [0, 1]
  }

  /** The winning seat of the match, or -1 while it runs. */
  get winner(): number {
    return this.wins[0] >= WINS_NEEDED ? 0 : this.wins[1] >= WINS_NEEDED ? 1 : -1
  }

  reset(level: Level): void {
    this.tuning = atLevel(LEVELS, level)
    this.wins[0] = this.wins[1] = 0
    this.ties = 0
    this.clock = 0
    this.lastWinner = -1
    this.enter('wait')
  }

  /** Pick one hand per half in the wait. A different hand cannot finish its throw. */
  onDuelHands(hands: readonly TrackedHand[]): void {
    const choosing = this.phase === 'wait'
    const [blue, pink] = splitHands(hands, choosing ? undefined : this.handIds)
    if (choosing && blue && pink) {
      this.handIds[0] = blue.id
      this.handIds[1] = pink.id
    }
    this.onHands([blue?.gesture ?? null, pink?.gesture ?? null])
  }

  /**
   * The gesture of each seat in this frame, or null when the seat shows no hand. Solo uses
   * seat 0 only.
   */
  onHands(gestures: readonly [Gesture | null, Gesture | null]): void {
    this.lastFrameAt = this.clock
    for (const seat of [0, 1]) {
      this.seen[seat] = gestures[seat] !== null
      this.live[seat] = throwOf(gestures[seat])
    }
    if (this.seen[0] && this.seen[1]) this.lastPairAt = this.clock
    if (this.phase !== 'throw') return
    for (const seat of this.seats) {
      if (this.picks[seat]) continue
      const held = this.holds[seat].update(this.live[seat], this.clock)
      const pick = this.holds[seat].held
      if (pick && this.live[seat] === pick && held >= this.tuning.holdMs) {
        this.picks[seat] = pick
        this.events.locked(seat, pick)
      }
    }
    if (this.seats.every((seat) => this.picks[seat])) this.reveal()
  }

  /** Game time; `dt` in ms. */
  update(dt: number): void {
    this.clock += dt
    if (!this.solo) {
      if (this.clock - this.lastFrameAt > PAIR_GRACE_MS) {
        this.seen.fill(false)
        for (const hold of this.holds) hold.reset()
      }
      if (this.phase === 'count' && this.clock - this.lastPairAt > PAIR_GRACE_MS) this.enter('wait')
    }
    const t = this.clock - this.phaseAt
    switch (this.phase) {
      case 'wait': {
        const missing = this.seats.filter((seat) => !this.seen[seat])
        if (missing.length === 0) {
          this.missing = []
          if (t >= WAIT_MIN_MS) this.enter('count')
        } else if (t >= NO_HAND_MS) {
          this.missing = missing
          // Once per wait; the voice repeats it on its own clock
          if (!this.asked) this.events.showHand(missing)
          this.asked = true
        }
        break
      }
      case 'count': {
        // A missed frame can delay a beat, but never call Shoot with a missing hand.
        if (!this.solo && !this.seen.every(Boolean)) {
          this.phaseAt += dt
          break
        }
        const beat = Math.floor(t / this.tuning.beatMs)
        while (this.beatsDone <= Math.min(beat, BEATS_PER_COUNT - 1)) this.events.beat(this.beatsDone++)
        if (this.beatsDone === BEATS_PER_COUNT) this.enter('throw')
        break
      }
      case 'throw':
        if (t >= this.tuning.throwMs) this.timeUp()
        break
      case 'reveal':
        if (t >= REVEAL_MS) this.enter(this.winner >= 0 ? 'over' : 'wait')
        break
      case 'over':
        break
    }
  }

  private enter(phase: Phase): void {
    this.phase = phase
    this.phaseAt = this.clock
    if (phase === 'wait') {
      this.picks.fill(null)
      this.live.fill(null)
      this.seen.fill(false)
      this.handIds.fill(-1)
      this.lastFrameAt = -Infinity
      this.lastPairAt = -Infinity
      this.asked = false
      this.missing = []
    } else if (phase === 'count') {
      this.beatsDone = 0
      // The robot picks now, before the player's hand can show a throw
      this.robotPick = THROWS[Math.min(THROWS.length - 1, Math.floor(this.random() * THROWS.length))]
    } else if (phase === 'throw') {
      for (const hold of this.holds) hold.reset()
    } else if (phase === 'over' && this.solo) {
      this.streak = this.winner === 0 ? this.streak + 1 : 0
    }
  }

  /** The throw time ran out before every player's throw was in: no score, ask and count again. */
  private timeUp(): void {
    const late = this.seats.filter((seat) => !this.picks[seat])
    const noHand = late.filter((seat) => !this.seen[seat])
    const noThrow = late.filter((seat) => this.seen[seat])
    this.enter('wait')
    if (noHand.length > 0) {
      this.missing = noHand
      this.asked = true
      this.events.showHand(noHand)
    } else {
      this.events.noThrow(noThrow)
    }
  }

  private reveal(): void {
    if (this.solo) this.picks[1] = this.robotPick
    const [a, b] = this.picks as [Throw, Throw]
    const won = outcome(a, b)
    this.lastWinner = won === 1 ? 0 : won === -1 ? 1 : -1
    if (this.lastWinner >= 0) this.wins[this.lastWinner]++
    else this.ties++
    this.enter('reveal')
    this.events.result(this.lastWinner)
  }
}
