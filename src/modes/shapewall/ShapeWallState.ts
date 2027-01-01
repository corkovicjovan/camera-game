import { playClock } from '../../game/playClock'
import type { GameFrame } from '../types'
import { atLevel, type Level } from '../../game/level'
import { angleDiff } from '../../game/math'
import { FRAME_MS } from '../../game/types'
import { LANDMARK_COUNT, LM, MIN_VISIBILITY } from '../../pose/PoseDetector'
import { matchPose, PART_COUNT, PoseAngles, TORSO, type Tolerance } from '../../pose/poseMatch'
import { coverRect } from '../../renderer/body'
import { LEVELS, type Tuning } from './levels'
import { MAX_PLAYERS } from './meta'
import { planRound, type Shape } from './shapes'

export type Phase = 'preview' | 'approach' | 'result'
export type Grade = 'perfect' | 'fit' | 'close' | 'bonk'

export { MAX_PLAYERS }

/** The best fit in this last part of the approach counts, so a wobble at the end does not. */
export const GRACE_MS = 500
export const RESULT_MS = 1700
/** The 3-2-1 before the wall arrives: one count per step, at most this long. */
const COUNT_STEP_MS = 900

/** Fit levels, 0-1 from the pose match. */
export const PERFECT = 0.85
export const FIT = 0.68
export const CLOSE = 0.45
export const POINTS: Record<Grade, number> = { perfect: 3, fit: 2, close: 1, bonk: 0 }

/** Friendly tips for a miss, for the part that was most off. */
export const TIPS = {
  armsUp: 'Arms up more!',
  armsDown: 'Arms down a bit!',
  armUp: 'Arm up more!',
  armDown: 'Arm down a bit!',
  legsOut: 'Legs out more!',
  legsIn: 'Legs in a bit!',
  legOut: 'Leg out more!',
  legIn: 'Leg in a bit!',
  leanMore: 'Lean over more!',
  standStraight: 'Stand up straighter!'
} as const
export type Tip = keyof typeof TIPS

/** Depth of the wall (1 = at the players): where it shows up, and where it waits during the preview. */
export const Z_START = 14
export const Z_FAR = 5

const DEG = Math.PI / 180
const ARM: Tolerance = { full: 22 * DEG, zero: 62 * DEG }
const LEG: Tolerance = { full: 18 * DEG, zero: 55 * DEG }
const BODY: Tolerance = { full: 8 * DEG, zero: 30 * DEG }
const BASE_TOLERANCE: readonly Tolerance[] = [ARM, ARM, ARM, ARM, LEG, LEG, LEG, LEG, BODY]
/** The first wall forgives this much more than the last (tolerance angles times this). */
const FIRST_WALL_EASE = 1.35

/**
 * Share of the fit that comes from the part that is most off; the rest is the mean of all parts.
 * So the part that makes a shape (the leg of the flamingo) cannot be left out.
 */
const WEAKEST_SHARE = 0.4

/** A player counts as gone after this long without a pose. */
const LOST_MS = 600
/** Share of each new pose frame in the smoothed joints: less jitter for the match. */
const POSE_SMOOTHING = 0.6
/** Time constants: the fit meter, and the hole following the player. */
const METER_SMOOTHING_MS = 100
const ANCHOR_SMOOTHING_MS = 140
/** Torso length as a share of the shoulder width, to place the hole when a seated kid's hips are hidden. */
const SEATED_TORSO = 1.4

export interface Player {
  /** Player number: 0 Blue, 1 Pink. */
  readonly slot: number
  score: number
  /** Walls this player fit through. */
  fits: number
  /** Took part in at least one wall this round. */
  played: boolean
  /** Joints in screen px (x, y pairs), smoothed, and which ones the camera saw. */
  readonly joints: Float32Array
  readonly seen: Uint8Array
  hasPose: boolean
  seenAt: number
  readonly angles: PoseAngles
  /** Where the hole sits on this player, in screen px: hip middle and torso length, eased. */
  anchorX: number
  anchorY: number
  torso: number
  anchored: boolean
  /** Fit now (0-1), eased for the meter, and the best fit in the grace time. */
  match: number
  meter: number
  best: number
  /** Score of each part, see matchPose: -1 not seen, 1 free. */
  readonly partScores: Float32Array
  /** The meter reached FIT in this wall. */
  fitting: boolean
  /** In this wall: judged at its arrival. */
  inWall: boolean
  grade: Grade | null
  points: number
  /** For a miss: the part that was most off, and a friendly tip; -1 and null when none. */
  worst: number
  tip: Tip | null
}

export interface ShapeWallEvents {
  /** A new wall shows up with this shape. */
  wallStart(shape: Shape, wall: number): void
  /** 3, 2, 1 before the wall arrives. */
  count(n: number): void
  /** A player fits the hole for the first time in this wall. */
  fitting(player: Player): void
  /** The wall arrived: the players it judged, with grades. */
  judged(players: readonly Player[], passed: boolean): void
}

function player(slot: number): Player {
  return {
    slot,
    score: 0,
    fits: 0,
    played: false,
    joints: new Float32Array(LANDMARK_COUNT * 2),
    seen: new Uint8Array(LANDMARK_COUNT),
    hasPose: false,
    seenAt: -Infinity,
    angles: new PoseAngles(),
    anchorX: 0,
    anchorY: 0,
    torso: 0,
    anchored: false,
    match: 0,
    meter: 0,
    best: 0,
    partScores: new Float32Array(PART_COUNT).fill(-1),
    fitting: false,
    inWall: false,
    grade: null,
    points: 0,
    worst: -1,
    tip: null
  }
}

/**
 * The part that is most off, and a tip for it. Arms and legs: up or down by how far the part is
 * from hanging down; the torso: by how far it leans.
 */
function tipFor(shape: Shape, pose: PoseAngles, scores: Float32Array): { part: number; tip: Tip | null } {
  let worst = -1
  let low = 0.95
  for (let i = 0; i < PART_COUNT; i++) {
    if (shape.weights[i] > 0 && scores[i] >= 0 && scores[i] < low) {
      low = scores[i]
      worst = i
    }
  }
  if (worst < 0) return { part: -1, tip: null }
  const target = shape.angles[worst]
  const now = pose.angle[worst]
  if (worst === TORSO) {
    const more = Math.abs(angleDiff(Math.PI, target)) > Math.abs(angleDiff(Math.PI, now))
    return { part: worst, tip: more ? 'leanMore' : 'standStraight' }
  }
  const higher = Math.abs(target) > Math.abs(now)
  // Both sides the same in the shape: "Arms", else "Arm"
  const other = worst ^ 2
  const pair = shape.weights[other] > 0 && Math.abs(Math.abs(shape.angles[other]) - Math.abs(target)) < 0.01
  if (worst < 4) return { part: worst, tip: pair ? (higher ? 'armsUp' : 'armsDown') : higher ? 'armUp' : 'armDown' }
  return { part: worst, tip: pair ? (higher ? 'legsOut' : 'legsIn') : higher ? 'legOut' : 'legIn' }
}

/** Rules of Shape Wall: the walls, who fits, points. */
export class ShapeWallState {
  width = 0
  height = 0
  readonly players: Player[] = Array.from({ length: MAX_PLAYERS }, (_, i) => player(i))
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)
  shapes: Shape[] = planRound([this.tuning.easyWalls, this.tuning.mediumWalls, this.tuning.hardWalls])
  /** Index of the current wall, from 0; `walls` when the round is over. */
  wall = 0
  phase: Phase = 'preview'
  /** Time in this phase, ms; stops while nobody is in view. */
  phaseTime = 0
  /** True once the round runs (after the shell's countdown). */
  running = false
  /** The wall went through everybody (all fit), else it bonked. */
  passed = false
  /** 1 while somebody is in view, eases to 0 while nobody is. */
  presence = 1
  /** The 3-2-1 number shown now, 0 for none. */
  count = 0
  /** The kids play sitting down: no leg shapes, only the arms count. Set in reset(). */
  seated = false

  private tolerance: Tolerance[] = BASE_TOLERANCE.map((t) => ({ ...t }))
  private lastTrack = playClock.now()

  constructor(private readonly events: ShapeWallEvents) {}

  /** Walls in this round. */
  get walls(): number {
    return this.shapes.length
  }

  get shape(): Shape {
    return this.shapes[Math.min(this.wall, this.walls - 1)]
  }

  get finished(): boolean {
    return this.wall >= this.walls
  }

  /** Only one player took part in the round. */
  get solo(): boolean {
    return this.players.filter((p) => p.played).length <= 1
  }

  get previewMs(): number {
    return this.wall === 0 ? this.tuning.firstPreviewMs : this.tuning.previewMs
  }

  /** Time the current wall takes to arrive: shorter for each wall. */
  get approachMs(): number {
    const { firstApproachMs, lastApproachMs } = this.tuning
    return firstApproachMs + (lastApproachMs - firstApproachMs) * (this.wall / (this.walls - 1))
  }

  /** Time between the 3, 2, 1 counts. */
  get countStepMs(): number {
    return Math.min(COUNT_STEP_MS, this.approachMs / 4)
  }

  /**
   * Depth of the wall: Z_START far away, 1 at the players. The wall slides in during the preview,
   * then comes on at an even pace, so on screen it grows faster as it gets near.
   */
  get z(): number {
    if (this.phase === 'preview') {
      const k = Math.min(1, this.phaseTime / (this.previewMs * 0.45))
      return Z_FAR + (Z_START - Z_FAR) * (1 - k) * (1 - k)
    }
    if (this.phase === 'approach') return Z_FAR + (1 - Z_FAR) * Math.min(1, this.phaseTime / this.approachMs)
    return 1
  }

  present(p: Player, now: number): boolean {
    return now - p.seenAt < LOST_MS
  }

  resize(width: number, height: number): void {
    if (width !== this.width || height !== this.height) {
      // Joints and holes follow from the next pose frame
      for (const p of this.players) p.hasPose = p.anchored = false
    }
    this.width = width
    this.height = height
  }

  /** A new round at the age preset `level`; `seated`: the kids play sitting down. */
  reset(level: Level, seated: boolean): void {
    this.seated = seated
    this.tuning = atLevel(LEVELS, level)
    const { easyWalls, mediumWalls, hardWalls } = this.tuning
    this.shapes = planRound([easyWalls, mediumWalls, hardWalls], seated)
    this.wall = 0
    this.phase = 'preview'
    this.phaseTime = 0
    this.running = false
    this.passed = false
    this.presence = 1
    this.count = 0
    for (const p of this.players) {
      p.score = p.fits = p.points = 0
      p.played = p.inWall = p.fitting = false
      p.grade = null
      p.match = p.meter = p.best = 0
      p.worst = -1
      p.tip = null
      p.partScores.fill(-1)
    }
  }

  /** New joints from the camera. */
  onPose(frame: GameFrame, aspect: number, now: number): void {
    const rect = coverRect(this.width, this.height, aspect)
    const shape = this.shape
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const person = frame.players[i]
      if (!person) continue
      const p = this.players[i]
      const fresh = !p.hasPose
      const lm = person.landmarks
      for (let j = 0; j < LANDMARK_COUNT; j++) {
        const l = lm[j]
        const x = rect.x + l.x * rect.width
        const y = rect.y + l.y * rect.height
        if (fresh || !p.seen[j]) {
          p.joints[j * 2] = x
          p.joints[j * 2 + 1] = y
        } else {
          p.joints[j * 2] += (x - p.joints[j * 2]) * POSE_SMOOTHING
          p.joints[j * 2 + 1] += (y - p.joints[j * 2 + 1]) * POSE_SMOOTHING
        }
        p.seen[j] = l.visibility > MIN_VISIBILITY ? 1 : 0
      }
      p.hasPose = true
      p.seenAt = now
      p.angles.measurePixels(p.joints, p.seen)
      const mean = matchPose(shape.angles, null, p.angles, shape.weights, this.tolerance, p.partScores)
      let weakest = -1
      for (let k = 0; k < PART_COUNT; k++) {
        const s = p.partScores[k]
        if (shape.weights[k] > 0 && s >= 0 && (weakest < 0 || s < weakest)) weakest = s
      }
      p.match = weakest < 0 ? 0 : mean * (1 - WEAKEST_SHARE) + weakest * WEAKEST_SHARE
    }
  }

  /** Moves each hole toward its player; runs every display frame, also before the round. */
  track(now: number): void {
    const dt = Math.min(now - this.lastTrack, 50)
    this.lastTrack = now
    const k = 1 - Math.exp(-dt / ANCHOR_SMOOTHING_MS)
    for (const p of this.players) {
      const { joints: j, seen } = p
      const { leftShoulder: ls, rightShoulder: rs, leftHip: lh, rightHip: rh } = LM
      if (!p.hasPose || !seen[ls] || !seen[rs]) continue
      let hipX: number, hipY: number, torso: number
      if (seen[lh] && seen[rh]) {
        hipX = (j[lh * 2] + j[rh * 2]) / 2
        hipY = (j[lh * 2 + 1] + j[rh * 2 + 1]) / 2
        torso = Math.hypot((j[ls * 2] + j[rs * 2]) / 2 - hipX, (j[ls * 2 + 1] + j[rs * 2 + 1]) / 2 - hipY)
      } else if (this.seated) {
        // A table or the chair hides the hips: guess them under the shoulders, so the hole
        // still sits on the kid (only the arms count then)
        torso = Math.hypot(j[ls * 2] - j[rs * 2], j[ls * 2 + 1] - j[rs * 2 + 1]) * SEATED_TORSO
        hipX = (j[ls * 2] + j[rs * 2]) / 2
        hipY = (j[ls * 2 + 1] + j[rs * 2 + 1]) / 2 + torso
      } else {
        continue
      }
      if (!p.anchored) {
        p.anchorX = hipX
        p.anchorY = hipY
        p.torso = torso
        p.anchored = true
        continue
      }
      p.anchorX += (hipX - p.anchorX) * k
      p.anchorY += (hipY - p.anchorY) * k
      p.torso += (torso - p.torso) * k
    }
  }

  update(deltaTime: number, now: number): void {
    if (this.finished) return
    if (!this.running) {
      this.running = true
      this.startWall()
    }

    // Nobody in view: the wall waits for them to come back
    const target = this.players.some((p) => this.present(p, now)) ? 1 : 0
    this.presence += (target - this.presence) * Math.min(1, 0.12 * (deltaTime / FRAME_MS))
    if (Math.abs(target - this.presence) < 0.01) this.presence = target
    const dt = deltaTime * this.presence
    this.phaseTime += dt

    const k = 1 - Math.exp(-dt / METER_SMOOTHING_MS)
    for (const p of this.players) {
      if (!this.present(p, now)) continue
      p.meter += (p.match - p.meter) * k
    }

    switch (this.phase) {
      case 'preview':
        if (this.phaseTime >= this.previewMs) this.enter('approach')
        break
      case 'approach': {
        const left = this.approachMs - this.phaseTime
        const count = Math.ceil(left / this.countStepMs)
        const shown = count >= 1 && count <= 3 ? count : 0
        if (shown !== this.count) {
          this.count = shown
          if (shown > 0) this.events.count(shown)
        }
        for (const p of this.players) {
          if (!this.present(p, now)) continue
          if (left <= GRACE_MS) p.best = Math.max(p.best, p.meter)
          if (!p.fitting && p.meter >= FIT) {
            p.fitting = true
            this.events.fitting(p)
          }
        }
        if (left <= 0) this.judge(now)
        break
      }
      case 'result':
        if (this.phaseTime >= RESULT_MS) {
          this.wall++
          if (!this.finished) this.startWall()
        }
        break
    }
  }

  private enter(phase: Phase): void {
    this.phase = phase
    this.phaseTime = 0
    this.count = 0
  }

  private startWall(): void {
    // Early walls forgive more: the tolerance shrinks from FIRST_WALL_EASE to 1, times the age preset's
    const ease = (FIRST_WALL_EASE + (1 - FIRST_WALL_EASE) * (this.wall / (this.walls - 1))) * this.tuning.tolerance
    BASE_TOLERANCE.forEach((t, i) => {
      this.tolerance[i].full = t.full * ease
      this.tolerance[i].zero = t.zero * ease
    })
    for (const p of this.players) {
      p.best = 0
      p.fitting = false
      p.inWall = false
      p.grade = null
      p.points = 0
      p.worst = -1
      p.tip = null
    }
    this.passed = false
    this.enter('preview')
    this.events.wallStart(this.shape, this.wall)
  }

  private judge(now: number): void {
    const judged: Player[] = []
    for (const p of this.players) {
      if (!this.present(p, now)) continue
      const best = Math.max(p.best, p.meter)
      p.grade = best >= PERFECT ? 'perfect' : best >= FIT ? 'fit' : best >= CLOSE ? 'close' : 'bonk'
      p.points = POINTS[p.grade]
      p.score += p.points
      if (best >= FIT) p.fits++
      if (best < FIT) {
        const { part, tip } = tipFor(this.shape, p.angles, p.partScores)
        p.worst = part
        p.tip = tip
      }
      p.inWall = p.played = true
      judged.push(p)
    }
    this.passed = judged.every((p) => p.grade === 'perfect' || p.grade === 'fit')
    this.enter('result')
    this.events.judged(judged, this.passed)
  }
}
