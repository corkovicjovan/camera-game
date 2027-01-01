import type { TrackedHand } from '../../pose/HandDetector'
import { HAND } from '../../pose/HandDetector'
import type { Gesture } from '../../pose/gestures'

/** The three hands of Rock Paper Scissors. */
export const THROWS = ['rock', 'paper', 'scissors'] as const
export type Throw = typeof THROWS[number]

/** The gesture of the hand model for each throw: a fist, an open palm, a V. */
export const THROW_GESTURE: Readonly<Record<Throw, Gesture>> = {
  rock: 'Closed_Fist', // i18n-ignore: gesture names of the model
  paper: 'Open_Palm', // i18n-ignore
  scissors: 'Victory' // i18n-ignore
}

/** The throw that a gesture shows, or null for a gesture that is no throw (thumbs up, None). */
export function throwOf(gesture: Gesture | null): Throw | null {
  return THROWS.find((t) => THROW_GESTURE[t] === gesture) ?? null
}

/** What each throw beats: rock breaks scissors, paper covers rock, scissors cut paper. */
export const BEATS: Readonly<Record<Throw, Throw>> = { rock: 'scissors', paper: 'rock', scissors: 'paper' }

/** 1 when `a` beats `b`, -1 when `b` beats `a`, 0 for a tie (the same throw). */
export function outcome(a: Throw, b: Throw): 1 | -1 | 0 {
  if (a === b) return 0
  return BEATS[a] === b ? 1 : -1
}

/** Best of 5: the first to win 3 throws wins the match. A tie is thrown again and does not count. */
export const WINS_NEEDED = 3

/**
 * Two players side by side: the hand on the left half of the screen is Blue (player 0), the
 * hand on the right half is Pink (player 1). The points are mirrored view coordinates, so the
 * left of the screen is x < 0.5, as the kids see it. The middle of the palm decides. With more
 * hands on one half, a hand that shows a throw wins over one that does not, then the surer hand.
 */
export function splitHands(hands: readonly TrackedHand[], locked?: readonly number[]): [TrackedHand | null, TrackedHand | null] {
  const seats: [TrackedHand | null, TrackedHand | null] = [null, null]
  for (const hand of hands) {
    // A track held through a missed frame has zero confidence. Do not count it as ready.
    const x = hand.landmarks[HAND.middleKnuckle].x
    if (hand.score <= 0 || (!locked && Math.abs(x - 0.5) < 0.03)) continue
    const seat = x < 0.5 ? 0 : 1
    if (locked && hand.id !== locked[seat]) continue
    const other = seats[seat]
    if (!other || rank(hand) > rank(other)) seats[seat] = hand
  }
  if (seats[0] && seats[0].id === seats[1]?.id) seats[1] = null
  return seats
}

/** A hand that shows a throw first, then by the model's score (0-1). */
function rank(hand: TrackedHand): number {
  return (throwOf(hand.gesture) ? 1 : 0) + hand.score
}
