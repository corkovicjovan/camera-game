import { LM, type TrackedPerson } from '../../pose/PoseDetector'
import { coverRect } from '../../renderer/body'
import { FRAME_MS } from '../../game/types'

export type BalloonKind = 'own' | 'neutral' | 'gold' | 'ice' | 'spiky'

export const ROUND_MS = 60_000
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
/** Time constant for drawn hands between pose updates. */
const HAND_SMOOTHING_MS = 45
const MIN_VISIBILITY = 0.35
/** A body this far past the middle line (fraction of the screen width) is on the other side. */
const CROSS_MARGIN = 0.04
/** Being on the other side this long pauses the round; shorter crosses are ignored. */
const CROSS_MS = 450
/**
 * Both kids on the wrong side this long: they swapped for good, or the matching got them
 * wrong. Either way the colors go back to left = Blue, so the round never stays paused.
 */
const SWAP_GIVE_UP_MS = 2500
/** Longest gap between frames that the walking speed is carried over. */
const PREDICT_MS = 700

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

export interface HandPoint {
  visible: boolean
  x: number
  y: number
  /** Position at the last collision check: hands sweep a line, so fast swings still pop. */
  lastX: number
  lastY: number
  targetX: number
  targetY: number
  targetVisible: boolean
  radius: number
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
  /** Body middle in camera coordinates, to find the same kid in the next frame. */
  anchor: number
  anchorAt: number
  /** Sideways speed of the body middle, camera widths per ms. */
  velocity: number
  /** Since when the body stands on the other player's side, NaN when it does not. */
  crossedSince: number
  /** Left hand, right hand, head. */
  points: [HandPoint, HandPoint, HandPoint]
}

/** What happened during an update, for sounds and effects. */
export interface DuelEvents {
  pop(player: 0 | 1, balloon: Balloon, points: number): void
  spiky(player: 0 | 1, balloon: Balloon): void
  freeze(target: 0 | 1, balloon: Balloon): void
  tick(secondsLeft: number): void
  finalStretch(): void
}

function point(radius: number): HandPoint {
  return { visible: false, x: 0, y: 0, lastX: 0, lastY: 0, targetX: 0, targetY: 0, targetVisible: false, radius }
}

function player(): Player {
  return {
    score: 0, pops: 0, seenAt: -Infinity, frozenUntil: 0, stunnedUntil: 0, presence: 1,
    centerX: NaN, anchor: NaN, anchorAt: 0, velocity: 0, crossedSince: NaN,
    points: [point(1), point(1), point(1.4)]
  }
}

/** Squared distance from (px, py) to the segment (ax, ay)-(bx, by). */
function segmentDistanceSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  let t = lengthSq > 0 ? ((px - ax) * dx + (py - ay) * dy) / lengthSq : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const cx = ax + dx * t - px
  const cy = ay + dy * t - py
  return cx * cx + cy * cy
}

/** Middle of the shoulders and hips, in camera coordinates. */
function bodyCenter(person: TrackedPerson): number {
  const lm = person.landmarks
  return (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x + lm[LM.leftHip].x + lm[LM.rightHip].x) / 4
}

export class DuelState {
  width = 0
  height = 0
  /** Game time of this round in ms; stops while a player is gone. */
  clock = 0
  readonly players: [Player, Player] = [player(), player()]
  readonly balloons: Balloon[] = []
  /** Blue's share of the score, eased for the tug-of-war bar. */
  share = 0.5

  private spawnTimer = 0
  private lastSecond = 0
  private final = false
  private lastTick = performance.now()

  constructor(private readonly events: DuelEvents) {
    for (let i = 0; i < MAX_BALLOONS; i++) {
      this.balloons.push({
        active: false, side: 0, kind: 'own', variant: 0, x: 0, y: 0, baseX: 0, r: 0,
        speed: 0, phase: 0, wobble: 0, tilt: 0
      })
    }
  }

  get handRadius(): number {
    return Math.max(22, this.height * 0.045)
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

  reset(): void {
    this.clock = 0
    this.spawnTimer = 0
    this.lastSecond = Math.ceil(ROUND_MS / 1000)
    this.final = false
    this.share = 0.5
    for (const b of this.balloons) b.active = false
    for (const p of this.players) {
      p.score = 0
      p.pops = 0
      p.frozenUntil = 0
      p.stunnedUntil = 0
      p.presence = 1
      // Who is Blue is decided again from where the kids stand
      p.anchor = NaN
      p.crossedSince = NaN
    }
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

  /** The player has stood on the other player's side for a while. */
  isCrossed(i: 0 | 1, now: number): boolean {
    return now - this.players[i].crossedSince >= CROSS_MS
  }

  get finished(): boolean {
    return this.clock >= ROUND_MS
  }

  /**
   * Which person is which player. The frame is sorted left to right, so when the kids
   * cross or lean past each other the order flips; matching each body to where that
   * player stood last frame keeps every kid's hands and score their own.
   */
  private matchPeople(people: readonly TrackedPerson[], now: number): [TrackedPerson, TrackedPerson] | null {
    if (people.length < 2) return null
    const [blue, pink] = this.players
    if (Number.isNaN(blue.anchor) || Number.isNaN(pink.anchor)) return [people[0], people[1]]
    // Where each kid should be now if they keep walking: at the moment two kids cross,
    // the last positions alone cannot tell them apart
    const a0 = blue.anchor + blue.velocity * Math.min(now - blue.anchorAt, PREDICT_MS)
    const a1 = pink.anchor + pink.velocity * Math.min(now - pink.anchorAt, PREDICT_MS)
    let best: [TrackedPerson, TrackedPerson] = [people[0], people[1]]
    let bestCost = Infinity
    for (let i = 0; i < people.length; i++) {
      const ci = Math.abs(bodyCenter(people[i]) - a0)
      for (let j = 0; j < people.length; j++) {
        if (i === j) continue
        const cost = ci + Math.abs(bodyCenter(people[j]) - a1)
        if (cost < bestCost) {
          bestCost = cost
          best = [people[i], people[j]]
        }
      }
    }
    return best
  }

  /** New hand and head positions from the camera. */
  setPeople(people: readonly TrackedPerson[], aspect: number, now: number): void {
    const [blue, pink] = this.players
    if (now - blue.crossedSince >= SWAP_GIVE_UP_MS && now - pink.crossedSince >= SWAP_GIVE_UP_MS) {
      blue.anchor = pink.anchor = NaN
    }
    const matched = this.matchPeople(people, now)
    if (!matched) return
    const rect = coverRect(this.width, this.height, aspect)
    const r = this.handRadius
    const half = this.width / 2
    const margin = this.width * CROSS_MARGIN
    for (let i = 0; i < 2; i++) {
      const person = matched[i]
      const p = this.players[i]
      const center = bodyCenter(person)
      const dt = now - p.anchorAt
      p.velocity = Number.isNaN(p.anchor) || dt <= 0 || dt > PREDICT_MS ? 0 : p.velocity * 0.5 + ((center - p.anchor) / dt) * 0.5
      p.anchor = center
      p.anchorAt = now
      p.centerX = rect.x + center * rect.width
      const crossed = i === 0 ? p.centerX > half + margin : p.centerX < half - margin
      if (!crossed) p.crossedSince = NaN
      else if (Number.isNaN(p.crossedSince)) p.crossedSince = now
      const lm = person.landmarks
      let seen = false
      for (let k = 0; k < 3; k++) {
        const pt = p.points[k]
        let x: number, y: number, visible: boolean
        if (k === 2) {
          const nose = lm[LM.nose]
          x = nose.x
          y = nose.y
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
        pt.radius = k === 2 ? r * 1.4 : r
        pt.targetX = rect.x + x * rect.width
        pt.targetY = rect.y + y * rect.height
        pt.targetVisible = visible
        if (visible) seen = true
      }
      if (seen) p.seenAt = now
    }
  }

  /** Eases the drawn hands toward the camera positions; runs every display frame. */
  trackHands(now: number): void {
    const dt = Math.min(now - this.lastTick, 50)
    this.lastTick = now
    const k = 1 - Math.exp(-dt / HAND_SMOOTHING_MS)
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
          pt.visible = true
          continue
        }
        pt.x += (pt.targetX - pt.x) * k
        pt.y += (pt.targetY - pt.y) * k
      }
    }
  }

  update(deltaTime: number, now: number): void {
    const f = deltaTime / FRAME_MS

    // A missing player pauses the round gently; the shell asks them to come back
    let pace = 1
    for (let i = 0; i < 2; i++) {
      const p = this.players[i]
      const side = i as 0 | 1
      const target = this.isPresent(side, now) && !this.isCrossed(side, now) ? 1 : 0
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

    // Balloons come in mirrored pairs, so both sides get the same chances
    const progress = Math.min(1, this.clock / ROUND_MS)
    const interval = this.final ? 520 : 900 - progress * 220
    this.spawnTimer += deltaTime * pace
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

    for (let i = 0; i < 2; i++) this.checkHits(i as 0 | 1)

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
    const canPop = p.presence > 0.5 && !this.isFrozen(i) && !this.isStunned(i)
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
      p.stunnedUntil = this.clock + STUN_MS
      this.events.spiky(i, b)
      return
    }
    const points = POINTS[b.kind]
    p.score += points
    p.pops++
    this.events.pop(i, b, points)
    if (b.kind === 'ice') {
      const other = (1 - i) as 0 | 1
      const target = this.players[other]
      target.frozenUntil = Math.max(target.frozenUntil, this.clock) + FREEZE_MS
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
    // No specials in the first seconds: everybody learns the basics first
    if (this.clock < 5000 && kind !== 'own' && kind !== 'neutral') kind = 'own'

    const half = this.width / 2
    const big = kind === 'gold' ? 1.1 : kind === 'spiky' ? 0.95 : 0.8 + Math.random() * 0.4
    const r = Math.min(this.height * 0.068, half * 0.2) * big
    const wobble = r * (0.25 + Math.random() * 0.5)
    const margin = r + wobble + 8
    const x = margin + Math.random() * Math.max(0, half - margin * 2)
    const speed = (kind === 'gold' ? 0.0058 : 0.0034 + Math.random() * 0.0022) * (1.15 - big * 0.2)
    const variant = Math.floor(Math.random() * 2)
    const phase = Math.random() * Math.PI * 2
    this.spawn(0, kind, variant, x, r, speed, phase, wobble)
    this.spawn(1, kind, variant, this.width - x, r, speed, phase + Math.PI, wobble)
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
