/**
 * The time of the round, in ms: performance.now() that stands still while the round does (a pause,
 * nobody in view, and the countdown after that). The shell stops it and passes its time to the
 * games as `now`; a game that needs the time by itself reads `playClock.now()`, never
 * performance.now(), so its deadlines and effects wait too (scripts/shell.test.mjs checks that).
 * The module reads no browser API but the clock, so `node --test` can test it.
 */
export class PlayClock {
  /** All stops of this round together, ms. */
  private lost = 0
  private stoppedAt: number | null = null
  /** Stops so far: a position from before a stop is old, see game/hitPoints. */
  stops = 0

  get stopped(): boolean {
    return this.stoppedAt !== null
  }

  /** The time of the round at `time`, a performance.now() time. */
  now(time = performance.now()): number {
    return (this.stoppedAt ?? time) - this.lost
  }

  stop(): void {
    if (this.stoppedAt !== null) return
    this.stoppedAt = performance.now()
    this.stops++
  }

  go(): void {
    if (this.stoppedAt === null) return
    this.lost += performance.now() - this.stoppedAt
    this.stoppedAt = null
  }

  /** A new round: the time is performance.now() again. */
  reset(): void {
    this.lost = 0
    this.stoppedAt = null
  }
}

export const playClock = new PlayClock()

/**
 * When the camera last saw a player. After a stop nobody is here until a new pose, and that first
 * pose is only the starting point: its reader takes over where the body is, and no move comes from it.
 */
export class Seen {
  at = -Infinity
  private stops = -1

  /** A pose at `now`; true for the first one after a stop. */
  mark(now: number): boolean {
    const first = this.stops !== playClock.stops
    this.stops = playClock.stops
    this.at = now
    return first
  }

  /** Seen since the last stop, and less than `ms` ago. */
  here(now: number, ms: number): boolean {
    return this.stops === playClock.stops && now - this.at < ms
  }
}
