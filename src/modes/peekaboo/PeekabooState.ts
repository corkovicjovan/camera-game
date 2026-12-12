import { atLevel, type Level } from '../../game/level'
import { LEVELS, type Tuning } from './levels'
import type { Signal } from './rules'

/** Kids who can play: one, or two who take turns. */
export const SEATS = 2
/** Ms the face must show before the chick finds the kid, so one lucky frame does not count. */
export const SHOW_MS = 150
/**
 * Ms the hands must stay away from the face, also when the face model finds no face (bad
 * light, a turned head), before the chick finds the kid anyway.
 */
export const OPEN_MS = 700
/** No camera frame for this long: the kid walked out of the picture. */
export const GAP_MS = 500
/** Ms the chick laughs and the surprise shows after a peekaboo. */
export const FOUND_MS = 2600
/** The kid whose turn it is stays away this long: the other kid gets the turn. */
export const SWITCH_MS = 1500
/** Ms from the start of a turn to the first "Hide your face!", and between repeats. */
export const ASK_DELAY_MS = 1200
export const ASK_MS = 7000

/**
 * - 'peek': the chick sees the kid whose turn it is and waits for them to hide.
 * - 'lost': the kid hides; the chick looks around for them.
 * - 'found': the kid peeked out: the chick laughs and a surprise pops up.
 * - 'done': the game has its peekaboos.
 */
export type Phase = 'peek' | 'lost' | 'found' | 'done'

export interface PeekabooEvents {
  /** Asks kid `seat` to hide. `named`: two kids play, so say whose turn it is. */
  ask(seat: number, named: boolean): void
  /** Kid `seat` hides; the chick looks for them. */
  lost(seat: number, named: boolean): void
  /** Kid `seat` peeked out: one more peekaboo. */
  found(seat: number): void
}

/**
 * The rules of Peekaboo, without drawing or sound, so `node --test` can test them
 * (scripts/peekaboo.test.mjs). `observe` takes what the camera sees of each kid in a frame,
 * `update` moves the game on; both get the time in ms. Nothing here can be lost or missed:
 * each peekaboo counts, and the game ends when it has its goal.
 */
export class PeekabooState {
  phase: Phase = 'peek'
  /** The kid the chick plays with now: 0 Blue, 1 Pink. */
  turn = 0
  /** Peekaboos in this game, all kids together, and per kid. */
  count = 0
  readonly counts: number[] = Array(SEATS).fill(0)
  /** What the camera saw of each kid in the last frame. */
  readonly signals: Signal[] = Array(SEATS).fill('away')
  /** The time the current phase started. */
  phaseAt = 0
  private tuning: Tuning = atLevel(LEVELS, 1)
  /** Since when each kid shows the signal in `signals`. */
  private readonly since: number[] = Array(SEATS).fill(0)
  /** When the camera last saw each kid. */
  private readonly seenAt: number[] = Array(SEATS).fill(-Infinity)
  private lastFrameAt = -Infinity
  private nextAskAt = 0

  constructor(private readonly events: PeekabooEvents) {}

  get goal(): number {
    return this.tuning.goal
  }

  /** Hands at the face that count as hiding, at this level. */
  get hands(): number {
    return this.tuning.hands
  }

  /** Two kids play: the camera saw both a moment ago. */
  twoKids(now: number): boolean {
    return this.seenAt.every((at) => now - at <= SWITCH_MS)
  }

  reset(level: Level, now: number): void {
    this.tuning = atLevel(LEVELS, level)
    this.count = 0
    this.counts.fill(0)
    this.signals.fill('away')
    this.since.fill(now)
    this.seenAt.fill(-Infinity)
    this.lastFrameAt = -Infinity
    this.turn = 0
    this.enter('peek', now)
  }

  /** What the camera sees of each kid in one frame, by seat. */
  observe(signals: readonly Signal[], now: number): void {
    this.lastFrameAt = now
    for (let seat = 0; seat < SEATS; seat++) {
      const signal = signals[seat] ?? 'away'
      if (signal !== 'away') this.seenAt[seat] = now
      this.set(seat, signal, now)
    }
  }

  update(now: number): void {
    if (this.phase === 'done') return
    // No frames: the kids walked out of the picture (the shell sends no frames then)
    if (now - this.lastFrameAt > GAP_MS) for (let seat = 0; seat < SEATS; seat++) this.set(seat, 'away', now)
    const turn = this.turn
    if (this.phase !== 'found' && this.signals[turn] === 'away' && now - this.seenAt[turn] > SWITCH_MS) {
      const other = this.seenAt.findIndex((at, seat) => seat !== turn && now - at <= SWITCH_MS)
      if (other >= 0) {
        this.turn = other
        this.enter('peek', now)
        return
      }
    }
    switch (this.phase) {
      case 'peek':
        if (this.held('hidden', now) >= this.tuning.hideMs) {
          this.enter('lost', now)
          this.events.lost(turn, this.twoKids(now))
        } else if (now >= this.nextAskAt && this.signals[turn] !== 'away') {
          this.nextAskAt = now + ASK_MS
          this.events.ask(turn, this.twoKids(now))
        }
        break
      case 'lost':
        // A kid who walks out while hidden is not hiding: no peekaboo
        if (this.signals[turn] === 'away') this.enter('peek', now)
        else if (this.held('face', now) >= SHOW_MS || this.held('open', now) >= OPEN_MS) {
          this.count++
          this.counts[turn]++
          this.enter('found', now)
          this.events.found(turn)
        }
        break
      case 'found':
        if (now - this.phaseAt < FOUND_MS) break
        if (this.count >= this.tuning.goal) {
          this.phase = 'done'
          break
        }
        this.turn = this.nextTurn(now)
        this.enter('peek', now)
        break
    }
  }

  /** The next kid in view after the one whose turn it was; the same kid when alone. */
  private nextTurn(now: number): number {
    for (let step = 1; step <= SEATS; step++) {
      const seat = (this.turn + step) % SEATS
      if (now - this.seenAt[seat] <= SWITCH_MS) return seat
    }
    return this.turn
  }

  /** Ms the kid whose turn it is shows `signal` without a break; 0 when they show another. */
  private held(signal: Signal, now: number): number {
    return this.signals[this.turn] === signal ? now - this.since[this.turn] : 0
  }

  private set(seat: number, signal: Signal, now: number): void {
    if (this.signals[seat] === signal) return
    this.signals[seat] = signal
    this.since[seat] = now
  }

  private enter(phase: Phase, now: number): void {
    this.phase = phase
    this.phaseAt = now
    if (phase === 'peek') this.nextAskAt = now + ASK_DELAY_MS
  }
}
