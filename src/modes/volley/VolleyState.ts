import { playClock, Seen } from '../../game/playClock'
import { aimHitPoints, easeHitPoints, newHitPoints, Sides, type HitPoint, type HitPoints } from '../../game/hitPoints'
import { atLevel, type Level } from '../../game/level'
import { clamp, segmentDistanceSq } from '../../game/math'
import { LM, type TrackedPerson } from '../../pose/PoseDetector'
import { bodyCenter } from '../../pose/players'
import { coverRect } from '../../renderer/body'
import { FRAME_MS, LOST_MS as GONE_MS } from '../../game/types'
import { LEVELS, type Tuning } from './levels'

export const ROUND_MS = 90_000
/** Keep-up (solo) is shorter: one kid plays all the time. */
export const SOLO_ROUND_MS = 60_000
export const FINAL_MS = 10_000
export const WIN_POINTS = 7
/** Balls over the net in one rally before the party ball joins. */
export const PARTY_RALLY = 6

/** Pause after a point, so everybody sees who scored. */
const POINT_PAUSE_MS = 2000
/** One swing is one hit: the same player cannot hit the same ball again for this long. */
const HIT_COOLDOWN_MS = 300

// Physics, in screen heights per 60 Hz frame; the gravity is in levels.ts
/** Gravity while a serve drops, before the first touch, times the gravity. */
const SERVE_GRAVITY = 0.32
const DRAG = 0.997
const MAX_SPEED = 0.028
const WALL_BOUNCE = 0.85
const NET_BOUNCE = 0.55
const CEILING_BOUNCE = 0.5
/** Highest point of a hit, as a fraction of the screen height. */
const APEX_Y = 0.24
/** Lowest point of the arc above the hit point, so even a high hit goes up a bit. */
const MIN_RISE = 0.1

/** Screen layout, as fractions of the screen height. */
export const GROUND_Y = 0.9
export const NET_TOP = 0.56

const MAX_BALLS = 2
const LOST_MS = 500
/** Where the head point sits for hitting: the middle of the head, a bit above the nose. */
const HEAD = { lift: 0.03, size: 1.5 }
/**
 * Seated play: a hand reaches this many shoulder widths to the side of the body middle (half
 * the shoulders and an arm, a little less to be comfortable). A seated kid cannot run under
 * the ball, so serves and hits come down within this reach.
 */
const SEATED_REACH = 1.7

export type Phase = 'serve' | 'play' | 'point'

export interface Ball {
  active: boolean
  party: boolean
  x: number
  y: number
  vx: number
  vy: number
  /** Position at the start of the frame, for swept hit tests. */
  lastX: number
  lastY: number
  r: number
  spin: number
  spinSpeed: number
  /** 1 right after a bounce, eases to 0: the ball looks squashed. */
  squash: number
  /** Floats in place until this game time, then drops. */
  hoverUntil: number
  touched: boolean
  lastHitter: -1 | 0 | 1
  /** Game time until each player can hit this ball again. */
  cooldown: [number, number]
}

export interface Player {
  score: number
  readonly seen: Seen
  /** For the picture: 1 while the player is in view, eases to 0 while they are gone. */
  presence: number
  /** Left hand, right hand, head. */
  points: HitPoints
  /** Body middle on screen in px, NaN before the first pose, and how far a hand reaches to its side, px. */
  centerX: number
  reach: number
}

/** What happened during an update, for sounds and effects. */
export interface VolleyEvents {
  serve(server: 0 | 1, ball: Ball): void
  hit(player: 0 | 1, ball: Ball, power: number): void
  wall(power: number): void
  net(power: number): void
  over(rally: number): void
  party(ball: Ball): void
  point(scorer: 0 | 1, ball: Ball): void
  /** Keep-up: the ball fell in the sand after `hits` hits in a row. */
  drop(ball: Ball, hits: number): void
  missedServe(server: 0 | 1, ball: Ball): void
  tick(secondsLeft: number): void
  finalStretch(): void
}

function player(): Player {
  return { score: 0, seen: new Seen(), presence: 1, points: newHitPoints(), centerX: NaN, reach: 0 }
}

function ball(): Ball {
  return {
    active: false, party: false, x: 0, y: 0, vx: 0, vy: 0, lastX: 0, lastY: 0, r: 0,
    spin: 0, spinSpeed: 0, squash: 0, hoverUntil: 0, touched: false, lastHitter: -1, cooldown: [0, 0]
  }
}

export class VolleyState {
  width = 0
  height = 0
  /** Game time of this round in ms; slows down while a player is gone. */
  clock = 0
  /** The time of the ball: the clock, and also the time that one kid plays alone. */
  private time = 0
  /** The kid who plays on while the other one is away, else -1: the ball stays on that side, without score. */
  private only: 0 | 1 | -1 = -1
  phase: Phase = 'serve'
  server: 0 | 1 = 0
  /** Ball time when the current phase started. */
  phaseStart = 0
  /**
   * Times the ball went over the net in this rally, and the best rally of the round. In
   * keep-up: hits in a row without a drop, and the most of the round.
   */
  rally = 0
  bestRally = 0
  /** Every hit of the round. */
  hits = 0
  readonly roundMs: number
  /** Who scored the last point, for the point pause. */
  lastScorer: 0 | 1 = 0
  /** Players by side: 0 Blue on the left, 1 Pink on the right. */
  readonly players: [Player, Player] = [player(), player()]
  readonly balls: Ball[] = []

  private lastSecond = 0
  private final = false
  private partyDone = false
  private lastTick = playClock.now()
  /** Which kid plays which side. */
  private readonly sides = new Sides()
  readonly bySide: [TrackedPerson | null, TrackedPerson | null] = [null, null]
  /** Players in this game: 2, or 1 for keep-up, with no net and the whole screen for Blue. */
  private readonly count: number
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)
  /** Seated play (set in reset): the ball comes down within arm reach of the kid. */
  private seated = false

  constructor(private readonly events: VolleyEvents, readonly solo = false) {
    for (let i = 0; i < MAX_BALLS; i++) this.balls.push(ball())
    this.count = solo ? 1 : 2
    this.roundMs = solo ? SOLO_ROUND_MS : ROUND_MS
  }

  get groundY(): number {
    return this.height * GROUND_Y
  }

  get netTop(): number {
    return this.height * NET_TOP
  }

  get netHalf(): number {
    return Math.max(7, this.height * 0.017)
  }

  get ballRadius(): number {
    return Math.min(this.height * 0.085, this.width * 0.07)
  }

  get handRadius(): number {
    return Math.max(this.tuning.minHandPx, this.height * this.tuning.handSize)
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

  /** The round is over once the point pause after the winning point ends, or the time is up. */
  get finished(): boolean {
    if (this.phase === 'point') {
      if (this.time - this.phaseStart < POINT_PAUSE_MS) return false
      return this.matchWon || this.clock >= this.roundMs
    }
    return this.clock >= this.roundMs
  }

  get matchWon(): boolean {
    return !this.solo && (this.players[0].score >= WIN_POINTS || this.players[1].score >= WIN_POINTS)
  }

  resize(width: number, height: number): void {
    if (this.width > 0 && this.height > 0) {
      const sx = width / this.width
      const sy = height / this.height
      for (const b of this.balls) {
        b.x *= sx
        b.lastX *= sx
        b.y *= sy
        b.lastY *= sy
        b.vx *= sy
        b.vy *= sy
      }
    }
    this.width = width
    this.height = height
    const r = this.ballRadius
    for (const b of this.balls) b.r = r
    for (const p of this.players) {
      for (const pt of p.points) pt.visible = false
    }
  }

  /** A new round at the age preset `level`. */
  reset(level: Level, seated = false): void {
    this.tuning = atLevel(LEVELS, level)
    this.seated = seated
    this.clock = this.time = 0
    this.only = -1
    this.lastSecond = Math.ceil(this.roundMs / 1000)
    this.final = false
    this.rally = 0
    this.bestRally = 0
    this.hits = 0
    this.server = 0
    // Who is Blue is decided again from where the kids stand
    this.sides.reset()
    for (const b of this.balls) b.active = false
    for (const p of this.players) {
      p.score = 0
      p.presence = 1
    }
    this.startServe()
  }

  /** The player number of each side. */
  get order(): readonly number[] {
    return this.sides.order
  }

  /** Who has the serve now: the server, or the kid who plays alone. */
  get serving(): 0 | 1 {
    return this.only === -1 ? this.server : this.only
  }

  isPresent(i: 0 | 1, now: number): boolean {
    return this.players[i].seen.here(now, LOST_MS)
  }

  /**
   * New hand and head positions from the camera, by player number (pose/players). Each kid
   * keeps their hands when they cross or lean past each other.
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
      if (aimHitPoints(p.points, person, rect, r, HEAD) && p.seen.mark(now)) p.presence = 1
      const lm = person.landmarks
      p.centerX = rect.x + bodyCenter(person) * rect.width
      p.reach = Math.abs(lm[LM.leftShoulder].x - lm[LM.rightShoulder].x) * rect.width * SEATED_REACH
    }
  }

  /** Eases the hands and heads toward the camera positions; runs every display frame. */
  trackHands(now: number): void {
    const dt = Math.min(now - this.lastTick, 50)
    this.lastTick = now
    for (let i = 0; i < this.count; i++) easeHitPoints(this.players[i].points, dt, this.isPresent(i as 0 | 1, now))
  }

  update(deltaTime: number, now: number): void {
    this.trackHands(now)
    const f = deltaTime / FRAME_MS

    // The clock and the ball run only while every kid is here; the shell calls a missing one
    let pace = 1
    for (let i = 0; i < this.count; i++) {
      const p = this.players[i]
      const target = this.isPresent(i as 0 | 1, now) ? 1 : 0
      p.presence += (target - p.presence) * Math.min(1, 0.12 * f)
      if (Math.abs(target - p.presence) < 0.01) p.presence = target
      pace = Math.min(pace, target * p.presence)
    }

    const gone = (i: 0 | 1): boolean => !this.solo && !this.players[i].seen.here(now, GONE_MS)
    const only = gone(0) === gone(1) ? -1 : gone(0) ? 1 : 0
    if (only !== this.only) {
      this.only = only
      if (!this.matchWon) this.startServe()
    }
    this.clock += deltaTime * pace
    // Alone, the ball stays with the kid who is there
    if (only !== -1) pace = this.players[only].presence
    this.time += deltaTime * pace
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

    if (this.phase === 'point') {
      if (this.time - this.phaseStart >= POINT_PAUSE_MS && !this.matchWon && this.clock < this.roundMs) {
        this.startServe()
      }
      for (const pt of this.players[0].points) this.markChecked(pt)
      for (const pt of this.players[1].points) this.markChecked(pt)
      return
    }

    const step = f * pace
    for (const b of this.balls) {
      if (!b.active) continue
      b.lastX = b.x
      b.lastY = b.y
      this.move(b, step)
    }
    for (const b of this.balls) {
      if (b.active) this.checkHits(b)
    }
    for (const p of this.players) {
      for (const pt of p.points) this.markChecked(pt)
    }
    for (const b of this.balls) {
      if (b.active && this.checkLanding(b)) break
    }
  }

  private markChecked(pt: HitPoint): void {
    pt.lastX = pt.x
    pt.lastY = pt.y
  }

  private startServe(): void {
    this.phase = 'serve'
    this.phaseStart = this.time
    this.rally = 0
    this.partyDone = false
    for (const b of this.balls) b.active = false
    const b = this.balls[0]
    // Keep-up: the ball floats over the middle, where the kid stands
    const server = this.serving
    const x = this.solo ? this.width * (0.4 + Math.random() * 0.2) : server === 0 ? this.width * 0.25 : this.width * 0.75
    this.launch(b, false, this.withinReach(server, 0.5, x), this.height * 0.32)
    b.hoverUntil = this.time + this.tuning.serveHoverMs
    this.events.serve(server, b)
  }

  private launch(b: Ball, party: boolean, x: number, y: number): void {
    b.active = true
    b.party = party
    b.x = b.lastX = x
    b.y = b.lastY = y
    b.vx = b.vy = 0
    b.r = this.ballRadius
    b.spin = Math.random() * Math.PI * 2
    b.spinSpeed = 0.01
    b.squash = 0
    b.hoverUntil = 0
    b.touched = false
    b.lastHitter = -1
    b.cooldown[0] = b.cooldown[1] = 0
  }

  private move(b: Ball, f: number): void {
    const H = this.height
    b.squash = Math.max(0, b.squash - 0.06 * f)
    b.spin += b.spinSpeed * f
    b.spinSpeed *= Math.pow(0.99, f)

    if (this.time < b.hoverUntil) {
      // Floating serve: a gentle bob in place
      b.y = b.lastY + Math.sin(this.time / 180) * 0.4 * f
      return
    }

    // Small steps, so a fast ball cannot pass through the thin net
    const steps = Math.min(4, Math.max(1, Math.ceil(f)))
    const s = f / steps
    const gravity = this.tuning.gravity * H * (b.touched ? 1 : SERVE_GRAVITY)
    const drag = Math.pow(DRAG, s)
    for (let k = 0; k < steps; k++) {
      b.vy += gravity * s
      b.vx *= drag
      b.vy *= drag
      b.x += b.vx * s
      b.y += b.vy * s
      this.collideWalls(b)
      if (!this.solo) this.collideNet(b)
    }

    // Count the ball going over the net
    const mid = this.width / 2
    if (!this.solo && this.only === -1 && (b.lastX - mid) * (b.x - mid) < 0 && b.y < this.netTop && b.touched) {
      this.rally++
      this.bestRally = Math.max(this.bestRally, this.rally)
      this.events.over(this.rally)
      if (this.rally >= PARTY_RALLY && !this.partyDone) this.startParty(b)
    }
  }

  private collideWalls(b: Ball): void {
    const r = b.r
    if (b.x < r) {
      b.x = r
      if (b.vx < 0) {
        this.events.wall(-b.vx / (MAX_SPEED * this.height))
        b.vx = -b.vx * WALL_BOUNCE
        b.squash = 1
      }
    } else if (b.x > this.width - r) {
      b.x = this.width - r
      if (b.vx > 0) {
        this.events.wall(b.vx / (MAX_SPEED * this.height))
        b.vx = -b.vx * WALL_BOUNCE
        b.squash = 1
      }
    }
    if (b.y < r) {
      b.y = r
      if (b.vy < 0) b.vy = -b.vy * CEILING_BOUNCE
    }
  }

  /** The net is a thick vertical line with a round top: the ball bounces off it. */
  private collideNet(b: Ball): void {
    const cx = this.width / 2
    const qy = clamp(b.y, this.netTop, this.groundY)
    let nx = b.x - cx
    let ny = b.y - qy
    const min = b.r + this.netHalf
    const distSq = nx * nx + ny * ny
    if (distSq >= min * min) return
    const dist = Math.sqrt(distSq)
    if (dist < 0.001) {
      nx = b.lastX < cx ? -1 : 1
      ny = 0
    } else {
      nx /= dist
      ny /= dist
    }
    b.x = cx + nx * min
    b.y = qy + ny * min
    const vn = b.vx * nx + b.vy * ny
    if (vn < 0) {
      b.vx -= (1 + NET_BOUNCE) * vn * nx
      b.vy -= (1 + NET_BOUNCE) * vn * ny
      if (-vn > this.height * 0.004) {
        b.squash = 0.7
        this.events.net(-vn / (MAX_SPEED * this.height))
      }
    }
    // On top of the net: always roll off to one side, so the ball never rests there
    if (ny < -0.8) {
      const side = b.x !== cx ? Math.sign(b.x - cx) : b.lastHitter === 1 ? -1 : 1
      const push = this.height * 0.004
      if (b.vx * side < push) b.vx = side * push
    }
  }

  private checkHits(b: Ball): void {
    const mid = this.width / 2
    for (let i = 0; i < this.count; i++) {
      // Each player plays on their own half (plus a little reach over the middle)
      if (!this.solo && (i === 0 ? b.x > mid + b.r * 0.5 : b.x < mid - b.r * 0.5)) continue
      if (this.time < b.cooldown[i]) continue
      const p = this.players[i]
      if (p.presence < 0.5) continue
      for (const pt of p.points) {
        if (!pt.visible) continue
        // Sweep the point relative to the moving ball
        const reach = b.r + pt.radius * 0.9
        if (segmentDistanceSq(0, 0, pt.lastX - b.lastX, pt.lastY - b.lastY, pt.x - b.x, pt.y - b.y) > reach * reach) continue
        this.hit(b, i as 0 | 1, pt)
        break
      }
    }
  }

  /**
   * Sends the ball up in a high arc toward the other side, so kids get it over the net
   * with any touch. A fast swing adds speed and height.
   */
  private hit(b: Ball, i: 0 | 1, pt: HitPoint): void {
    const H = this.height
    const g = this.tuning.gravity * H
    // Keep-up: no net, the ball goes up and comes down a bit to the side, toward the middle
    const toward = this.solo ? (b.x < this.width / 2 ? 1 : -1) * (Math.random() < 0.8 ? 1 : -1) : i === 0 ? 1 : -1
    const mid = this.width / 2

    const apex = H * APEX_Y - clamp(-pt.vy * 0.6, 0, H * 0.06)
    const rise = Math.max(b.y - apex, H * MIN_RISE)
    const up = Math.sqrt(2 * g * rise)
    const top = b.y - rise
    const flight = up / g + Math.sqrt(2 * Math.max(0, this.groundY - top) / g)
    // Aim for the middle of the other half; the swing moves the aim a bit
    const swing = clamp(pt.vx * 8, -this.width * 0.1, this.width * 0.1)
    // Alone: up, and down again on the own side
    const keep = this.solo || this.only !== -1
    let targetX = this.only !== -1
      ? this.width * ((i === 0 ? 0.25 : 0.75) + (Math.random() - 0.5) * 0.12)
      : this.solo
      ? clamp(b.x + toward * this.width * (0.05 + Math.random() * 0.12) + swing, this.width * 0.2, this.width * 0.8)
      : mid + toward * this.width * (0.2 + Math.random() * 0.1) + swing
    // Seated: down within reach of the kid who plays it next (the same kid in keep-up)
    if (this.seated) {
      const next = keep ? i : ((1 - i) as 0 | 1)
      const p = this.players[next]
      const offset = Number.isNaN(p.centerX) ? 0 : clamp(targetX - p.centerX, -p.reach, p.reach) / Math.max(1, p.reach)
      targetX = this.withinReach(next, (offset + 1) / 2, targetX)
    }
    let vx = ((targetX - b.x) / flight) * (keep ? 1 : 1.15)

    // Near the net and low: go up first, so the arc clears the net top
    const safeY = this.netTop - b.r * 1.3
    const toNet = (mid - b.x) * toward
    if (!keep && b.y > safeY && toNet > 0) {
      const t = (up - Math.sqrt(Math.max(0, up * up - 2 * g * (b.y - safeY)))) / g
      if (t > 0 && Math.abs(vx) * t > toNet - this.netHalf) vx = (toward * Math.max(0, toNet - this.netHalf)) / t
    }
    if (!keep && vx * toward < H * 0.0015) vx = toward * H * 0.0015

    let vy = -up
    const max = MAX_SPEED * H
    const speed = Math.hypot(vx, vy)
    if (speed > max) {
      vx *= max / speed
      vy *= max / speed
    }

    b.vx = vx
    b.vy = vy
    b.hoverUntil = 0
    b.touched = true
    b.lastHitter = i
    b.cooldown[i] = this.time + HIT_COOLDOWN_MS
    b.cooldown[1 - i] = 0
    b.squash = 1
    b.spinSpeed = clamp(vx / b.r + pt.vx * 0.01, -0.3, 0.3)
    if (this.phase === 'serve') this.phase = 'play'
    if (this.only === -1) this.hits++
    if (this.solo) {
      this.rally++
      this.bestRally = Math.max(this.bestRally, this.rally)
    }
    const power = clamp(Math.hypot(pt.vx, pt.vy) / (H * 0.03), 0, 1)
    this.events.hit(i, b, power)
    if (this.solo) this.events.over(this.rally)
  }

  private startParty(main: Ball): void {
    const b = this.balls.find((b) => !b.active)
    if (!b) return
    this.partyDone = true
    // The party ball drops on the side the main ball is leaving
    const x = main.vx > 0 ? this.width * 0.25 : this.width * 0.75
    this.launch(b, true, this.withinReach(main.vx > 0 ? 0 : 1, 0.5, x), this.height * 0.18)
    b.touched = true
    b.hoverUntil = this.time + 700
    this.events.party(b)
  }

  /**
   * Seated: x at `u` (0 left end, 1 right end) of the reach of player `i`, on their side of
   * the net; `fallback` when not seated or before the first pose.
   */
  private withinReach(i: 0 | 1, u: number, fallback: number): number {
    const p = this.players[i]
    if (!this.seated || Number.isNaN(p.centerX) || p.reach <= 0) return fallback
    const r = this.ballRadius
    const mid = this.width / 2
    const lo = this.solo || i === 0 ? r : mid + this.netHalf + r
    const hi = this.solo || i === 1 ? this.width - r : mid - this.netHalf - r
    return clamp(p.centerX + (u * 2 - 1) * p.reach, lo, Math.max(lo, hi))
  }

  /** True when the ball touched the sand: the rally is over. */
  private checkLanding(b: Ball): boolean {
    if (b.y + b.r * 0.55 < this.groundY) return false
    b.y = this.groundY - b.r * 0.55
    b.vx = b.vy = 0
    b.squash = 1
    const side: 0 | 1 = b.x < this.width / 2 ? 0 : 1
    this.phase = 'point'
    this.phaseStart = this.time
    // Other balls pop away; only the one in the sand stays
    for (const o of this.balls) if (o !== b) o.active = false

    if (this.only !== -1) {
      this.events.missedServe(this.only, b)
      return true
    }
    if (!b.touched) {
      // No point for an untouched serve, but both kids get a chance to play.
      if (!this.solo) this.server = (1 - this.server) as 0 | 1
      this.events.missedServe(this.server, b)
      return true
    }
    if (this.solo) {
      this.events.drop(b, this.rally)
      return true
    }
    const scorer = (1 - side) as 0 | 1
    this.lastScorer = scorer
    this.players[scorer].score++
    this.server = (1 - this.server) as 0 | 1
    this.events.point(scorer, b)
    return true
  }
}
