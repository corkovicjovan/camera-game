import { LANDMARK_COUNT, MIN_VISIBILITY, type TrackedPerson } from '../../pose/PoseDetector'
import { PART_COUNT, PoseAngles } from '../../pose/poseMatch'
import { coverRect } from '../../renderer/body'
import { FRAME_MS } from '../../game/types'
import { boldness, JOINT_COUNT, match, MID_HIP, MID_SHOULDER } from './pose'

export type Phase = 'show' | 'pose' | 'freeze' | 'copy' | 'result'

/** Turns in a round: each player leads this many times. */
export const TURNS_EACH = 5
export const TURNS = TURNS_EACH * 2

/** Phase lengths in ms. */
export const SHOW_MS = 1100
export const BEAT_MS = 800
export const POSE_MS = BEAT_MS * 3
export const FREEZE_MS = 800
export const COPY_MS = 4000
export const RESULT_MS = 1400

/** Match levels. */
export const GOOD = 0.6
export const GREAT = 0.8
/** Holding a great match this long ends the copy early. */
const GREAT_HOLD_MS = 700
/** A leader pose this far from just standing earns a bonus point. */
const BOLD = 0.2

export const GREAT_POINTS = 3
export const GOOD_POINTS = 2
export const BOLD_POINTS = 1

export type Grade = 'great' | 'good' | 'try'

/** A player counts as gone after this long without a pose. */
const LOST_MS = 600
/** Share of each new pose frame in the smoothed joints: less jitter for the match. */
const POSE_SMOOTHING = 0.6
/** Time constants for the drawn joints and the match meter. */
const DRAW_SMOOTHING_MS = 50
const METER_SMOOTHING_MS = 180

export interface Player {
  score: number
  /** Joints in screen px (x, y pairs): smoothed camera values, and eased for drawing. */
  readonly target: Float32Array
  readonly drawn: Float32Array
  readonly seen: Uint8Array
  hasPose: boolean
  seenAt: number
  readonly angles: PoseAngles
}

/** What happened during an update, for sounds and effects. */
export interface MirrorEvents {
  turnStart(leader: 0 | 1, turn: number): void
  beat(count: number): void
  freeze(leader: 0 | 1, bold: boolean): void
  copyStart(copier: 0 | 1): void
  matched(copier: 0 | 1): void
  result(copier: 0 | 1, grade: Grade, points: number): void
}

function player(): Player {
  return {
    score: 0,
    target: new Float32Array(JOINT_COUNT * 2),
    drawn: new Float32Array(JOINT_COUNT * 2),
    seen: new Uint8Array(JOINT_COUNT),
    hasPose: false,
    seenAt: -Infinity,
    angles: new PoseAngles()
  }
}

function setMid(joints: Float32Array, seen: Uint8Array, mid: number, a: number, b: number): void {
  joints[mid * 2] = (joints[a * 2] + joints[b * 2]) / 2
  joints[mid * 2 + 1] = (joints[a * 2 + 1] + joints[b * 2 + 1]) / 2
  seen[mid] = seen[a] && seen[b] ? 1 : 0
}

export class MirrorState {
  width = 0
  height = 0
  readonly players: [Player, Player] = [player(), player()]

  turn = 0
  phase: Phase = 'show'
  /** Time in the current phase, ms; stops while the players are gone. */
  phaseTime = 0
  /** True once the round runs (after the shell's countdown). */
  running = false
  /** 1 while the player whose turn it is (see `active`) is in view, eases to 0 while they are gone. */
  presence = 1

  /** The leader's frozen pose: joints in screen px, what was seen, and the angles. */
  readonly frozen = new Float32Array(JOINT_COUNT * 2)
  readonly frozenSeen = new Uint8Array(JOINT_COUNT)
  readonly frozenAngles = new PoseAngles()
  frozenBold = false

  /** Live match of the copier: raw from the camera, and eased for the meter. */
  rawMatch = 0
  meter = 0
  best = 0
  readonly partScores = new Float32Array(PART_COUNT)
  grade: Grade = 'try'
  points = 0

  private greatFor = 0
  private lastBeat = -1
  private matchedOnce = false
  private lastDraw = performance.now()

  constructor(private readonly events: MirrorEvents) {
    this.partScores.fill(-1)
  }

  get leader(): 0 | 1 {
    return (this.turn % 2) as 0 | 1
  }

  get copier(): 0 | 1 {
    return (1 - this.leader) as 0 | 1
  }

  /** The player the round waits for: the leader until the pose freezes, then the copier. */
  get active(): 0 | 1 {
    return this.phase === 'show' || this.phase === 'pose' ? this.leader : this.copier
  }

  get finished(): boolean {
    return this.turn >= TURNS
  }

  resize(width: number, height: number): void {
    if (this.width > 0 && this.height > 0 && (width !== this.width || height !== this.height)) {
      // Joints follow from the next pose frame; the frozen pose is scaled along
      const sx = width / this.width
      const sy = height / this.height
      for (let j = 0; j < JOINT_COUNT; j++) {
        this.frozen[j * 2] *= sx
        this.frozen[j * 2 + 1] *= sy
      }
      for (const p of this.players) p.hasPose = false
    }
    this.width = width
    this.height = height
  }

  reset(): void {
    this.turn = 0
    this.phase = 'show'
    this.phaseTime = 0
    this.running = false
    this.presence = 1
    this.rawMatch = this.meter = this.best = 0
    this.partScores.fill(-1)
    for (const p of this.players) p.score = 0
  }

  isPresent(now: number): boolean {
    return now - this.players[this.active].seenAt < LOST_MS
  }

  /** New joints from the camera, by player: 0 Blue, 1 Pink; null while out of view. */
  setPeople(people: readonly (TrackedPerson | null)[], aspect: number, now: number): void {
    const rect = coverRect(this.width, this.height, aspect)
    for (let i = 0; i < 2; i++) {
      const person = people[i]
      if (!person) continue
      const lm = person.landmarks
      const p = this.players[i]
      const fresh = !p.hasPose
      for (let j = 0; j < LANDMARK_COUNT; j++) {
        const l = lm[j]
        const x = rect.x + l.x * rect.width
        const y = rect.y + l.y * rect.height
        const seen = l.visibility > MIN_VISIBILITY
        if (fresh || !p.seen[j]) {
          p.target[j * 2] = x
          p.target[j * 2 + 1] = y
        } else {
          p.target[j * 2] += (x - p.target[j * 2]) * POSE_SMOOTHING
          p.target[j * 2 + 1] += (y - p.target[j * 2 + 1]) * POSE_SMOOTHING
        }
        p.seen[j] = seen ? 1 : 0
      }
      setMid(p.target, p.seen, MID_SHOULDER, 11, 12)
      setMid(p.target, p.seen, MID_HIP, 23, 24)
      if (fresh) p.drawn.set(p.target)
      p.hasPose = true
      p.seenAt = now
      p.angles.measurePixels(p.target, p.seen)
    }

    if (this.phase === 'copy') this.rawMatch = match(this.frozenAngles, this.players[this.copier].angles, this.partScores)
  }

  /** Eases the drawn joints toward the camera; runs every display frame. */
  trackJoints(now: number): void {
    const dt = Math.min(now - this.lastDraw, 50)
    this.lastDraw = now
    const k = 1 - Math.exp(-dt / DRAW_SMOOTHING_MS)
    for (const p of this.players) {
      const { target, drawn } = p
      for (let j = 0; j < drawn.length; j++) drawn[j] += (target[j] - drawn[j]) * k
    }
  }

  update(deltaTime: number, now: number): void {
    const f = deltaTime / FRAME_MS
    if (!this.running) {
      this.running = true
      this.events.turnStart(this.leader, this.turn)
    }

    // Gone players pause the game gently; it waits for them to come back
    const target = this.isPresent(now) ? 1 : 0
    this.presence += (target - this.presence) * Math.min(1, 0.12 * f)
    if (Math.abs(target - this.presence) < 0.01) this.presence = target
    const dt = deltaTime * this.presence
    if (this.finished) return
    this.phaseTime += dt

    switch (this.phase) {
      case 'show':
        if (this.phaseTime >= SHOW_MS) this.enter('pose')
        break
      case 'pose': {
        const beat = Math.floor(this.phaseTime / BEAT_MS)
        if (beat !== this.lastBeat && beat < 3) {
          this.lastBeat = beat
          this.events.beat(3 - beat)
        }
        if (this.phaseTime >= POSE_MS) this.freeze()
        break
      }
      case 'freeze':
        if (this.phaseTime >= FREEZE_MS) {
          this.enter('copy')
          this.events.copyStart(this.copier)
        }
        break
      case 'copy': {
        const k = 1 - Math.exp(-dt / METER_SMOOTHING_MS)
        this.meter += (this.rawMatch - this.meter) * k
        if (this.meter > this.best) this.best = this.meter
        if (this.meter >= GREAT) {
          this.greatFor += dt
          if (!this.matchedOnce) {
            this.matchedOnce = true
            this.events.matched(this.copier)
          }
        } else {
          this.greatFor = 0
        }
        if (this.phaseTime >= COPY_MS || this.greatFor >= GREAT_HOLD_MS) this.score()
        break
      }
      case 'result':
        if (this.phaseTime >= RESULT_MS) {
          this.turn++
          if (this.finished) return
          this.enter('show')
          this.events.turnStart(this.leader, this.turn)
        }
        break
    }
  }

  /** Time left in the copy phase, 0-1. */
  get copyLeft(): number {
    return this.phase === 'copy' ? Math.max(0, 1 - this.phaseTime / COPY_MS) : 1
  }

  private enter(phase: Phase): void {
    this.phase = phase
    this.phaseTime = 0
    this.lastBeat = -1
  }

  private freeze(): void {
    const leader = this.players[this.leader]
    this.frozen.set(leader.target)
    this.frozenSeen.set(leader.seen)
    this.frozenAngles.copy(leader.angles)
    this.frozenBold = boldness(this.frozenAngles) >= BOLD
    if (this.frozenBold) leader.score += BOLD_POINTS
    this.rawMatch = this.meter = this.best = 0
    this.greatFor = 0
    this.matchedOnce = false
    this.partScores.fill(-1)
    this.enter('freeze')
    this.events.freeze(this.leader, this.frozenBold)
  }

  private score(): void {
    this.grade = this.best >= GREAT ? 'great' : this.best >= GOOD ? 'good' : 'try'
    this.points = this.grade === 'great' ? GREAT_POINTS : this.grade === 'good' ? GOOD_POINTS : 0
    this.players[this.copier].score += this.points
    this.enter('result')
    this.events.result(this.copier, this.grade, this.points)
  }
}
