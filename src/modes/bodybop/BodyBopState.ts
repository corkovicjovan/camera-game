import { playClock } from '../../game/playClock'
import { aimBodyPoints, newBodyPoints, POINT_PARTS, type BodyPart, type BodyPoints } from '../../game/bodyPoints'
import { easeHitPoints } from '../../game/hitPoints'
import { atLevel, type Level } from '../../game/level'
import { clamp, segmentDistanceSq } from '../../game/math'
import { FRAME_MS } from '../../game/types'
import { LM, MIN_VISIBILITY, type TrackedPerson } from '../../pose/PoseDetector'
import { coverRect } from '../../renderer/body'
import { LEVELS, type Tuning } from './levels'

export const ROUND_MS = 45_000
/** The last seconds tick. */
const TICK_FROM_S = 5
/** A combo of this many pops in a row or more gives 2 points a pop. */
export const COMBO_BONUS_FROM = 5

/**
 * When each part joins the game, in game ms: first hands and head, which every kid knows.
 * A part also needs the camera to see it (feet and knees are often out of the picture).
 */
const UNLOCK_MS: Record<BodyPart, number> = { hand: 0, head: 0, elbow: 6000, knee: 13000, foot: 20000 }
const PARTS: readonly BodyPart[] = ['hand', 'head', 'elbow', 'knee', 'foot']
/** Sitting down: the parts of the upper body only. */
const SEATED_PARTS: readonly BodyPart[] = ['hand', 'head', 'elbow']
/** Torso length as a share of the shoulder width, when a seated kid's hips are hidden. */
const SEATED_TORSO = 1.4
/** A part counts as in view when the camera saw it this recently. */
const PART_SEEN_MS = 1200
/** Bubble grow-in time: it cannot be popped before it is fully there. */
export const GROW_MS = 260
/** A bubble wobbles this long after a wrong part touched it. */
export const WOBBLE_MS = 500
/** The player counts as gone after this long without a pose; the game then waits. */
const LOST_MS = 500
/** Where the head point sits: on the nose, bigger than a hand (as in Balloon Battle). */
const HEAD = { lift: 0, size: 1.4 }
/** Room for the score at the top and the Back and sound buttons at the bottom of the screen, px. */
const HUD_TOP = 96
const HUD_BOTTOM = 72
const MAX_BUBBLES = 6
/** The landmark that must be well seen before the part of each point of BodyPoints is called. */
const CALL_LANDMARKS = [
  LM.leftWrist, LM.rightWrist, LM.nose, LM.leftElbow, LM.rightElbow, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle
]

export interface Bubble {
  active: boolean
  part: BodyPart
  x: number
  y: number
  r: number
  /** Game ms when it appeared, and how long it waits. */
  born: number
  life: number
  /** Game ms of the last wrong touch. */
  wobbleAt: number
  /** Bit per point of BodyPoints that was inside last frame, so a touch counts once. */
  inside: number
  phase: number
}

/** What happened during an update, for sounds, voice and effects. */
export interface BodyBopEvents {
  call(part: BodyPart, count: number): void
  pop(bubble: Bubble, points: number, combo: number): void
  wrong(bubble: Bubble, by: BodyPart): void
  expire(bubble: Bubble): void
  tick(secondsLeft: number): void
}

/** Where the body is on screen, px, from the last pose. */
interface Anchors {
  shoulderX: number
  shoulderY: number
  hipX: number
  hipY: number
  noseX: number
  noseY: number
  footY: number
  /** Shoulders to hips, px: the size unit for spawning. */
  torso: number
}

export class BodyBopState {
  width = 0
  height = 0
  /** Game time of this round in ms; stops while the player is gone. */
  clock = 0
  score = 0
  pops = 0
  combo = 0
  bestCombo = 0
  /** The part asked for now, null before the first call. */
  called: BodyPart | null = null
  /** Game ms of the last call, for the banner. */
  calledAt = -Infinity
  readonly points: BodyPoints = newBodyPoints()
  readonly bubbles: Bubble[] = []
  /** 1 while the player is in view, eases to 0 while they are gone. */
  presence = 1

  private readonly anchors: Anchors = { shoulderX: 0, shoulderY: 0, hipX: 0, hipY: 0, noseX: 0, noseY: 0, footY: 0, torso: 0 }
  private readonly partSeenAt: Record<BodyPart, number> = { hand: -Infinity, head: -Infinity, elbow: -Infinity, knee: -Infinity, foot: -Infinity }
  private seenAt = -Infinity
  private nextWaveAt = 0
  private waves = 0
  private lastSecond = 0
  private lastTick = playClock.now()
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)
  /**
   * The kid plays sitting down: only hand, head and elbow bubbles, nearer to the body, and the
   * knees and feet never touch a bubble. Set in reset().
   */
  private seated = false

  constructor(private readonly events: BodyBopEvents) {
    for (let i = 0; i < MAX_BUBBLES; i++) {
      this.bubbles.push({ active: false, part: 'hand', x: 0, y: 0, r: 0, born: 0, life: 0, wobbleAt: -Infinity, inside: 0, phase: 0 })
    }
  }

  get remaining(): number {
    return Math.max(0, ROUND_MS - this.clock)
  }

  get finished(): boolean {
    return this.clock >= ROUND_MS
  }

  /** Hand radius in px: grows with the body on screen, so near and far kids reach the same. */
  get handRadius(): number {
    return Math.max(18, this.anchors.torso * 0.16)
  }

  isPresent(now: number): boolean {
    return now - this.seenAt < LOST_MS
  }

  resize(width: number, height: number): void {
    if (this.width > 0 && this.height > 0) {
      const sx = width / this.width
      const sy = height / this.height
      for (const b of this.bubbles) {
        b.x *= sx
        b.y *= sy
        b.r *= Math.min(sx, sy)
      }
    }
    this.width = width
    this.height = height
    for (const pt of this.points) pt.visible = false
  }

  /** A new round at the age preset `level`; `seated`: the kid plays sitting down. */
  reset(level: Level, seated: boolean): void {
    this.seated = seated
    this.tuning = atLevel(LEVELS, level)
    this.clock = 0
    this.score = 0
    this.pops = 0
    this.combo = 0
    this.bestCombo = 0
    this.called = null
    this.calledAt = -Infinity
    this.nextWaveAt = 0
    this.waves = 0
    this.presence = 1
    this.lastSecond = Math.ceil(ROUND_MS / 1000)
    for (const b of this.bubbles) b.active = false
  }

  /** New body points from the camera. */
  setPlayer(person: TrackedPerson | null, aspect: number, now: number): void {
    if (!person) return
    const rect = coverRect(this.width, this.height, aspect)
    const lm = person.landmarks
    const sx = (x: number) => rect.x + x * rect.width
    const sy = (y: number) => rect.y + y * rect.height
    const a = this.anchors
    a.shoulderX = sx((lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2)
    a.shoulderY = sy((lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2)
    a.hipX = sx((lm[LM.leftHip].x + lm[LM.rightHip].x) / 2)
    a.hipY = sy((lm[LM.leftHip].y + lm[LM.rightHip].y) / 2)
    a.noseX = sx(lm[LM.nose].x)
    a.noseY = sy(lm[LM.nose].y)
    a.footY = sy(Math.max(lm[LM.leftAnkle].y, lm[LM.rightAnkle].y))
    a.torso = Math.max(40, Math.hypot(a.hipX - a.shoulderX, a.hipY - a.shoulderY))
    if (this.seated && (lm[LM.leftHip].visibility < MIN_VISIBILITY || lm[LM.rightHip].visibility < MIN_VISIBILITY)) {
      // A table or the chair hides the hips: their guess is poor, so size the body by the shoulders
      const shoulders = Math.hypot(sx(lm[LM.leftShoulder].x) - sx(lm[LM.rightShoulder].x), sy(lm[LM.leftShoulder].y) - sy(lm[LM.rightShoulder].y))
      a.torso = Math.max(40, shoulders * SEATED_TORSO)
    }
    if (aimBodyPoints(this.points, person, rect, this.handRadius, HEAD)) this.seenAt = now

    // A part may be called when the camera sees it well, inside the screen
    for (let k = 0; k < POINT_PARTS.length; k++) {
      const pt = this.points[k]
      if (pt.targetX < 0 || pt.targetX > this.width || pt.targetY < HUD_TOP || pt.targetY > this.height) continue
      if (lm[CALL_LANDMARKS[k]].visibility < MIN_VISIBILITY) continue
      this.partSeenAt[POINT_PARTS[k]] = now
    }
  }

  /** Eases the drawn points toward the camera positions; runs every display frame. */
  trackPoints(now: number): void {
    const dt = Math.min(now - this.lastTick, 50)
    this.lastTick = now
    easeHitPoints(this.points, dt, this.isPresent(now))
  }

  update(deltaTime: number, now: number): void {
    const f = deltaTime / FRAME_MS
    // A missing player pauses the round; the shell asks them to come back
    const target = this.isPresent(now) ? 1 : 0
    this.presence += (target - this.presence) * Math.min(1, 0.15 * f)
    if (Math.abs(target - this.presence) < 0.01) this.presence = target
    const dt = deltaTime * this.presence
    this.clock += dt

    const second = Math.ceil(this.remaining / 1000)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      if (second <= TICK_FROM_S && second > 0) this.events.tick(second)
    }

    let active = 0
    for (const b of this.bubbles) {
      if (!b.active) continue
      if (this.clock - b.born >= b.life) {
        b.active = false
        if (this.tuning.missBreaksCombo) this.combo = 0
        this.events.expire(b)
      } else {
        active++
      }
    }

    if (this.presence > 0.5) this.checkHits()

    if (active === 0) {
      if (this.nextWaveAt < 0) this.nextWaveAt = this.clock + this.tuning.waveGapMs
      if (this.clock >= this.nextWaveAt && this.remaining > 1500 && this.anchors.torso > 0 && this.presence === 1) {
        this.startWave(now)
        this.nextWaveAt = -1
      }
    }
  }

  private checkHits(): void {
    for (const b of this.bubbles) {
      if (!b.active || this.clock - b.born < GROW_MS) continue
      let inside = 0
      for (let k = 0; k < this.points.length; k++) {
        const pt = this.points[k]
        if (!pt.visible) continue
        const reach = b.r + pt.radius * 0.8
        if (segmentDistanceSq(b.x, b.y, pt.lastX, pt.lastY, pt.x, pt.y) > reach * reach) continue
        const part = POINT_PARTS[k]
        // Sitting down, a knee or a foot under a bubble is not a touch
        if (this.seated && (part === 'knee' || part === 'foot')) continue
        if (part === b.part) {
          this.pop(b)
          break
        }
        inside |= 1 << k
        // Only a new touch wobbles: a hand that rests by a knee bubble does not buzz
        if (!(b.inside & (1 << k))) {
          b.wobbleAt = this.clock
          this.events.wrong(b, part)
        }
      }
      b.inside = inside
    }
    for (const pt of this.points) {
      pt.lastX = pt.x
      pt.lastY = pt.y
    }
  }

  private pop(b: Bubble): void {
    b.active = false
    this.combo++
    this.bestCombo = Math.max(this.bestCombo, this.combo)
    this.pops++
    const points = this.combo >= COMBO_BONUS_FROM ? 2 : 1
    this.score += points
    this.events.pop(b, points, this.combo)
  }

  /** Calls a new part, not the last one, from the parts unlocked and in view. */
  private startWave(now: number): void {
    const choices = (this.seated ? SEATED_PARTS : PARTS).filter((p) => this.clock >= UNLOCK_MS[p] && now - this.partSeenAt[p] < PART_SEEN_MS)
    if (choices.length === 0) choices.push('hand')
    // A part that just joined comes first, so every kid gets to try it
    const fresh = choices.find((p) => UNLOCK_MS[p] > 0 && this.clock - UNLOCK_MS[p] < 4000 && p !== this.called)
    const others = choices.length > 1 ? choices.filter((p) => p !== this.called) : choices
    const part = fresh ?? others[Math.floor(Math.random() * others.length)]

    // The first waves have one bubble; then one on each side, except for the one head
    const count = part === 'head' || this.waves < this.tuning.singleWaves ? 1 : 2
    const first: -1 | 1 = Math.random() < 0.5 ? -1 : 1
    const progress = this.clock / ROUND_MS
    const { lifeStartMs, lifeEndMs } = this.tuning
    const life = lifeStartMs + (lifeEndMs - lifeStartMs) * progress
    for (let i = 0; i < count; i++) this.spawn(part, i === 0 ? first : (-first as -1 | 1), life + i * 300)
    this.waves++
    this.called = part
    this.calledAt = this.clock
    this.events.call(part, count)
  }

  /**
   * One bubble where `part` can reach on screen side `side` (-1 left, 1 right), placed from
   * the body in torso units, so it fits the kid on any screen.
   */
  private spawn(part: BodyPart, side: -1 | 1, life: number): void {
    const b = this.bubbles.find((b) => !b.active)
    if (!b) return
    const a = this.anchors
    const t = a.torso
    const rand = Math.random
    let x: number
    let y: number
    switch (part) {
      case 'hand':
        // Up and out, about an arm's length from the shoulder; sitting down, a bit nearer, as
        // the kid cannot step toward it
        x = this.seated
          ? a.shoulderX + side * t * (0.65 + rand() * 0.3)
          : a.shoulderX + side * t * (0.75 + rand() * 0.4)
        y = this.seated
          ? a.shoulderY - t * (0.5 * rand() - 0.1)
          : a.shoulderY - t * (0.6 * rand() - 0.15)
        break
      case 'head':
        // A little lean to the side; sitting down, a smaller one
        x = a.noseX + side * t * (this.seated ? 0.25 + rand() * 0.1 : 0.35 + rand() * 0.15)
        y = a.noseY - t * 0.05
        break
      case 'elbow':
        // Chicken wings: elbows out at shoulder height
        x = a.shoulderX + side * t * (0.75 + rand() * 0.15)
        y = a.shoulderY + t * (0.05 + rand() * 0.2)
        break
      case 'knee':
        // A knee lift: just below the hip
        x = a.hipX + side * t * (0.25 + rand() * 0.1)
        y = a.hipY + t * (0.25 + rand() * 0.1)
        break
      case 'foot':
        // A kick to the side
        x = a.hipX + side * t * (0.6 + rand() * 0.25)
        y = a.footY - t * (0.15 + rand() * 0.2)
        break
    }
    const r = clamp(t * this.tuning.bubbleSize, 30, Math.min(this.width, this.height) * this.tuning.maxBubbleSize)
    const left = r + 6
    const right = this.width - r - 6
    x = clamp(x, left, right)
    y = clamp(y, HUD_TOP + r, this.height - r - HUD_BOTTOM)
    // Near the screen edge both bubbles of a wave can land on one spot: move this one aside
    for (const other of this.bubbles) {
      if (!other.active || Math.hypot(other.x - x, other.y - y) >= r + other.r) continue
      const room = other.x + side * (r + other.r + 4)
      x = room >= left && room <= right ? room : other.x - side * (r + other.r + 4)
      if (x < left || x > right) return
    }
    b.active = true
    b.part = part
    b.r = r
    b.x = x
    b.y = y
    b.born = this.clock
    b.life = life
    b.wobbleAt = -Infinity
    b.inside = 0
    b.phase = rand() * Math.PI * 2
  }
}
