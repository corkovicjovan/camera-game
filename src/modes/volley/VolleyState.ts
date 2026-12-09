import { LM, type TrackedPerson } from '../../pose/PoseDetector'
import { coverRect } from '../../renderer/body'
import { FRAME_MS } from '../../game/types'

export const ROUND_MS = 90_000
export const FINAL_MS = 10_000
export const WIN_POINTS = 7
/** Balls over the net in one rally before the party ball joins. */
export const PARTY_RALLY = 6

/** The ball floats above the server before it starts to drop. */
const SERVE_HOVER_MS = 1500
/** Pause after a point, so everybody sees who scored. */
const POINT_PAUSE_MS = 2000
/** One swing is one hit: the same player cannot hit the same ball again for this long. */
const HIT_COOLDOWN_MS = 300

// Physics, in screen heights per 60 Hz frame
const GRAVITY = 0.00019
/** Gravity while a serve drops, before the first touch. */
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
const HAND_SMOOTHING_MS = 45
const MIN_VISIBILITY = 0.35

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

export interface HitPoint {
  visible: boolean
  x: number
  y: number
  /** Smoothed speed in px per 60 Hz frame. */
  vx: number
  vy: number
  /** Position at the last hit check: points sweep a line, so fast swings still hit. */
  lastX: number
  lastY: number
  targetX: number
  targetY: number
  targetVisible: boolean
  radius: number
}

export interface Player {
  score: number
  seenAt: number
  /** 1 while the player is in view, eases to 0 while they are gone: the game slows down. */
  presence: number
  /** Left hand, right hand, head. */
  points: [HitPoint, HitPoint, HitPoint]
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
  missedServe(server: 0 | 1, ball: Ball): void
  tick(secondsLeft: number): void
  finalStretch(): void
}

function hitPoint(): HitPoint {
  return {
    visible: false, x: 0, y: 0, vx: 0, vy: 0, lastX: 0, lastY: 0,
    targetX: 0, targetY: 0, targetVisible: false, radius: 1
  }
}

function player(): Player {
  return { score: 0, seenAt: -Infinity, presence: 1, points: [hitPoint(), hitPoint(), hitPoint()] }
}

function ball(): Ball {
  return {
    active: false, party: false, x: 0, y: 0, vx: 0, vy: 0, lastX: 0, lastY: 0, r: 0,
    spin: 0, spinSpeed: 0, squash: 0, hoverUntil: 0, touched: false, lastHitter: -1, cooldown: [0, 0]
  }
}

/** Squared distance from the origin to the segment (ax, ay)-(bx, by). */
function segmentDistanceSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  let t = lengthSq > 0 ? -(ax * dx + ay * dy) / lengthSq : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const cx = ax + dx * t
  const cy = ay + dy * t
  return cx * cx + cy * cy
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export class VolleyState {
  width = 0
  height = 0
  /** Game time of this round in ms; slows down while a player is gone. */
  clock = 0
  phase: Phase = 'serve'
  server: 0 | 1 = 0
  /** Game time when the current phase started. */
  phaseStart = 0
  /** Times the ball went over the net in this rally, and the best rally of the round. */
  rally = 0
  bestRally = 0
  /** Who scored the last point, for the point pause. */
  lastScorer: 0 | 1 = 0
  readonly players: [Player, Player] = [player(), player()]
  readonly balls: Ball[] = []

  private lastSecond = 0
  private final = false
  private partyDone = false
  private lastTick = performance.now()

  constructor(private readonly events: VolleyEvents) {
    for (let i = 0; i < MAX_BALLS; i++) this.balls.push(ball())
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
    return Math.max(24, this.height * 0.05)
  }

  get remaining(): number {
    return Math.max(0, ROUND_MS - this.clock)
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
      if (this.clock - this.phaseStart < POINT_PAUSE_MS) return false
      return this.matchWon || this.clock >= ROUND_MS
    }
    return this.clock >= ROUND_MS
  }

  get matchWon(): boolean {
    return this.players[0].score >= WIN_POINTS || this.players[1].score >= WIN_POINTS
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

  reset(): void {
    this.clock = 0
    this.lastSecond = Math.ceil(ROUND_MS / 1000)
    this.final = false
    this.rally = 0
    this.bestRally = 0
    this.server = 0
    for (const b of this.balls) b.active = false
    for (const p of this.players) {
      p.score = 0
      p.presence = 1
    }
    this.startServe()
  }

  isPresent(i: 0 | 1, now: number): boolean {
    return now - this.players[i].seenAt < LOST_MS
  }

  /** New hand and head positions from the camera. */
  setPeople(people: readonly TrackedPerson[], aspect: number, now: number): void {
    const rect = coverRect(this.width, this.height, aspect)
    const r = this.handRadius
    for (let i = 0; i < 2; i++) {
      const person = people[i]
      if (!person) continue
      const p = this.players[i]
      const lm = person.landmarks
      let seen = false
      for (let k = 0; k < 3; k++) {
        const pt = p.points[k]
        let x: number, y: number, visible: boolean
        if (k === 2) {
          const nose = lm[LM.nose]
          x = nose.x
          // The middle of the head sits a bit above the nose
          y = nose.y - 0.03
          visible = nose.visibility > MIN_VISIBILITY
        } else {
          const wrist = lm[k === 0 ? LM.leftWrist : LM.rightWrist]
          const index = lm[k === 0 ? LM.leftIndex : LM.rightIndex]
          visible = wrist.visibility > MIN_VISIBILITY
          // The middle of the hand sits between the wrist and the finger tips
          const useIndex = index.visibility > MIN_VISIBILITY
          x = useIndex ? (wrist.x + index.x) / 2 : wrist.x
          y = useIndex ? (wrist.y + index.y) / 2 : wrist.y
        }
        pt.radius = k === 2 ? r * 1.5 : r
        pt.targetX = rect.x + x * rect.width
        pt.targetY = rect.y + y * rect.height
        pt.targetVisible = visible
        if (visible) seen = true
      }
      if (seen) p.seenAt = now
    }
  }

  /** Eases the hands and heads toward the camera positions; runs every display frame. */
  trackHands(now: number): void {
    const dt = Math.min(now - this.lastTick, 50)
    this.lastTick = now
    if (dt <= 0) return
    const k = 1 - Math.exp(-dt / HAND_SMOOTHING_MS)
    const frames = dt / FRAME_MS
    for (let i = 0; i < 2; i++) {
      const p = this.players[i]
      const present = this.isPresent(i as 0 | 1, now)
      for (const pt of p.points) {
        if (!pt.targetVisible || !present) {
          pt.visible = false
          continue
        }
        if (!pt.visible) {
          // Back in view: appear in place instead of sweeping across the screen
          pt.x = pt.lastX = pt.targetX
          pt.y = pt.lastY = pt.targetY
          pt.vx = pt.vy = 0
          pt.visible = true
          continue
        }
        const dx = (pt.targetX - pt.x) * k
        const dy = (pt.targetY - pt.y) * k
        pt.x += dx
        pt.y += dy
        pt.vx += (dx / frames - pt.vx) * 0.5
        pt.vy += (dy / frames - pt.vy) * 0.5
      }
    }
  }

  update(deltaTime: number, now: number): void {
    this.trackHands(now)
    const f = deltaTime / FRAME_MS

    // A missing player slows the game down to a stop; the shell asks them to come back
    let pace = 1
    for (let i = 0; i < 2; i++) {
      const p = this.players[i]
      const target = this.isPresent(i as 0 | 1, now) ? 1 : 0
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

    if (this.phase === 'point') {
      if (this.clock - this.phaseStart >= POINT_PAUSE_MS && !this.matchWon && this.clock < ROUND_MS) {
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
    this.phaseStart = this.clock
    this.rally = 0
    this.partyDone = false
    for (const b of this.balls) b.active = false
    const b = this.balls[0]
    const x = this.server === 0 ? this.width * 0.25 : this.width * 0.75
    this.launch(b, false, x, this.height * 0.32)
    b.hoverUntil = this.clock + SERVE_HOVER_MS
    this.events.serve(this.server, b)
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

    if (this.clock < b.hoverUntil) {
      // Floating serve: a gentle bob in place
      b.y = b.lastY + Math.sin(this.clock / 180) * 0.4 * f
      return
    }

    // Small steps, so a fast ball cannot pass through the thin net
    const steps = Math.min(4, Math.max(1, Math.ceil(f)))
    const s = f / steps
    const gravity = GRAVITY * H * (b.touched ? 1 : SERVE_GRAVITY)
    const drag = Math.pow(DRAG, s)
    for (let k = 0; k < steps; k++) {
      b.vy += gravity * s
      b.vx *= drag
      b.vy *= drag
      b.x += b.vx * s
      b.y += b.vy * s
      this.collideWalls(b)
      this.collideNet(b)
    }

    // Count the ball going over the net
    const mid = this.width / 2
    if ((b.lastX - mid) * (b.x - mid) < 0 && b.y < this.netTop && b.touched) {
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
    for (let i = 0; i < 2; i++) {
      // Each player plays on their own half (plus a little reach over the middle)
      if (i === 0 ? b.x > mid + b.r * 0.5 : b.x < mid - b.r * 0.5) continue
      if (this.clock < b.cooldown[i]) continue
      const p = this.players[i]
      if (p.presence < 0.5) continue
      for (const pt of p.points) {
        if (!pt.visible) continue
        // Sweep the point relative to the moving ball
        const reach = b.r + pt.radius * 0.9
        if (segmentDistanceSq(pt.lastX - b.lastX, pt.lastY - b.lastY, pt.x - b.x, pt.y - b.y) > reach * reach) continue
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
    const g = GRAVITY * H
    const toward = i === 0 ? 1 : -1
    const mid = this.width / 2

    const apex = H * APEX_Y - clamp(-pt.vy * 0.6, 0, H * 0.06)
    const rise = Math.max(b.y - apex, H * MIN_RISE)
    const up = Math.sqrt(2 * g * rise)
    const top = b.y - rise
    const flight = up / g + Math.sqrt(2 * Math.max(0, this.groundY - top) / g)
    // Aim for the middle of the other half; the swing moves the aim a bit
    const targetX = mid + toward * this.width * (0.2 + Math.random() * 0.1) + clamp(pt.vx * 8, -this.width * 0.1, this.width * 0.1)
    let vx = ((targetX - b.x) / flight) * 1.15

    // Near the net and low: go up first, so the arc clears the net top
    const safeY = this.netTop - b.r * 1.3
    const toNet = (mid - b.x) * toward
    if (b.y > safeY && toNet > 0) {
      const t = (up - Math.sqrt(Math.max(0, up * up - 2 * g * (b.y - safeY)))) / g
      if (t > 0 && Math.abs(vx) * t > toNet - this.netHalf) vx = (toward * Math.max(0, toNet - this.netHalf)) / t
    }
    if (vx * toward < H * 0.0015) vx = toward * H * 0.0015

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
    b.cooldown[i] = this.clock + HIT_COOLDOWN_MS
    b.cooldown[1 - i] = 0
    b.squash = 1
    b.spinSpeed = clamp(vx / b.r + pt.vx * 0.01, -0.3, 0.3)
    if (this.phase === 'serve') this.phase = 'play'
    const power = clamp(Math.hypot(pt.vx, pt.vy) / (H * 0.03), 0, 1)
    this.events.hit(i, b, power)
  }

  private startParty(main: Ball): void {
    const b = this.balls.find((b) => !b.active)
    if (!b) return
    this.partyDone = true
    // The party ball drops on the side the main ball is leaving
    const x = main.vx > 0 ? this.width * 0.25 : this.width * 0.75
    this.launch(b, true, x, this.height * 0.18)
    b.touched = true
    b.hoverUntil = this.clock + 700
    this.events.party(b)
  }

  /** True when the ball touched the sand: the rally is over. */
  private checkLanding(b: Ball): boolean {
    if (b.y + b.r * 0.55 < this.groundY) return false
    b.y = this.groundY - b.r * 0.55
    b.vx = b.vy = 0
    b.squash = 1
    const side: 0 | 1 = b.x < this.width / 2 ? 0 : 1
    this.phase = 'point'
    this.phaseStart = this.clock
    // Other balls pop away; only the one in the sand stays
    for (const o of this.balls) if (o !== b) o.active = false

    if (!b.touched) {
      // Nobody touched the serve: no point, the same player serves again
      this.events.missedServe(this.server, b)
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
