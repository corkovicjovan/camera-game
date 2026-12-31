import { atLevel, type Level as Age } from '../../game/level'
import { clamp } from '../../game/math'
import { Seen } from '../../game/playClock'
import { FRAME_MS } from '../../game/types'
import { LM, MIN_HAND_VISIBILITY, type TrackedPerson } from '../../pose/PoseDetector'
import { coverRect, type Rect } from '../../renderer/body'
import { LEVELS as AGES, type Tuning } from './levels'
import { PuffFlap } from './puff'

/*
 * Space Flap rules. The player is a rocket bird in space. Both arms flapping down lift the bird,
 * arms held out to the side glide, and leaning (or a step) to a side steers. Stars and big stars
 * float in from the right; space rocks make the bird dizzy for a moment. Nothing ends the round
 * early: it is gentle for small kids, and the clock is the only end.
 *
 * Space Flap: Puff (the menu card spaceflap-puff) plays the same game with the face: each puff
 * of the cheeks is a flap, a held puff glides (puff.ts), and the arms only move the wings.
 */

export const ROUND_MS = 60_000
/** A new level every this many ms: more stars and rocks, a little faster. */
export const LEVEL_MS = 20_000
export const LEVELS = 3
const TICK_FROM_S = 5

// Flight, in screen heights per second (fall and flap numbers per age preset are in levels.ts)
const GLIDE_GRAVITY = 0.12
const MAX_RISE = 0.9
const GLIDE_FALL = 0.1
/** Lift while dizzy, as a part of the normal lift. */
const DIZZY_LIFT = 0.5
/** Arm moves smaller than this per pose frame (radians) are camera noise, not a flap. */
const ARM_NOISE = 0.015
/** One arm alone lifts this much of a two-arm flap: small kids flap unevenly. */
const ONE_ARM = 0.35
/** Pose frames further apart than this do not make a flap (the player was out of view). */
const MAX_FRAME_GAP_MS = 250
/** Both arms between these angles (radians from hanging down) hold the wings out: a glide. */
const GLIDE_MIN = 1.0
const GLIDE_MAX = 2.3
/** A lean of one torso length moves the bird this many screen widths; a step moves it too. */
const LEAN_GAIN = 1.4
/**
 * Seated, the body stays in the chair and a lean of the shoulders is the only side move: a
 * stronger gain, so a lean of about a quarter torso reaches the edge of the screen.
 */
const SEATED_LEAN_GAIN = 2.4
/** Time constant of the bird's sideways move toward where the player steers. */
const STEER_MS = 170
/** The voice asks for flaps after this long on the ground without a flap. */
const FLAP_HINT_MS = 4500
/** The voice explains the lean once, at this game time. */
const LEAN_HINT_AT = 7000
/** The voice says how to fly at this game time, right after "Go!". */
const START_HINT_AT = 400
/** Room for the score at the top, px; the moon ground is this part of the screen height. */
const HUD_TOP = 92
export const GROUND = 0.1
/** A player counts as gone after this long without a pose. */
const LOST_MS = 500

/** Stars per spawn, ms between spawns, ms to cross the screen, and ms between rocks, per level. */
const STAR_EVERY_MS = [1300, 1100, 900]
const CROSS_MS = [7500, 6500, 5600]
const ROCK_EVERY_MS = [4400, 3300, 2600]
const BIG_EVERY_MS = 13_000
/** A row of stars along a wave, instead of one star, this often. */
const ROW_CHANCE = 0.3
const ROW_LENGTH = 4
const MAX_THINGS = 28

export type ThingKind = 'star' | 'big' | 'rock'

export interface Thing {
  active: boolean
  kind: ThingKind
  x: number
  y: number
  baseY: number
  r: number
  vx: number
  vy: number
  phase: number
  spin: number
  /** A rock that already hit the bird tumbles away and hits nothing more. */
  hit: boolean
}

export interface Bird {
  x: number
  y: number
  vy: number
  r: number
  /** Where the player steers, px. */
  targetX: number
  /** Wing angles from the player's arms, radians from hanging down. */
  wingLeft: number
  wingRight: number
  /** Recent lift, 0 to about 1, for the rocket flame. */
  thrust: number
  gliding: boolean
  onGround: boolean
  dizzyUntil: number
}

/** What happened during an update, for sounds, voice and effects. */
export interface FlapEvents {
  catchStar(thing: Thing, points: number, combo: number): void
  bump(thing: Thing): void
  flap(strength: number): void
  level(level: number): void
  hint(kind: 'start' | 'flap' | 'lean'): void
  tick(secondsLeft: number): void
}

/** Angle of the arm from hanging down (0) through out to the side (PI / 2) to up (PI), in screen px. */
function armAngle(person: TrackedPerson, shoulder: number, wrist: number, rect: Rect): number | null {
  const s = person.landmarks[shoulder]
  const w = person.landmarks[wrist]
  if (w.visibility < MIN_HAND_VISIBILITY || s.visibility < MIN_HAND_VISIBILITY) return null
  const dx = (w.x - s.x) * rect.width
  const dy = (w.y - s.y) * rect.height
  return Math.atan2(Math.abs(dx), dy)
}

export class FlapState {
  width = 0
  height = 0
  /** Game time of this round in ms; stops while the player is gone. */
  clock = 0
  score = 0
  stars = 0
  bumps = 0
  combo = 0
  bestCombo = 0
  level = 1
  readonly bird: Bird = {
    x: 0, y: 0, vy: 0, r: 30, targetX: 0, wingLeft: 0.3, wingRight: 0.3, thrust: 0, gliding: false, onGround: true, dizzyUntil: -Infinity
  }
  readonly things: Thing[] = []
  /** 1 while the player is in view, eases to 0 while they are gone. */
  presence = 1
  /** Space Flap: Puff: the cheeks fly the bird, not the arms; null in the arm game. */
  puff: PuffFlap | null = null
  /** Game ms of the last flap, and since when the bird sits on the ground. */
  lastFlapAt = 0
  groundSince = 0

  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(AGES, 1)
  /** Lean gain of this round: LEAN_GAIN, or SEATED_LEAN_GAIN for a kid who plays sitting down. */
  private leanGain = LEAN_GAIN
  private seenAt = -Infinity
  private poseAt = -Infinity
  private armLeft: number | null = null
  private armRight: number | null = null
  /** Lift from the arm swings since the last update, radians. */
  private pendingLift = 0
  private nextStarAt = 0
  private nextRockAt = 0
  private nextBigAt = 0
  private lastWhoosh = -Infinity
  private hintsSaid = 0
  private lastFlapHint = -Infinity
  private lastSecond = 0

  constructor(private readonly events: FlapEvents) {
    for (let i = 0; i < MAX_THINGS; i++) {
      this.things.push({ active: false, kind: 'star', x: 0, y: 0, baseY: 0, r: 0, vx: 0, vy: 0, phase: 0, spin: 0, hit: false })
    }
  }

  get remaining(): number {
    return Math.max(0, ROUND_MS - this.clock)
  }

  get finished(): boolean {
    return this.clock >= ROUND_MS
  }

  get groundY(): number {
    return this.height * (1 - GROUND)
  }

  isPresent(now: number): boolean {
    return now - this.seenAt < LOST_MS
  }

  isDizzy(): boolean {
    return this.clock < this.bird.dizzyUntil
  }

  resize(width: number, height: number): void {
    if (this.width > 0 && this.height > 0) {
      const sx = width / this.width
      const sy = height / this.height
      for (const t of this.things) {
        t.x *= sx
        t.y *= sy
        t.baseY *= sy
        t.vx *= sx
      }
      this.bird.x *= sx
      this.bird.y *= sy
      this.bird.targetX *= sx
    }
    const first = this.width === 0
    this.width = width
    this.height = height
    const b = this.bird
    b.r = clamp(Math.min(width, height) * 0.065, 24, 60)
    if (first) {
      // Before the first round: the bird waits on the ground in the middle
      b.x = b.targetX = width / 2
      b.y = this.groundY - b.r
    }
  }

  /**
   * A new round at the age preset `age` (the in-round `level` is another thing: 1 to LEVELS);
   * `seated` for a kid who plays sitting down; `puff` for Space Flap: Puff.
   */
  reset(age: Age, seated = false, puff = false): void {
    this.tuning = atLevel(AGES, age)
    if (puff) {
      this.puff ??= new PuffFlap()
      this.puff.reset()
    } else {
      this.puff = null
    }
    this.leanGain = seated ? SEATED_LEAN_GAIN : LEAN_GAIN
    this.clock = 0
    this.score = 0
    this.stars = 0
    this.bumps = 0
    this.combo = 0
    this.bestCombo = 0
    this.level = 1
    this.presence = 1
    this.lastFlapAt = 0
    this.groundSince = 0
    this.pendingLift = 0
    this.nextStarAt = 900
    this.nextRockAt = this.tuning.rocksFromMs
    this.nextBigAt = BIG_EVERY_MS * 0.6
    this.hintsSaid = 0
    this.lastFlapHint = -Infinity
    this.lastSecond = Math.ceil(ROUND_MS / 1000)
    const b = this.bird
    b.x = b.targetX = this.width / 2
    b.y = this.groundY - b.r
    b.vy = 0
    b.thrust = 0
    b.onGround = true
    b.dizzyUntil = -Infinity
    for (const t of this.things) t.active = false
  }

  private readonly pose = new Seen()

  /**
   * A new pose: arm swings make lift, arms out glide, the body and its lean steer. In Space
   * Flap: Puff, `face` (the blendshape scores of the player's face, null without one) flies
   * instead of the arms.
   */
  setPlayer(person: TrackedPerson | null, aspect: number, now: number, face: Readonly<Record<string, number>> | null = null): void {
    if (!person) return
    const rect = coverRect(this.width, this.height, aspect)
    const lm = person.landmarks
    this.seenAt = now
    const left = armAngle(person, LM.leftShoulder, LM.leftWrist, rect)
    const right = armAngle(person, LM.rightShoulder, LM.rightWrist, rect)
    const fresh = !this.pose.mark(now) && now - this.poseAt < MAX_FRAME_GAP_MS
    this.poseAt = now
    // The game clock runs from the first update of the round: before it, the face is the calm face
    if (this.puff) {
      const lift = this.puff.face(face, this.clock > 0)
      if (fresh) this.pendingLift += lift
    } else if (fresh && left !== null && right !== null && this.armLeft !== null && this.armRight !== null) {
      const downLeft = this.armLeft - left
      const downRight = this.armRight - right
      if (downLeft > ARM_NOISE && downRight > ARM_NOISE) this.pendingLift += (downLeft + downRight) / 2
      else this.pendingLift += Math.max(0, downLeft, downRight) * ONE_ARM
    }
    this.armLeft = left
    this.armRight = right
    const b = this.bird
    if (left !== null) b.wingLeft = left
    if (right !== null) b.wingRight = right
    b.gliding = this.puff ? this.puff.puffing : left !== null && right !== null &&
      left > GLIDE_MIN && left < GLIDE_MAX && right > GLIDE_MIN && right < GLIDE_MAX

    // Steer: where the body stands, plus the lean of the shoulders over the hips
    const shoulderX = rect.x + ((lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2) * rect.width
    const shoulderY = rect.y + ((lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2) * rect.height
    const hipX = rect.x + ((lm[LM.leftHip].x + lm[LM.rightHip].x) / 2) * rect.width
    const hipY = rect.y + ((lm[LM.leftHip].y + lm[LM.rightHip].y) / 2) * rect.height
    const torso = Math.max(30, Math.hypot(hipX - shoulderX, hipY - shoulderY))
    const lean = (shoulderX - hipX) / torso
    b.targetX = clamp((shoulderX + hipX) / 2 + lean * this.leanGain * this.width, b.r + 8, this.width - b.r - 8)
  }

  update(deltaTime: number, now: number): void {
    const f = deltaTime / FRAME_MS
    const target = this.isPresent(now) ? 1 : 0
    this.presence += (target - this.presence) * Math.min(1, 0.15 * f)
    if (Math.abs(target - this.presence) < 0.01) this.presence = target
    const dt = deltaTime * this.presence
    this.clock += dt
    const seconds = dt / 1000

    const second = Math.ceil(this.remaining / 1000)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      if (second <= TICK_FROM_S && second > 0) this.events.tick(second)
    }
    const level = Math.min(LEVELS, 1 + Math.floor(this.clock / LEVEL_MS))
    if (level !== this.level) {
      this.level = level
      this.events.level(level)
    }

    this.fly(seconds, f)
    this.spawn()
    this.moveThings(seconds, f)
    if (this.presence > 0.5) this.collide()
    this.hints()
  }

  private fly(seconds: number, f: number): void {
    const b = this.bird
    const h = this.height
    // A missing player does not flap: the lift waits for them
    const lift = this.presence > 0.5 ? this.pendingLift * (this.isDizzy() ? DIZZY_LIFT : 1) : 0
    this.pendingLift = 0
    if (lift > 0) {
      // A flap first brakes a fall, then pushes up; the push of one stroke adds up over its frames
      if (b.vy > 0) b.vy *= 0.6
      b.vy -= lift * this.tuning.flapLift * h
    }
    if (lift > 0.05) {
      this.lastFlapAt = this.clock
      if (this.clock - this.lastWhoosh > 220) {
        this.lastWhoosh = this.clock
        this.events.flap(Math.min(1, lift))
      }
    }
    b.thrust = Math.max(Math.min(1.2, lift * 2), b.thrust * Math.pow(0.9, f))
    const glide = b.gliding && b.vy > 0
    b.vy += (glide ? GLIDE_GRAVITY : this.tuning.gravity) * h * seconds
    b.vy = clamp(b.vy, -MAX_RISE * h, (glide ? GLIDE_FALL : this.tuning.maxFall) * h)
    b.y += b.vy * seconds
    const top = HUD_TOP + b.r
    if (b.y < top) {
      b.y = top
      b.vy = Math.max(0, b.vy)
    }
    const floor = this.groundY - b.r
    if (b.y >= floor) {
      if (!b.onGround) this.groundSince = this.clock
      b.y = floor
      b.vy = 0
      b.onGround = true
    } else {
      b.onGround = false
    }
    b.x += (b.targetX - b.x) * (1 - Math.exp((-seconds * 1000) / STEER_MS))
  }

  /** Stars (one or a wavy row), big stars high up, and rocks, from the right edge. */
  private spawn(): void {
    if (this.remaining < 1500 || this.presence < 1) return
    const lvl = this.level - 1
    const b = this.bird
    const top = HUD_TOP + b.r
    const bottom = this.groundY - b.r * 1.2
    if (this.clock >= this.nextStarAt) {
      this.nextStarAt = this.clock + STAR_EVERY_MS[lvl] * (0.8 + Math.random() * 0.4)
      const r = b.r * 0.75
      if (Math.random() < ROW_CHANCE) {
        // A row along a wave: fly up and down through it
        const y0 = top + (bottom - top) * (0.25 + Math.random() * 0.5)
        const amp = (bottom - top) * 0.2
        const gap = r * 3
        for (let i = 0; i < ROW_LENGTH; i++) this.add('star', this.width + r + i * gap, y0 + Math.sin(i * 1.1) * amp, r)
        this.nextStarAt += STAR_EVERY_MS[lvl]
      } else {
        this.add('star', this.width + r, top + (bottom - top) * Math.random(), r)
      }
    }
    if (this.clock >= this.nextBigAt) {
      this.nextBigAt = this.clock + BIG_EVERY_MS
      // High up: it takes a few strong flaps
      this.add('big', this.width + b.r, top + (bottom - top) * Math.random() * 0.3, b.r * 1.05)
    }
    if (this.clock >= this.nextRockAt) {
      this.nextRockAt = this.clock + ROCK_EVERY_MS[lvl] * this.tuning.rockGap * (0.8 + Math.random() * 0.4)
      const r = b.r * (0.85 + Math.random() * 0.3)
      let y = top + (bottom - top) * Math.random()
      // Never right on a star that just came in
      for (const t of this.things) {
        if (t.active && t.kind !== 'rock' && t.x > this.width - r * 4 && Math.abs(t.baseY - y) < r + t.r) {
          y = t.baseY < (top + bottom) / 2 ? Math.min(bottom, t.baseY + r * 3) : Math.max(top, t.baseY - r * 3)
        }
      }
      this.add('rock', this.width + r, y, r)
    }
  }

  private add(kind: ThingKind, x: number, y: number, r: number): void {
    const t = this.things.find((t) => !t.active)
    if (!t) return
    t.active = true
    t.kind = kind
    t.x = x
    t.y = t.baseY = y
    t.r = r
    t.vx = -(this.width + 4 * r) / (CROSS_MS[this.level - 1] * this.tuning.crossTime / 1000) * (kind === 'rock' ? 0.85 : 1)
    t.vy = 0
    t.phase = Math.random() * Math.PI * 2
    t.spin = 0
    t.hit = false
  }

  private moveThings(seconds: number, f: number): void {
    for (const t of this.things) {
      if (!t.active) continue
      t.x += t.vx * seconds
      if (t.hit) {
        t.vy += 0.4 * f
        t.y += t.vy * f
        t.spin += 0.2 * f
      } else {
        t.phase += seconds * (t.kind === 'rock' ? 1.2 : 2.4)
        t.y = t.baseY + Math.sin(t.phase) * t.r * 0.35
        t.spin += (t.kind === 'rock' ? 0.01 : 0.03) * f
      }
      if (t.x < -t.r * 2 || t.y > this.height + t.r * 2) t.active = false
    }
  }

  private collide(): void {
    const b = this.bird
    for (const t of this.things) {
      if (!t.active || t.hit) continue
      const reach = b.r * 0.8 + t.r * 0.75 * (t.kind === 'rock' ? 1 : this.tuning.starReach)
      if ((t.x - b.x) ** 2 + (t.y - b.y) ** 2 > reach * reach) continue
      if (t.kind === 'rock') {
        if (this.isDizzy()) continue
        // A soft bump: the bird spins for a moment, the rock tumbles away
        b.dizzyUntil = this.clock + this.tuning.dizzyMs
        b.vy = Math.max(b.vy, 0.15 * this.height)
        t.hit = true
        t.vx = -Math.abs(t.vx) * 1.4
        t.vy = -4
        this.combo = 0
        this.bumps++
        this.events.bump(t)
      } else {
        t.active = false
        const points = t.kind === 'big' ? 3 : 1
        this.combo++
        this.bestCombo = Math.max(this.bestCombo, this.combo)
        this.stars++
        this.score += points
        this.events.catchStar(t, points, this.combo)
      }
    }
  }

  /** How to fly, once at the start; the lean once; flaps when the bird sits still on the ground. */
  private hints(): void {
    if (this.hintsSaid === 0 && this.clock >= START_HINT_AT) {
      this.hintsSaid = 1
      this.events.hint('start')
    } else if (this.hintsSaid === 1 && this.clock >= LEAN_HINT_AT) {
      this.hintsSaid = 2
      this.events.hint('lean')
    }
    const b = this.bird
    if (b.onGround && this.clock - this.lastFlapAt > FLAP_HINT_MS && this.clock - this.groundSince > FLAP_HINT_MS &&
      this.clock - this.lastFlapHint > FLAP_HINT_MS * 2) {
      this.lastFlapHint = this.clock
      this.events.hint('flap')
    }
  }
}
