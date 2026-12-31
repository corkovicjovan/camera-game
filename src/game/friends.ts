/*
 * Before the round of a game that friends can join: how long the start waits for them
 * (FriendWait), and which outline of the find guide belongs to which kid (matchSpots). The
 * module reads no browser API, so `node --test` can test it.
 */

/** The round starts once no new kid came for this long... */
export const FRIEND_WAIT_MS = 2000
/** ...and at the latest this long after everything else was ready, also while kids still come. */
export const FRIEND_MAX_MS = 6000

export class FriendWait {
  private most = 0
  private newAt = -Infinity
  private readySince = -1

  reset(): void {
    this.most = 0
    this.newAt = -Infinity
    this.readySince = -1
  }

  /**
   * One pose frame with `found` kids; the game has room for `places`. `ready`: nothing else (the
   * how-to line, the tutorial) holds up the start. True when the round may start. A kid that the
   * tracker loses for a moment and finds again is not a new one.
   */
  update(found: number, places: number, ready: boolean, now: number): boolean {
    if (found > this.most) {
      this.most = found
      this.newAt = now
    }
    if (found === 0 || !ready) return false
    if (this.readySince < 0) this.readySince = now
    return found >= places || now - this.newAt >= FRIEND_WAIT_MS || now - this.readySince >= FRIEND_MAX_MS
  }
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
