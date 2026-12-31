import type { Landmark } from '../pose/PoseDetector'
import { torso } from './edgeHints.ts'

/*
 * Before a round: when it may start (StartWait), and which outline of the find guide belongs to
 * which kid (matchSpots). The module reads no browser API, so `node --test` can test it.
 */

/** A game that friends can join starts once no new kid came for this long. */
export const FRIEND_WAIT_MS = 2000
/**
 * The whole wait, for the friends and for auto fit, ends at the latest this long after the first
 * moment when the round had its players and the how-to line and the tutorial were over.
 */
export const START_MAX_MS = 6000

/** A torso under this share of the biggest one is somebody in the background; a 3-year-old beside a tall adult has about 0.53. */
const BACKGROUND = 0.45

/** One pose frame while the game looks for the players. */
export interface StartFrame {
  /** Kids in the picture (kidsFound), the fewest that the round needs, and the most that it takes. */
  readonly found: number
  readonly players: number
  readonly places: number
  /** The how-to line and the tutorial are over. */
  readonly free: boolean
  /** Auto fit has framed the players. */
  readonly settled: boolean
}

export class StartWait {
  private most = 0
  private newAt = -Infinity
  private since = -1

  reset(): void {
    this.most = 0
    this.newAt = -Infinity
    this.since = -1
  }

  /** True when the round may start. A kid that the tracker loses for a moment and finds again is not a new one. */
  update({ found, players, places, free, settled }: StartFrame, now: number): boolean {
    if (found > this.most) {
      this.most = found
      this.newAt = now
    }
    if (found < players || !free) return false
    if (this.since < 0) this.since = now
    if (now - this.since >= START_MAX_MS) return true
    return settled && (found >= places || now - this.newAt >= FRIEND_WAIT_MS)
  }
}

/**
 * The kids in the picture for the wait: a small figure in the background does not make it longer,
 * unless the round needs that player.
 */
export function kidsFound(people: readonly ({ readonly landmarks: readonly Landmark[] } | null)[], players: number): number {
  const sizes = people.flatMap((person) => (person ? [torso(person.landmarks)] : []))
  const biggest = Math.max(0, ...sizes)
  return Math.max(sizes.filter((size) => size >= biggest * BACKGROUND).length, Math.min(sizes.length, players))
}

/** How many outlines the find guide draws: every place of the round, or one per kid and an empty one for a friend. */
export function outlineCount(found: number, players: number, places: number): number {
  return places > players ? Math.min(places, Math.max(players, found + 1)) : players
}

/**
 * The spot of each kid: each spot gets one kid at most, the order from left to right stays, and
 * the kids walk the least in all. `kids` and `spots` are places across the screen, both from
 * left to right, with no more kids than spots.
 */
export function matchSpots(kids: readonly number[], spots: readonly number[]): number[] {
  // cost[s]: the least walk of the kids so far with the last one at spot s
  let cost = spots.map(() => 0)
  const from: number[][] = []
  kids.forEach((kid, k) => {
    const back: number[] = []
    let best = -1
    cost = spots.map((spot, s) => {
      if (k > 0 && s > 0 && (best < 0 || cost[s - 1] < cost[best])) best = s - 1
      back.push(best)
      const before = k === 0 ? 0 : best < 0 ? Infinity : cost[best]
      return before + Math.abs(kid - spot)
    })
    from.push(back)
  })
  const out: number[] = []
  let s = cost.indexOf(Math.min(...cost))
  for (let k = kids.length - 1; k >= 0; k--) {
    out[k] = s
    s = from[k][s]
  }
  return out
}
