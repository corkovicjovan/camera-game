import { atLevel, type Level } from '../../game/level'
import { NeutralFace } from '../../pose/expressions'
import { LEVELS, type Tuning } from './levels'
import { EASY_MOVES, MOVES, type MoveId } from './moves'

/** Kids who can play: one, or two at the same time. */
export const SEATS = 2
/** Ms of the calm face at the start of a game: the neutral face of each kid (pose/expressions). */
export const CALM_MS = 2500
/** A face that drops under its threshold for up to this long still holds (a blink, a missed frame). */
export const GRACE_MS = 200
/** Not seen for this long: the kid walked out and does not hold up the game. */
export const GAP_MS = 600
/** Ms of cheering after each kid in view made the face. */
export const CHEER_MS = 1600
/** Ms between "Open your mouth wide!" and the same ask again, while nobody made it. */
export const ASK_AGAIN_MS = 4500

/**
 * - 'calm': the start of a game: a calm face, so each kid's neutral face is known.
 * - 'ask': the game asks for a face; each kid who holds it gets a point.
 * - 'cheer': everybody in view made the face (or its time ran out); the next one comes.
 * - 'done': the game has asked all its faces.
 */
export type Phase = 'calm' | 'ask' | 'cheer' | 'done'

export interface FunnyEvents {
  /** The calm face starts. */
  calm(): void
  /** Asks for a face; `again` when it is the same ask once more. */
  ask(move: MoveId, again: boolean): void
  /** Kid `seat` made the face: one point. */
  made(seat: number, move: MoveId): void
  /** Nobody made the face in its time: the game goes on to another face, with no fail. */
  skip(move: MoveId): void
}

/**
 * The rules of Funny Faces, without drawing or sound, so `node --test` can test them
 * (scripts/funnyfaces.test.mjs). `observe` takes the blendshape scores of each kid's face in a
 * frame, `update` moves the game on; both get the time in ms. A kid cannot lose: a face nobody
 * makes just passes, and the game ends after its faces.
 */
export class FunnyState {
  phase: Phase = 'calm'
  /** The face asked now. */
  move: MoveId = 'mouth'
  /** Faces asked in this game, with the one asked now. */
  asked = 0
  /** Each face asked and done in this game: true when a kid made it. */
  readonly results: boolean[] = []
  /** Faces made in this game, per kid. */
  readonly points: number[] = Array(SEATS).fill(0)
  /** Kid made the face asked now. */
  readonly made: boolean[] = Array(SEATS).fill(false)
  /** How long each kid holds the face, 0-1 of the hold time, for the ring around the face. */
  readonly hold: number[] = Array(SEATS).fill(0)
  /** How far each kid's face goes toward the face asked, 0 neutral to 1 counts (pose/expressions). */
  readonly level: number[] = Array(SEATS).fill(0)
  /** The neutral face of each kid. */
  readonly neutral: NeutralFace[] = Array.from({ length: SEATS }, () => new NeutralFace())
  /** The time the current phase started; NaN until the first update of the game. */
  phaseAt = NaN
  private tuning: Tuning = atLevel(LEVELS, 1)
  private readonly seenAt: number[] = Array(SEATS).fill(-Infinity)
  /** Since when each kid holds the face (NaN: not now), and when it last counted. */
  private readonly holdFrom: number[] = Array(SEATS).fill(NaN)
  private readonly onAt: number[] = Array(SEATS).fill(-Infinity)
  private nextAskAt = 0
  /** The time of the last update. */
  private lastAt = NaN
  private deck: MoveId[] = []
  private random: () => number = Math.random

  constructor(private readonly events: FunnyEvents) {}

  get goal(): number {
    return this.tuning.faces
  }

  /** All faces made in this game, by all kids. */
  get total(): number {
    return this.points.reduce((sum, n) => sum + n, 0)
  }

  /** The camera saw kid `seat` a moment ago. */
  inView(seat: number, now: number): boolean {
    return now - this.seenAt[seat] <= GAP_MS
  }

  /**
   * A new game at `level`. Frames that come before the first update (the countdown) already
   * count for the calm face. `random` picks the faces, for the tests.
   */
  reset(level: Level, random: () => number = Math.random): void {
    this.tuning = atLevel(LEVELS, level)
    this.random = random
    this.phase = 'calm'
    this.phaseAt = this.lastAt = NaN
    this.asked = 0
    this.results.length = 0
    this.deck = []
    this.points.fill(0)
    this.made.fill(false)
    this.seenAt.fill(-Infinity)
    this.clearHold()
    for (const face of this.neutral) face.reset()
  }

  /**
   * What the camera sees of each kid in one frame, by seat: the blendshape scores of the face,
   * null when the kid is in view but the face model found no face (the time of the face still
   * runs, so a game never waits for a face the model cannot see), undefined when nobody is there.
   */
  observe(faces: readonly (Readonly<Record<string, number>> | null | undefined)[], now: number): void {
    for (let seat = 0; seat < SEATS; seat++) {
      const scores = faces[seat]
      if (scores === undefined) continue
      this.seenAt[seat] = now
      if (this.phase === 'calm' && scores) this.neutral[seat].add(scores)
      if (this.phase !== 'ask' || this.made[seat]) continue
      // No face counts as no move: a face that stays missing longer than GRACE_MS breaks the hold
      const level = scores ? this.neutral[seat].moveLevel(MOVES[this.move], scores) : 0
      this.level[seat] = level
      if (level >= 1) {
        this.onAt[seat] = now
        if (Number.isNaN(this.holdFrom[seat])) this.holdFrom[seat] = now
      } else if (now - this.onAt[seat] > GRACE_MS) {
        this.holdFrom[seat] = NaN
      }
      // The hold runs to the last frame that counted: the grace time bridges a gap, it does not add to the hold
      const held = Number.isNaN(this.holdFrom[seat]) ? 0 : this.onAt[seat] - this.holdFrom[seat]
      this.hold[seat] = Math.min(1, held / this.tuning.holdMs)
      if (held >= this.tuning.holdMs) {
        this.made[seat] = true
        this.points[seat]++
        this.events.made(seat, this.move)
      }
    }
  }

  update(now: number): void {
    if (this.phase === 'done') return
    if (Number.isNaN(this.phaseAt)) {
      this.phaseAt = this.lastAt = now
      this.events.calm()
    }
    const step = now - this.lastAt
    this.lastAt = now
    for (let seat = 0; seat < SEATS; seat++) {
      if (!this.inView(seat, now)) {
        this.holdFrom[seat] = NaN
        this.hold[seat] = this.level[seat] = 0
      }
    }
    switch (this.phase) {
      case 'calm':
        if (now - this.phaseAt < CALM_MS) break
        // Too few frames of a kid: that kid plays with the thresholds of the table
        for (const face of this.neutral) face.finish()
        this.next(now)
        break
      case 'ask': {
        const present = [...Array(SEATS).keys()].filter((seat) => this.inView(seat, now))
        if (present.length === 0) {
          // Nobody in view: the face waits for the kids, and its time stands still
          this.phaseAt += step
          this.nextAskAt += step
        } else if (present.every((seat) => this.made[seat])) {
          this.results.push(true)
          this.enter('cheer', now)
        } else if (now - this.phaseAt >= this.tuning.moveMs) {
          this.results.push(this.made.some(Boolean))
          this.events.skip(this.move)
          this.enter('cheer', now)
        } else if (now >= this.nextAskAt) {
          this.nextAskAt = now + ASK_AGAIN_MS
          this.events.ask(this.move, true)
        }
        break
      }
      case 'cheer':
        if (now - this.phaseAt >= CHEER_MS) this.next(now)
        break
    }
  }

  /** The next face, or the end of the game. */
  private next(now: number): void {
    if (this.asked >= this.tuning.faces) {
      this.phase = 'done'
      return
    }
    this.asked++
    this.move = this.draw()
    this.made.fill(false)
    this.clearHold()
    this.enter('ask', now)
    this.nextAskAt = now + ASK_AGAIN_MS
    this.events.ask(this.move, false)
  }

  /** The faces in a shuffled order; all of them before one comes again, never twice in a row. */
  private draw(): MoveId {
    if (this.deck.length === 0) {
      const moves: MoveId[] = this.tuning.surprise ? [...EASY_MOVES, 'surprise'] : [...EASY_MOVES]
      for (let i = moves.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1))
        ;[moves[i], moves[j]] = [moves[j], moves[i]]
      }
      // The deck is used from the end: its last face must not be the one just asked
      if (this.asked > 1 && moves[moves.length - 1] === this.move) [moves[0], moves[moves.length - 1]] = [moves[moves.length - 1], moves[0]]
      this.deck = moves
    }
    return this.deck.pop()!
  }

  private clearHold(): void {
    this.holdFrom.fill(NaN)
    this.onAt.fill(-Infinity)
    this.hold.fill(0)
    this.level.fill(0)
  }

  private enter(phase: Phase, now: number): void {
    this.phase = phase
    this.phaseAt = now
  }
}
