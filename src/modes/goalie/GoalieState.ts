import { aimBodyPoints, newBodyPoints, POINT_PARTS, type BodyPoints } from '../../game/bodyPoints'
import { atLevel, type Level } from '../../game/level'
import { easeHitPoints } from '../../game/hitPoints'
import { clamp, segmentDistanceSq } from '../../game/math'
import { FRAME_MS } from '../../game/types'
import { LM, type TrackedPerson } from '../../pose/PoseDetector'
import type { Rect } from '../../renderer/body'
import { LEVELS, type Tuning } from './levels'
import { MAX_PLAYERS } from './meta'

/*
 * Goalie rules. We look over the shoulder of a kicker at a goal in the middle of the field. The
 * kid stands in that goal and faces us, as the camera sees them. The kicker shoots one ball at a
 * time toward the goal. A ring on the goal shows where the ball will arrive (the aim hint). The
 * ball counts as saved when a hand, the head, an elbow, a knee, a foot or the body of the kid in
 * the goal is on the ring while the ball arrives. A friend can join: the kids then take turns
 * in the goal.
 *
 * The camera picture is scaled and moved so that the kid in the goal stands on the goal line in
 * the middle of the goal (`view`). It is placed between the shots and held still during a shot,
 * so during a shot the drawn kid moves only when the real kid moves, and in the same direction
 * as in a mirror.
 */

export const ROUND_MS = 60_000
export { MAX_PLAYERS }
/** The last seconds tick. */
const TICK_FROM_S = 5
/** How long a saved or missed ball stays on screen. */
export const AFTER_MS = 750
/** The voice says "Faster!" at these game ms. */
const FASTER_AT = [20_000, 40_000]
/** From this many saves in a row on, a save gives 2 points. */
export const COMBO_BONUS_FROM = 5
/** A player counts as gone after this long without a pose. */
const LOST_MS = 500
/** Where the head point sits: on the forehead, bigger than a hand. */
const HEAD = { lift: 0.03, size: 1.5 }
/** Shoulders to hips of the kid in the goal, in goal heights: the kid's head is at about 3/4 of the goal. */
export const KID_TORSO = 0.22
/** Between the shots the camera picture moves to its new place with this time constant, ms. */
const VIEW_EASE_MS = 150
/** The kick waits this long at most for the kid in the goal to come to the middle, ms. */
const SETTLE_MS = 1000
/** Without seen ankles, the feet are this many torsos below the hips. */
const LEGS = 1.7

/** What blocked the ball: for the popup and the voice. */
export type SavePart = 'hand' | 'head' | 'body' | 'leg'

export type ShotKind = 'easy' | 'high' | 'side' | 'low' | 'wide' | 'curve'

/**
 * The field seen from behind the kicker, in screen px. A world point has a sideways place
 * (px at the goal, from the middle), a height above the grass (px at the goal) and a scale:
 * 1 on the goal line, `near` at the kick spot. See `onScreen`.
 */
export interface Pitch {
  /** The middle of the goal, and the vanishing point of the field. */
  cx: number
  horizon: number
  /** The grass at the goal: the bottom of the posts. */
  line: number
  goalWidth: number
  goalHeight: number
  /** The ball at the kick spot is this many times bigger than at the goal. */
  near: number
}

/** Where things are on a screen of `width` x `height` px. */
export function pitchLayout(width: number, height: number): Pitch {
  // On a phone held upright the goal comes down a little, below the score
  const low = clamp((height / Math.max(1, width) - 1) * 0.07, 0, 0.08)
  const horizon = height * (0.27 + low)
  const line = height * (0.5 + low)
  const room = width * 0.94
  // A wide goal on a wide screen; on a phone held upright the goal fills the width
  const goalHeight = Math.min(height * 0.4, room / 1.3)
  const goalWidth = Math.min(goalHeight * 2.2, room)
  // The ball lies at the kick spot with its grass 9/10 down the screen
  const near = (height * 0.9 - horizon) / (line - horizon)
  return { cx: width / 2, horizon, line, goalWidth, goalHeight, near }
}

/** Screen x of a world point `x` px across at scale `s`. */
export function screenX(pitch: Pitch, x: number, s: number): number {
  return pitch.cx + x * s
}

/** Screen y of a world point `height` px above the grass at scale `s`. */
export function screenY(pitch: Pitch, height: number, s: number): number {
  return pitch.horizon + (pitch.line - pitch.horizon - height) * s
}

export interface Ball {
  /** aim: the ring shows; fly: on its way; saved / goal: the end of the shot; idle: no ball. */
  phase: 'idle' | 'aim' | 'fly' | 'saved' | 'goal'
  /** Game ms when the phase started. */
  at: number
  flight: number
  kind: ShotKind
  /** Player number the ball is aimed at: the kid in the goal. */
  target: number
  /** Arrival spot on the goal, px, and the ball radius there. The kick spot is in front of the middle of the goal. */
  tx: number
  ty: number
  radius: number
  /** Arc height and sideways curve in world px at the middle of the flight. */
  arc: number
  curve: number
  /** Drawn position and size, and the grass under it (y), px. */
  x: number
  y: number
  r: number
  ground: number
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

/** Where a body is on screen, px, from the last pose, as drawn in the goal. */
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

/** Where a body is in the camera picture: x in picture widths, feet and torso in picture heights. */
interface Seen {
  x: number
  feet: number
  torso: number
}

export interface Keeper {
  readonly points: BodyPoints
  readonly anchors: Anchors
  readonly seen: Seen
  seenAt: number
  saves: number
}

function newKeeper(): Keeper {
  return {
    points: newBodyPoints(),
    anchors: { shoulderX: 0, shoulderY: 0, hipX: 0, hipY: 0, noseX: 0, noseY: 0, torso: 0 },
    seen: { x: 0.5, feet: 1, torso: 0 },
    seenAt: -Infinity,
    saves: 0
  }
}

export class GoalieState {
  width = 0
  height = 0
  pitch: Pitch = pitchLayout(0, 0)
  /** The camera picture on screen: the kid in the goal stands on the goal line, in the middle. */
  readonly view: Rect = { x: 0, y: 0, width: 0, height: 0 }
  /** Game time of this round in ms; stops while every player is gone. */
  clock = 0
  score = 0
  shots = 0
  combo = 0
  bestCombo = 0
  /** Players who were in view during this round. */
  joined = 0
  /** The kid who stands in the goal now (the next ball is theirs). */
  goalie = 0
  readonly keepers: Keeper[] = Array.from({ length: MAX_PLAYERS }, newKeeper)
  readonly ball: Ball = {
    phase: 'idle', at: 0, flight: 0, kind: 'easy', target: 0, tx: 0, ty: 0, radius: 0,
    arc: 0, curve: 0, x: 0, y: 0, r: 0, ground: 0, spin: 0, blocked: false, savedBy: 0, part: 'hand', vx: 0, vy: 0
  }
  /** 1 while a player is in view, eases to 0 while all are gone. */
  presence = 1
  /** The numbers of the age preset, see levels.ts; set in reset(). The renderer reads the aim time. */
  tuning: Tuning = atLevel(LEVELS, 1)
  /** Seated play (set in reset): every ball comes within arm reach, no step or dive. */
  seated = false

  private nextShotAt = 0
  /** Players in view at the last update, as a bit mask. */
  private present = 0
  /** The kid in the goal stands in the middle of it. */
  private settled = false
  /** Width / height of the camera picture. */
  private aspect = 4 / 3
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

  /** The picture holds still from the run-up to the end of the flight. */
  get viewHeld(): boolean {
    return this.ball.phase === 'aim' || this.ball.phase === 'fly'
  }

  isPresent(i: number, now: number): boolean {
    return now - this.keepers[i].seenAt < LOST_MS
  }

  /** Hand radius in px of one player: grows with the body in the goal. */
  handRadius(keeper: Keeper): number {
    return Math.max(this.pitch.goalHeight * 0.03, keeper.anchors.torso * 0.17)
  }

  resize(width: number, height: number): void {
    const old = this.pitch
    const pitch = pitchLayout(width, height)
    const b = this.ball
    if (old.goalHeight > 0 && b.phase !== 'idle') {
      // Keep the shot where it was on the goal
      const k = pitch.goalHeight / old.goalHeight
      const x = (v: number) => pitch.cx + (v - old.cx) * k
      const y = (v: number) => pitch.line - (old.line - v) * k
      b.tx = x(b.tx)
      b.ty = y(b.ty)
      b.x = x(b.x)
      b.y = y(b.y)
      b.radius *= k
      b.r *= k
      b.arc *= k
      b.curve *= k
    }
    this.width = width
    this.height = height
    this.pitch = pitch
    // The picture finds its new place at the next pose
    this.view.height = 0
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
    this.goalie = 0
    this.presence = 1
    this.nextShotAt = 1200
    this.fasterSaid = 0
    this.curveSaid = false
    this.wideSaid = false
    this.lastSecond = Math.ceil(ROUND_MS / 1000)
    this.ball.phase = 'idle'
    this.ball.target = 0
    for (const k of this.keepers) k.saves = 0
  }

  /** New body points from the camera, by player number; `aspect` is width / height of the picture. */
  setPlayers(players: readonly (TrackedPerson | null)[], aspect: number, now: number): void {
    this.aspect = aspect
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const person = players[i]
      if (person) this.see(this.keepers[i].seen, person, aspect)
    }
    if (this.view.height === 0) this.placeView(1)
    const rect = this.view
    if (rect.height === 0) return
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
      a.torso = Math.max(this.pitch.goalHeight * 0.1, Math.hypot(a.hipX - a.shoulderX, a.hipY - a.shoulderY))
      if (aimBodyPoints(k.points, person, rect, this.handRadius(k), HEAD)) {
        k.seenAt = now
        this.joined |= 1 << i
      }
    }
  }

  /** Where a body is in the camera picture. */
  private see(seen: Seen, person: TrackedPerson, aspect: number): void {
    const lm = person.landmarks
    const shoulderX = (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2
    const shoulderY = (lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2
    const hipX = (lm[LM.leftHip].x + lm[LM.rightHip].x) / 2
    const hipY = (lm[LM.leftHip].y + lm[LM.rightHip].y) / 2
    const torso = Math.hypot((hipX - shoulderX) * aspect, hipY - shoulderY)
    if (!(torso > 0.01)) return
    seen.x = (shoulderX + hipX) / 2
    seen.torso = torso
    const left = lm[LM.leftAnkle]
    const right = lm[LM.rightAnkle]
    seen.feet = left.visibility > 0.5 && right.visibility > 0.5 ? Math.max(left.y, right.y) + 0.02 : hipY + torso * LEGS
  }

  /**
   * Moves the camera picture toward its place for the kid in the goal: their body in the middle
   * of the goal, their feet on the goal line, their torso KID_TORSO goal heights long. `k` is
   * how far to move: 1 jumps there.
   */
  private placeView(k: number): void {
    // Before the kid in the goal was ever seen, the picture follows a kid who was
    let seen = this.keepers[this.goalie].seen
    if (seen.torso === 0) seen = this.keepers.find((keeper) => keeper.seen.torso > 0)?.seen ?? seen
    const p = this.pitch
    if (seen.torso === 0 || p.goalHeight === 0) return
    const height = (p.goalHeight * KID_TORSO) / seen.torso
    const width = height * this.aspect
    const v = this.view
    if (v.height === 0) k = 1
    v.x += (p.cx - seen.x * width - v.x) * k
    v.y += (p.line - seen.feet * height - v.y) * k
    v.width += (width - v.width) * k
    v.height += (height - v.height) * k
    this.settled = Math.abs(v.x + seen.x * v.width - p.cx) < p.goalWidth * 0.03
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
    this.present = present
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
    if (!this.viewHeld) {
      // The kid in the goal left: the other kid takes the goal
      if (!(present & (1 << this.goalie))) this.goalie = this.turn(this.goalie)
      this.placeView(1 - Math.exp(-deltaTime / VIEW_EASE_MS))
    }
    const age = this.clock - b.at
    switch (b.phase) {
      case 'idle':
        // After a change of kids, the kick waits until the new kid stands in the middle of the goal
        if (
          this.clock >= this.nextShotAt && (this.settled || this.clock >= this.nextShotAt + SETTLE_MS) &&
          present && this.presence === 1 && this.remaining > this.tuning.aimMs + this.flightMs()
        ) {
          this.aim()
        }
        break
      case 'aim':
        // The ring follows the kid until the kick, so the aim is fair also when they step
        this.placeTarget(b)
        this.project(b, 0)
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
        // Bounces back off the kid toward us, to the side
        b.x += b.vx * f
        b.y += b.vy * f
        b.vy += 0.6 * f
        b.r *= Math.pow(1.012, f)
        b.spin += 0.3 * f
        if (age >= AFTER_MS) this.endShot()
        break
      case 'goal':
        // Into the net behind the kid, smaller and smaller
        b.r *= Math.pow(0.985, f)
        b.y += 0.4 * f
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

  /** The kid in view who should be in the goal: `want` when in view, else the other one. */
  private turn(want: number): number {
    const other = (want + 1) % MAX_PLAYERS
    return this.present & (1 << want) || !(this.present & (1 << other)) ? want : other
  }

  private endShot(): void {
    const b = this.ball
    b.phase = 'idle'
    b.at = this.clock
    // Two kids take turns in the goal
    this.goalie = this.turn((b.target + 1) % MAX_PLAYERS)
    const { gapStartMs, gapEndMs } = this.tuning
    this.nextShotAt = this.clock + gapStartMs + (gapEndMs - gapStartMs) * this.progress
  }

  /** Picks the kind of shot for the kid in the goal, and shows the ring. */
  private aim(): void {
    const b = this.ball
    b.target = this.goalie
    if (this.keepers[b.target].anchors.torso === 0) return
    this.shots++
    b.kind = this.pickKind()
    b.phase = 'aim'
    b.at = this.clock
    b.flight = this.flightMs() * (b.kind === 'wide' ? 1.1 : 1)
    b.blocked = false
    b.spin = Math.random() * Math.PI * 2
    const side = this.side
    const goal = this.pitch.goalHeight
    b.curve = b.kind === 'curve' ? -side * this.keepers[b.target].anchors.torso * (2 + Math.random()) : 0
    b.arc = (b.kind === 'high' ? 0.5 : b.kind === 'low' ? 0.1 : 0.28) * goal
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

  /** The arrival spot of the ball on the goal, from the body of the kid in it, in torso units. */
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
    const p = this.pitch
    const size = this.tuning.ballSize
    const r = clamp(t * 0.34 * size, p.goalHeight * 0.05 * size, p.goalHeight * 0.13 * size)
    b.radius = r
    // Inside the goal mouth
    const half = p.goalWidth / 2
    b.tx = clamp(x, p.cx - half + r, p.cx + half - r)
    b.ty = clamp(y, p.line - p.goalHeight + r, p.line - r)
  }

  /**
   * Ball position at flight part p: 0 on the grass at the kick spot, 1 on the goal at (tx, ty).
   * The ball goes at an even speed in depth, so it shrinks fast at first, then slower.
   */
  private project(b: Ball, p: number): void {
    const pitch = this.pitch
    const s = 1 / (1 / pitch.near + (1 - 1 / pitch.near) * p)
    const hump = Math.sin(Math.PI * p)
    const x = (b.tx - pitch.cx) * p + b.curve * hump
    const height = b.radius + ((pitch.line - b.ty) - b.radius) * p + b.arc * hump
    b.x = screenX(pitch, x, s)
    b.y = screenY(pitch, height, s)
    b.r = b.radius * s
    b.ground = screenY(pitch, 0, s)
  }

  /** A body part of the kid in the goal on the ring (or moving through it) blocks the ball. */
  private checkBlock(b: Ball, present: number): void {
    const i = b.target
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
    if (!(present & (1 << i)) || a.torso === 0) return
    const cx = (a.shoulderX + a.hipX) / 2
    const cy = (a.shoulderY + a.hipY) / 2
    const reach = b.radius + a.torso * 0.45
    if ((cx - b.tx) ** 2 + (cy - b.ty) ** 2 <= reach * reach) this.block(b, i, 'body')
  }

  private block(b: Ball, player: number, part: SavePart): void {
    b.blocked = true
    b.savedBy = player
    b.part = part
  }

  /** The ball reaches the goal: saved when blocked, else into the net. */
  private arrive(b: Ball): void {
    b.at = this.clock
    if (b.blocked) {
      b.phase = 'saved'
      this.combo++
      this.bestCombo = Math.max(this.bestCombo, this.combo)
      this.keepers[b.savedBy].saves++
      const points = this.combo >= COMBO_BONUS_FROM ? 2 : 1
      this.score += points
      // Bounce back toward us, away from the middle of the goal
      const out = b.tx < this.pitch.cx ? -1 : 1
      b.vx = out * (3 + Math.random() * 3)
      b.vy = -8 - Math.random() * 3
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
