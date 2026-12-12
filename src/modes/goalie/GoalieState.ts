import { aimBodyPoints, newBodyPoints, POINT_PARTS, type BodyPoints } from '../../game/bodyPoints'
import { atLevel, type Level } from '../../game/level'
import { easeHitPoints } from '../../game/hitPoints'
import { clamp, segmentDistanceSq } from '../../game/math'
import { FRAME_MS } from '../../game/types'
import { LM, type TrackedPerson } from '../../pose/PoseDetector'
import { coverRect } from '../../renderer/body'
import { LEVELS, type Tuning } from './levels'
import { MAX_PLAYERS } from './meta'

/*
 * Goalie rules. A kicker far away on the field shoots one ball at a time toward the player. A
 * ring shows where the ball will arrive before the kick (the aim hint). The ball counts as saved
 * when a hand, the head, an elbow, a knee, a foot or the body of any player is on the ring while
 * the ball arrives. A friend can join: the balls then take turns between the two kids.
 */

export const ROUND_MS = 60_000
export { MAX_PLAYERS }
/** The last seconds tick. */
const TICK_FROM_S = 5
/** How long a saved or missed ball stays on screen. */
export const AFTER_MS = 750
/** Perspective: the ball at the kick spot is 1 / (1 + DEPTH) of its size at the player. */
export const DEPTH = 5
/** The voice says "Faster!" at these game ms. */
const FASTER_AT = [20_000, 40_000]
/** From this many saves in a row on, a save gives 2 points. */
export const COMBO_BONUS_FROM = 5
/** A player counts as gone after this long without a pose. */
const LOST_MS = 500
/** Where the head point sits: on the forehead, bigger than a hand. */
const HEAD = { lift: 0.03, size: 1.5 }
/** Room for the score at the top and the Back button at the bottom, px. */
const HUD_TOP = 96
const HUD_BOTTOM = 70
/** The horizon of the field, in screen heights from the top. */
export const HORIZON = 0.34

/** What blocked the ball: for the popup and the voice. */
export type SavePart = 'hand' | 'head' | 'body' | 'leg'

export type ShotKind = 'easy' | 'high' | 'side' | 'low' | 'wide' | 'curve'

export interface Ball {
  /** aim: the ring shows; fly: on its way; saved / goal: the end of the shot; idle: no ball. */
  phase: 'idle' | 'aim' | 'fly' | 'saved' | 'goal'
  /** Game ms when the phase started. */
  at: number
  flight: number
  kind: ShotKind
  /** Player number the ball is aimed at. */
  target: number
  /** Kick spot and arrival spot on screen, px; radius at the player. */
  kickX: number
  kickY: number
  tx: number
  ty: number
  radius: number
  /** Arc height and sideways curve in world px at the middle of the flight. */
  arc: number
  curve: number
  /** Drawn position, size (px) and 0 (at the player) to 1 (at the kick spot) depth. */
  x: number
  y: number
  r: number
  depth: number
  spin: number
  /** A body part was on the ring during the block window. */
  blocked: boolean
  savedBy: number
  part: SavePart
  /** Bounce-off speed after a save, px per 60 Hz frame. */
  vx: number
  vy: number
}

/** What happened during an update, for sounds, voice and effects. */
export interface GoalieEvents {
  aim(ball: Ball, first: boolean): void
  kick(ball: Ball): void
  save(ball: Ball, points: number, combo: number): void
  goal(ball: Ball): void
  faster(): void
  curve(): void
  wide(): void
  tick(secondsLeft: number): void
}

/** Where a body is on screen, px, from the last pose. */
interface Anchors {
  shoulderX: number
  shoulderY: number
  hipX: number
  hipY: number
  noseX: number
  noseY: number
  /** Shoulders to hips, px: the size unit for aiming. 0 before the first pose. */
  torso: number
}

export interface Keeper {
  readonly points: BodyPoints
  readonly anchors: Anchors
  seenAt: number
  saves: number
}

function newKeeper(): Keeper {
  return {
    points: newBodyPoints(),
    anchors: { shoulderX: 0, shoulderY: 0, hipX: 0, hipY: 0, noseX: 0, noseY: 0, torso: 0 },
    seenAt: -Infinity,
    saves: 0
  }
}

export class GoalieState {
  width = 0
  height = 0
  /** Game time of this round in ms; stops while every player is gone. */
  clock = 0
  score = 0
  shots = 0
  combo = 0
  bestCombo = 0
  /** Players who were in view during this round. */
  joined = 0
  readonly keepers: Keeper[] = Array.from({ length: MAX_PLAYERS }, newKeeper)
  readonly ball: Ball = {
    phase: 'idle', at: 0, flight: 0, kind: 'easy', target: 0, kickX: 0, kickY: 0, tx: 0, ty: 0, radius: 0,
    arc: 0, curve: 0, x: 0, y: 0, r: 0, depth: 1, spin: 0, blocked: false, savedBy: 0, part: 'hand', vx: 0, vy: 0
  }
  /** 1 while a player is in view, eases to 0 while all are gone. */
  presence = 1
  /** The numbers of the age preset, see levels.ts; set in reset(). The renderer reads the aim time. */
  tuning: Tuning = atLevel(LEVELS, 1)
  /** Seated play (set in reset): every ball comes within arm reach, no step or dive. */
  seated = false

  private nextShotAt = 0
  /** Side (-1 left, 1 right) and random spread (0-1) of the shot in the air. */
  private side = 1
  private spreadA = 0
  private spreadB = 0
  private fasterSaid = 0
  private curveSaid = false
  private wideSaid = false
  private lastSecond = 0
  private lastTick = performance.now()

  constructor(private readonly events: GoalieEvents) {}

  get remaining(): number {
    return Math.max(0, ROUND_MS - this.clock)
  }

  get finished(): boolean {
    return this.clock >= ROUND_MS && (this.ball.phase === 'idle' || this.ball.phase === 'aim')
  }

  /** 0 at the start of the round, 1 at the end. */
  get progress(): number {
    return Math.min(1, this.clock / ROUND_MS)
  }

  /** The vanishing point of the field: the middle of the horizon. */
  get vanishX(): number {
    return this.width / 2
  }

  get vanishY(): number {
    return this.height * HORIZON
  }

  isPresent(i: number, now: number): boolean {
    return now - this.keepers[i].seenAt < LOST_MS
  }

  /** Hand radius in px of one player: grows with the body on screen. */
  handRadius(keeper: Keeper): number {
    return Math.max(20, keeper.anchors.torso * 0.17)
  }

  resize(width: number, height: number): void {
    if (this.width > 0 && this.height > 0 && this.ball.phase !== 'idle') {
      const sx = width / this.width
      const sy = height / this.height
      const b = this.ball
      b.kickX *= sx
      b.kickY *= sy
      b.tx *= sx
      b.ty *= sy
      b.x *= sx
      b.y *= sy
    }
    this.width = width
    this.height = height
    for (const k of this.keepers) for (const pt of k.points) pt.visible = false
  }

  /** A new round at the age preset `level`. */
  reset(level: Level, seated = false): void {
    this.tuning = atLevel(LEVELS, level)
    this.seated = seated
    this.clock = 0
    this.score = 0
    this.shots = 0
    this.combo = 0
    this.bestCombo = 0
    this.joined = 0
    this.presence = 1
    this.nextShotAt = 1200
    this.fasterSaid = 0
    this.curveSaid = false
    this.wideSaid = false
    this.lastSecond = Math.ceil(ROUND_MS / 1000)
    this.ball.phase = 'idle'
    for (const k of this.keepers) k.saves = 0
  }

  /** New body points from the camera, by player number. */
  setPlayers(players: readonly (TrackedPerson | null)[], aspect: number, now: number): void {
    const rect = coverRect(this.width, this.height, aspect)
    const sx = (x: number) => rect.x + x * rect.width
    const sy = (y: number) => rect.y + y * rect.height
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const person = players[i]
      if (!person) continue
      const k = this.keepers[i]
      const lm = person.landmarks
      const a = k.anchors
      a.shoulderX = sx((lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2)
      a.shoulderY = sy((lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2)
      a.hipX = sx((lm[LM.leftHip].x + lm[LM.rightHip].x) / 2)
      a.hipY = sy((lm[LM.leftHip].y + lm[LM.rightHip].y) / 2)
      a.noseX = sx(lm[LM.nose].x)
      a.noseY = sy(lm[LM.nose].y)
      a.torso = Math.max(40, Math.hypot(a.hipX - a.shoulderX, a.hipY - a.shoulderY))
      if (aimBodyPoints(k.points, person, rect, this.handRadius(k), HEAD)) {
        k.seenAt = now
        this.joined |= 1 << i
      }
    }
  }

  /** Eases the drawn points toward the camera positions; runs every display frame. */
  trackPoints(now: number): void {
    const dt = Math.min(now - this.lastTick, 50)
    this.lastTick = now
    for (let i = 0; i < MAX_PLAYERS; i++) easeHitPoints(this.keepers[i].points, dt, this.isPresent(i, now))
  }

  /** Players in view now, as a bit mask. */
  presentMask(now: number): number {
    let mask = 0
    for (let i = 0; i < MAX_PLAYERS; i++) if (this.isPresent(i, now)) mask |= 1 << i
    return mask
  }

  update(deltaTime: number, now: number): void {
    const f = deltaTime / FRAME_MS
    const present = this.presentMask(now)
    // With nobody in view the round pauses; the shell asks the kids to come back
    const target = present ? 1 : 0
    this.presence += (target - this.presence) * Math.min(1, 0.15 * f)
    if (Math.abs(target - this.presence) < 0.01) this.presence = target
    const dt = deltaTime * this.presence
    this.clock += dt

    const second = Math.ceil(this.remaining / 1000)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      if (second <= TICK_FROM_S && second > 0) this.events.tick(second)
    }
    if (this.fasterSaid < FASTER_AT.length && this.clock >= FASTER_AT[this.fasterSaid]) {
      this.fasterSaid++
      this.events.faster()
    }

    const b = this.ball
    const age = this.clock - b.at
    switch (b.phase) {
      case 'idle':
        if (this.clock >= this.nextShotAt && present && this.presence === 1 && this.remaining > this.tuning.aimMs + this.flightMs()) {
          this.aim(present)
        }
        break
      case 'aim':
        // The ring follows the kid until the kick, so the aim is fair also when they step
        this.placeTarget(b)
        if (age >= this.tuning.aimMs) {
          b.phase = 'fly'
          b.at = this.clock
          this.events.kick(b)
        }
        break
      case 'fly': {
        const p = Math.min(1, age / b.flight)
        this.project(b, p)
        b.spin += 0.12 * f * (b.kind === 'curve' ? 2 : 1)
        if (p >= this.tuning.blockFrom && this.presence > 0.5 && !b.blocked) this.checkBlock(b, present)
        if (p >= 1) this.arrive(b)
        break
      }
      case 'saved':
        // Bounces back to the field, smaller and smaller
        b.x += b.vx * f
        b.y += b.vy * f
        b.vy += 0.5 * f
        b.r *= Math.pow(0.975, f)
        b.spin += 0.3 * f
        if (age >= AFTER_MS) this.endShot()
        break
      case 'goal':
        // Flies past the player into the net, bigger and bigger
        b.r *= Math.pow(1.03, f)
        b.y += 1.5 * f
        if (age >= AFTER_MS) this.endShot()
        break
    }
    for (const k of this.keepers) {
      for (const pt of k.points) {
        pt.lastX = pt.x
        pt.lastY = pt.y
      }
    }
  }

  /** Flight time now: slow at the start, a little faster through the round. */
  private flightMs(): number {
    const { flightStartMs, flightEndMs } = this.tuning
    return flightStartMs + (flightEndMs - flightStartMs) * this.progress
  }

  private endShot(): void {
    this.ball.phase = 'idle'
    const { gapStartMs, gapEndMs } = this.tuning
    this.nextShotAt = this.clock + gapStartMs + (gapEndMs - gapStartMs) * this.progress
  }

  /** Picks the next kid and the kind of shot, and shows the ring. */
  private aim(present: number): void {
    const b = this.ball
    // Take turns when two kids play; else the one in view
    const next = (b.target + 1) % MAX_PLAYERS
    b.target = present & (1 << next) ? next : present & (1 << b.target) ? b.target : (present & 1 ? 0 : 1)
    if (this.keepers[b.target].anchors.torso === 0) return
    this.shots++
    b.kind = this.pickKind()
    b.phase = 'aim'
    b.at = this.clock
    b.flight = this.flightMs() * (b.kind === 'wide' ? 1.1 : 1)
    b.blocked = false
    b.depth = 1
    b.spin = Math.random() * Math.PI * 2
    const side = this.side
    b.kickX = this.width / 2 + (Math.random() - 0.5) * Math.min(this.width * 0.3, this.height * 0.4)
    b.kickY = this.vanishY + this.height * 0.08
    b.curve = b.kind === 'curve' ? -side * this.keepers[b.target].anchors.torso * (2 + Math.random()) : 0
    b.arc = (b.kind === 'high' ? 0.45 : b.kind === 'low' ? 0.1 : 0.25) * this.height
    this.placeTarget(b)
    this.project(b, 0)
    this.events.aim(b, this.shots === 1)
    if (b.kind === 'curve' && !this.curveSaid) {
      this.curveSaid = true
      this.events.curve()
    } else if (b.kind === 'wide' && !this.wideSaid) {
      this.wideSaid = true
      this.events.wide()
    }
  }

  /** Picks the kind of the next shot, and its side and spread, kept while the ring follows the kid. */
  private pickKind(): ShotKind {
    this.side = Math.random() < 0.5 ? -1 : 1
    this.spreadA = Math.random()
    this.spreadB = Math.random()
    // The first shots go where every kid can reach: the body, then the head and the hands
    if (this.shots <= 2) return 'easy'
    const kinds: ShotKind[] = ['high', 'side', 'low', 'easy', 'high', 'side']
    const { wideFromMs, curveFromMs } = this.tuning
    // A seated kid cannot step or dive: no wide shots
    const wide = this.clock >= wideFromMs && !this.seated
    if (wide) kinds.push('wide')
    if (this.clock >= curveFromMs && this.shots % 3 === 0) return 'curve'
    if (wide && !this.wideSaid) return 'wide'
    return kinds[Math.floor(Math.random() * kinds.length)]
  }

  /** The arrival spot of the ball, from the body of the target kid, in torso units. */
  private placeTarget(b: Ball): void {
    const k = this.keepers[b.target]
    const a = k.anchors
    const t = a.torso
    const side = this.side
    const u = this.spreadA
    const v = this.spreadB
    let x: number
    let y: number
    switch (b.kind) {
      case 'easy':
        // The chest, or the head on the second shot
        x = this.shots % 2 === 1 ? (a.shoulderX + a.hipX) / 2 + side * t * 0.15 : a.noseX + side * t * 0.15
        y = this.shots % 2 === 1 ? a.shoulderY + t * 0.3 : a.noseY - t * 0.05
        break
      case 'high':
        x = a.shoulderX + side * t * (0.6 + u * 0.35)
        y = a.shoulderY - t * (0.45 + v * 0.35)
        break
      case 'side':
      case 'curve':
        x = a.shoulderX + side * t * (0.75 + u * 0.3)
        y = a.shoulderY + t * (v * 0.35)
        break
      case 'low':
        if (this.seated) {
          // Seated, the legs do not block: beside the lap, where the hands reach down to
          x = a.hipX + side * t * (0.3 + u * 0.3)
          y = a.hipY - t * (0.15 - v * 0.2)
        } else {
          x = a.hipX + side * t * (0.35 + u * 0.3)
          y = a.hipY + t * (0.45 + v * 0.35)
        }
        break
      case 'wide':
        // A step or a dive to the side
        x = a.shoulderX + side * t * (1.35 + u * 0.35)
        y = a.shoulderY + t * (0.05 + v * 0.3)
        break
    }
    const r = clamp(t * 0.34 * this.tuning.ballSize, 26, Math.min(this.width, this.height) * 0.1 * this.tuning.ballSize)
    b.radius = r
    b.tx = clamp(x, r + 8, this.width - r - 8)
    b.ty = clamp(y, HUD_TOP + r, this.height - HUD_BOTTOM - r)
  }

  /** Ball position at flight part p (0 kick, 1 at the player), with perspective. */
  private project(b: Ball, p: number): void {
    const vx = this.vanishX
    const vy = this.vanishY
    const scale = (d: number) => 1 / (1 + d * DEPTH)
    // World start: where the kick spot is when seen from the depth of the kicker
    const s1 = scale(1)
    const wx0 = vx + (b.kickX - vx) / s1
    const wy0 = vy + (b.kickY - vy) / s1
    const hump = Math.sin(Math.PI * p)
    const wx = wx0 + (b.tx - wx0) * p + b.curve * hump
    const wy = wy0 + (b.ty - wy0) * p - b.arc * hump
    const d = 1 - p
    const s = scale(d)
    b.depth = d
    b.x = vx + (wx - vx) * s
    b.y = vy + (wy - vy) * s
    b.r = b.radius * s
  }

  /** A body part on the ring (or moving through it) blocks the ball. */
  private checkBlock(b: Ball, present: number): void {
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const k = this.keepers[i]
      for (let n = 0; n < k.points.length; n++) {
        const pt = k.points[n]
        if (!pt.visible) continue
        const reach = b.radius + pt.radius
        if (segmentDistanceSq(b.tx, b.ty, pt.lastX, pt.lastY, pt.x, pt.y) > reach * reach) continue
        const part = POINT_PARTS[n]
        this.block(b, i, part === 'hand' || part === 'elbow' ? 'hand' : part === 'head' ? 'head' : 'leg')
        return
      }
      // The body: a big circle in the middle of the shoulders and hips
      const a = k.anchors
      if (!(present & (1 << i)) || a.torso === 0) continue
      const cx = (a.shoulderX + a.hipX) / 2
      const cy = (a.shoulderY + a.hipY) / 2
      const reach = b.radius + a.torso * 0.45
      if ((cx - b.tx) ** 2 + (cy - b.ty) ** 2 <= reach * reach) {
        this.block(b, i, 'body')
        return
      }
    }
  }

  private block(b: Ball, player: number, part: SavePart): void {
    b.blocked = true
    b.savedBy = player
    b.part = part
  }

  /** The ball reaches the player: saved when blocked, else into the net. */
  private arrive(b: Ball): void {
    b.at = this.clock
    if (b.blocked) {
      b.phase = 'saved'
      this.combo++
      this.bestCombo = Math.max(this.bestCombo, this.combo)
      this.keepers[b.savedBy].saves++
      const points = this.combo >= COMBO_BONUS_FROM ? 2 : 1
      this.score += points
      // Bounce back toward the field, away from the middle of the body
      const out = b.tx < this.width / 2 ? -1 : 1
      b.vx = out * (2 + Math.random() * 3)
      b.vy = -9 - Math.random() * 3
      this.events.save(b, points, this.combo)
    } else {
      b.phase = 'goal'
      this.combo = 0
      this.events.goal(b)
    }
  }

  /** Saves of all players. */
  get saves(): number {
    let n = 0
    for (const k of this.keepers) n += k.saves
    return n
  }
}
