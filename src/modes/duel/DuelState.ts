import { playClock } from '../../game/playClock'
import { aimHitPoints, easeHitPoints, newHitPoints, Sides, type HitPoints } from '../../game/hitPoints'
import { atLevel, type Level } from '../../game/level'
import { segmentDistanceSq } from '../../game/math'
import { LM, type TrackedPerson } from '../../pose/PoseDetector'
import { bodyCenter } from '../../pose/players'
import { coverRect } from '../../renderer/body'
import { FRAME_MS, LOST_MS as GONE_MS } from '../../game/types'
import { LEVELS, type Tuning } from './levels'

export type BalloonKind = 'own' | 'neutral' | 'gold' | 'ice' | 'spiky'

/** The last seconds: more and faster balloons. */
export const FINAL_MS = 10_000
export const FREEZE_MS = 3000
export const STUN_MS = 1300

export const POINTS: Record<BalloonKind, number> = { own: 2, neutral: 1, gold: 5, ice: 1, spiky: 0 }

/** Chance of each kind, per spawned pair. */
const KIND_ODDS: [BalloonKind, number][] = [
  ['own', 0.5], ['neutral', 0.27], ['gold', 0.06], ['ice', 0.05], ['spiky', 0.12]
]

const MAX_BALLOONS = 48
/** A player counts as gone after this long without a pose. */
const LOST_MS = 500
/** Where the head point sits for popping: on the nose, a bit bigger than a hand. */
const HEAD = { lift: 0, size: 1.4 }
/** Solo: share of the 2-player spawn gap; one balloon at a time instead of a pair. */
const SOLO_INTERVAL = 0.65
/**
 * Seated play: a hand reaches this many shoulder widths to the side of the body middle (half
 * the shoulders and an arm, a little less to be comfortable). A seated kid cannot step to a
 * balloon at the edge, so the balloons rise within this reach.
 */
const SEATED_REACH = 1.7

export interface Balloon {
  active: boolean
  side: 0 | 1
  kind: BalloonKind
  variant: number   // which neutral color
  x: number
  y: number
  baseX: number
  r: number         // hit radius in px
  speed: number     // fraction of the screen height per 60 Hz frame
  phase: number
  wobble: number    // sideways sway in px
  tilt: number      // drawn rotation
}

export interface Player {
  score: number
  pops: number
  seenAt: number
  frozenUntil: number   // game clock ms
  stunnedUntil: number  // game clock ms
  /** 1 while the player is in view, eases to 0 while they are gone: their side pauses. */
  presence: number
  /** Body middle on screen in px, NaN before the first pose. */
  centerX: number
  /** How far a hand reaches to the side of the body middle, px; 0 before the first pose. */
  reach: number
  /** Left hand, right hand, head. */
  points: HitPoints
}

/** What happened during an update, for sounds and effects. */
export interface DuelEvents {
  pop(player: 0 | 1, balloon: Balloon, points: number): void
  spiky(player: 0 | 1, balloon: Balloon): void
  freeze(target: 0 | 1, balloon: Balloon): void
  tick(secondsLeft: number): void
  finalStretch(): void
}

function player(): Player {
  return {
    score: 0, pops: 0, seenAt: -Infinity, frozenUntil: 0, stunnedUntil: 0, presence: 1, centerX: NaN, reach: 0,
    points: newHitPoints()
  }
}

export class DuelState {
  width = 0
  height = 0
  /** Game time of this round in ms; stops while a player is gone. */
  clock = 0
  /** Players by side: 0 Blue on the left, 1 Pink on the right. */
  readonly players: [Player, Player] = [player(), player()]
  readonly balloons: Balloon[] = []
  /** Blue's share of the score, eased for the tug-of-war bar. */
  share = 0.5

  /** Which kid plays which side. */
  private readonly sides = new Sides()
  readonly bySide: [TrackedPerson | null, TrackedPerson | null] = [null, null]
  private spawnTimer = 0
  /** The kid who plays on while the other one is away, else -1. */
  private only: 0 | 1 | -1 = -1
  private lastSecond = 0
  private final = false
  private lastTick = playClock.now()
  /** Players in this game: 2, or 1 for Balloon Battle solo, where Blue has the whole screen. */
  private readonly count: number
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)
  /** Seated play (set in reset): the balloons rise within arm reach of each kid. */
  private seated = false

  constructor(private readonly events: DuelEvents, readonly solo = false) {
    this.count = solo ? 1 : 2
    for (let i = 0; i < MAX_BALLOONS; i++) {
      this.balloons.push({
        active: false, side: 0, kind: 'own', variant: 0, x: 0, y: 0, baseX: 0, r: 0,
        speed: 0, phase: 0, wobble: 0, tilt: 0
      })
    }
  }

  get handRadius(): number {
    return Math.max(this.tuning.minHandPx, this.height * this.tuning.handSize)
  }

  /** Length of a round in ms. */
  get roundMs(): number {
    return this.tuning.roundMs
  }

  get remaining(): number {
    return Math.max(0, this.roundMs - this.clock)
  }

  get inFinal(): boolean {
    return this.clock > 0 && this.remaining <= FINAL_MS
  }

  get running(): boolean {
    return this.clock > 0
  }

  resize(width: number, height: number): void {
    if (this.width > 0 && this.height > 0) {
      const sx = width / this.width
      const sy = height / this.height
      for (const b of this.balloons) {
        b.x *= sx
        b.baseX *= sx
        b.y *= sy
        b.r *= sy
        b.wobble *= sx
      }
    }
    this.width = width
    this.height = height
    for (const p of this.players) {
      for (const pt of p.points) pt.visible = false
    }
  }

  /** A new round at the age preset `level`. */
  reset(level: Level, seated = false): void {
    this.tuning = atLevel(LEVELS, level)
    this.seated = seated
    this.clock = 0
    this.spawnTimer = 0
    this.lastSecond = Math.ceil(this.roundMs / 1000)
    this.final = false
    this.only = -1
    this.share = 0.5
    for (const b of this.balloons) b.active = false
    for (const p of this.players) {
      p.score = 0
      p.pops = 0
      p.frozenUntil = 0
      p.stunnedUntil = 0
      p.presence = 1
    }
    // Who is Blue is decided again from where the kids stand
    this.sides.reset()
  }

  isFrozen(i: 0 | 1): boolean {
    return this.players[i].frozenUntil > this.clock
  }

  isStunned(i: 0 | 1): boolean {
    return this.players[i].stunnedUntil > this.clock
  }

  isPresent(i: 0 | 1, now: number): boolean {
    return now - this.players[i].seenAt < LOST_MS
  }

  /** The other kid is away for good: this one pops balloons for fun, without clock and score. */
  private alone(i: 0 | 1, now: number): boolean {
    return !this.solo && now - this.players[1 - i].seenAt >= GONE_MS && this.isPresent(i, now)
  }

  /** The player has stood on the other player's side for a while. */
  isCrossed(i: 0 | 1, now: number): boolean {
    return this.sides.isCrossed(i, now)
  }

  get finished(): boolean {
    return this.clock >= this.roundMs
  }

  /**
   * New hand and head positions from the camera, by player number (pose/players). Each kid
   * keeps their hands and score when they cross or lean past each other.
   */
  setPeople(players: readonly (TrackedPerson | null)[], aspect: number, now: number): void {
    const rect = coverRect(this.width, this.height, aspect)
    const bySide = this.bySide
    if (this.solo) bySide[0] = players[0] ?? null
    else this.sides.assign(players, rect, this.width, now, bySide)
    const r = this.handRadius
    for (let i = 0; i < this.count; i++) {
      const person = bySide[i]
      if (!person) continue
      const p = this.players[i]
      p.centerX = rect.x + bodyCenter(person) * rect.width
      const lm = person.landmarks
      p.reach = Math.abs(lm[LM.leftShoulder].x - lm[LM.rightShoulder].x) * rect.width * SEATED_REACH
      if (aimHitPoints(p.points, person, rect, r, HEAD)) p.seenAt = now
    }
  }

  /** Eases the drawn hands toward the camera positions; runs every display frame. */
  trackHands(now: number): void {
    const dt = Math.min(now - this.lastTick, 50)
    this.lastTick = now
    for (let i = 0; i < this.count; i++) easeHitPoints(this.players[i].points, dt, this.isPresent(i as 0 | 1, now))
  }

  /** The round stands still: the shell calls who is missing, so no side fades out or asks as well. */
  forgetMoves(): void {
    for (const p of this.players) p.presence = 1
  }

  update(deltaTime: number, now: number): void {
    const f = deltaTime / FRAME_MS

    // A missing player pauses the round gently; the shell asks them to come back
    let pace = 1
    for (let i = 0; i < this.count; i++) {
      const p = this.players[i]
      const side = i as 0 | 1
      // Alone, a kid may stand anywhere
      const target = this.isPresent(side, now) && (!this.isCrossed(side, now) || this.alone(side, now)) ? 1 : 0
      p.presence += (target - p.presence) * Math.min(1, 0.12 * f)
      if (Math.abs(target - p.presence) < 0.01) p.presence = target
      pace = Math.min(pace, p.presence)
    }

    this.clock += deltaTime * pace
    const remaining = this.remaining
    if (!this.final && remaining <= FINAL_MS) {
      this.final = true
      this.events.finalStretch()
    }
    const second = Math.ceil(remaining / 1000)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      if (second <= 10 && second > 0) this.events.tick(second)
    }

    // Balloons come in mirrored pairs, so both sides get the same chances. Solo: one at a
    // time over the whole screen, a bit more often.
    const progress = Math.min(1, this.clock / this.roundMs)
    const { spawnMs, spawnMsDrop, finalSpawnMs } = this.tuning
    const interval = (this.final ? finalSpawnMs : spawnMs - progress * spawnMsDrop) * (this.solo ? SOLO_INTERVAL : 1)
    const alone = this.alone(0, now) ? 0 : this.alone(1, now) ? 1 : -1
    // Both are back: a new start for both, without the balloons that one kid had alone
    if (this.only !== -1 && alone === -1) for (const b of this.balloons) b.active = false
    this.only = alone
    this.spawnTimer += deltaTime * (alone === -1 ? pace : 1)
    if (this.spawnTimer >= interval) {
      this.spawnTimer -= interval
      this.spawnPair()
    }

    const speedBoost = this.final ? 1.4 : 1 + progress * 0.15
    const t = this.clock / 1000
    for (const b of this.balloons) {
      if (!b.active) continue
      const presence = this.players[b.side].presence
      b.y -= b.speed * speedBoost * this.height * f * presence
      b.x = b.baseX + Math.sin(b.phase + t * 1.6) * b.wobble
      b.tilt = Math.cos(b.phase + t * 1.6) * 0.12
      if (b.y < -b.r * 3) b.active = false
    }

    for (let i = 0; i < this.count; i++) this.checkHits(i as 0 | 1)

    const blue = this.players[0].score
    const pink = this.players[1].score
    const targetShare = (blue + 2) / (blue + pink + 4)
    this.share += (targetShare - this.share) * Math.min(1, 0.08 * f)
  }

  /** Round over: no frost or dizzy stars on the winner screen. */
  finish(): void {
    for (const p of this.players) {
      p.frozenUntil = 0
      p.stunnedUntil = 0
    }
  }

  private checkHits(i: 0 | 1): void {
    const p = this.players[i]
    // Alone, the clock that ends the frost and the dizzy stars stands still, so they do not count
    const canPop = p.presence > 0.5 && (this.only === i || (!this.isFrozen(i) && !this.isStunned(i)))
    for (const pt of p.points) {
      if (!pt.visible) continue
      if (canPop) {
        for (const b of this.balloons) {
          if (!b.active || b.side !== i) continue
          // Spiky ones are a little easier to dodge; balloons are taller than wide
          const reach = (b.kind === 'spiky' ? b.r * 0.8 : b.r * 1.1) + pt.radius * 0.9
          if (segmentDistanceSq(b.x, b.y, pt.lastX, pt.lastY, pt.x, pt.y) > reach * reach) continue
          this.hit(i, b)
          if (this.isStunned(i)) break
        }
      }
      pt.lastX = pt.x
      pt.lastY = pt.y
    }
  }

  private hit(i: 0 | 1, b: Balloon): void {
    b.active = false
    const p = this.players[i]
    if (b.kind === 'spiky') {
      if (this.only === -1) p.stunnedUntil = this.clock + STUN_MS
      this.events.spiky(i, b)
      return
    }
    if (this.only !== -1) {
      this.events.pop(i, b, 0)
      return
    }
    const points = POINTS[b.kind]
    p.score += points
    p.pops++
    this.events.pop(i, b, points)
    if (b.kind === 'ice' && this.tuning.freeze) {
      const other = (1 - i) as 0 | 1
      // Another ice pop still scores, but cannot prolong the current freeze.
      if (this.isFrozen(other)) return
      this.players[other].frozenUntil = this.clock + FREEZE_MS
      this.events.freeze(other, b)
    }
  }

  private spawnPair(): void {
    let roll = Math.random()
    let kind: BalloonKind = 'own'
    for (const [k, odds] of KIND_ODDS) {
      kind = k
      roll -= odds
      if (roll < 0) break
    }
    // No specials in the first seconds: everybody learns the basics first. Solo has nobody to freeze.
    if (this.clock < 5000 && kind !== 'own' && kind !== 'neutral') kind = 'own'
    if ((this.solo || !this.tuning.freeze) && kind === 'ice') kind = 'own'
    if (!this.tuning.spiky && kind === 'spiky') kind = 'own'

    // Width of a side: half the screen, or all of it in solo
    const span = this.solo ? this.width : this.width / 2
    const big = kind === 'gold' ? 1.1 : kind === 'spiky' ? 0.95 : 0.8 + Math.random() * 0.4
    const r = Math.min(this.height * 0.068, span * 0.2) * big
    const wobble = r * (0.25 + Math.random() * 0.5)
    const margin = r + wobble + 8
    const u = Math.random()
    const x = margin + u * Math.max(0, span - margin * 2)
    const speed = (kind === 'gold' ? 0.0058 : 0.0034 + Math.random() * 0.0022) * (1.15 - big * 0.2) *
      this.tuning.riseSpeed
    const variant = Math.floor(Math.random() * 2)
    const phase = Math.random() * Math.PI * 2
    // Seated: around each kid instead, mirrored, so both sides still get the same chances
    const x0 = this.seated ? this.withinReach(0, u, margin, x) : x
    const x1 = this.seated ? this.withinReach(1, 1 - u, margin, this.width - x) : this.width - x
    if (this.only !== 1) this.spawn(0, kind, variant, x0, r, speed, phase, wobble)
    if (!this.solo && this.only !== 0) this.spawn(1, kind, variant, x1, r, speed, phase + Math.PI, wobble)
  }

  /** Seated: x of a balloon for side `i` at `u` (0-1) of the kid's reach, on that side; `fallback` before the first pose. */
  private withinReach(i: 0 | 1, u: number, margin: number, fallback: number): number {
    const p = this.players[i]
    if (Number.isNaN(p.centerX) || p.reach <= 0) return fallback
    const half = this.width / 2
    const lo = this.solo || i === 0 ? margin : half + margin
    const hi = this.solo || i === 1 ? this.width - margin : half - margin
    const x = p.centerX + (u * 2 - 1) * p.reach
    return Math.min(Math.max(x, lo), Math.max(lo, hi))
  }

  private spawn(side: 0 | 1, kind: BalloonKind, variant: number, x: number, r: number,
    speed: number, phase: number, wobble: number): void {
    const b = this.balloons.find((b) => !b.active)
    if (!b) return
    b.active = true
    b.side = side
    b.kind = kind
    b.variant = variant
    b.baseX = b.x = x
    b.y = this.height + r * 1.6
    b.r = r
    b.speed = speed
    b.phase = phase
    b.wobble = wobble
    b.tilt = 0
  }
}
