import { playClock } from '../../game/playClock'
import { LANDMARK_COUNT, LM, MIN_VISIBILITY, type TrackedPerson } from '../../pose/PoseDetector'
import { L_FORE, L_UPPER, PART_COUNT, PoseAngles, R_FORE, R_UPPER } from '../../pose/poseMatch'
import { coverRect } from '../../renderer/body'
import { angleDiff } from '../../game/math'
import { atLevel, type Level } from '../../game/level'
import { FRAME_MS } from '../../game/types'
import * as figure from '../dance/figure'
import { POSES, REST, type DancePose } from '../dance/poses'
import { LEVELS, type Tuning } from './levels'
import { boldness, JOINT_COUNT, match, MID_HIP, MID_SHOULDER } from './pose'

export type Phase = 'show' | 'pose' | 'freeze' | 'copy' | 'result'

/** Phase lengths in ms; the copy time is copyMs in levels.ts. */
export const SHOW_MS = 1100
export const BEAT_MS = 800
export const POSE_MS = BEAT_MS * 3
export const FREEZE_MS = 800
export const RESULT_MS = 1400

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
/** The coach moves into the pose during this share of the pose time, then holds it. */
const COACH_MOVE = 0.6
/**
 * Sitting down, the coach picks a pose whose arms differ from the pose before by at least this
 * much in one arm part (radians), since only the arms count then.
 */
const ARMS_DIFFER = 40 * Math.PI / 180
const ARM_PARTS = [L_UPPER, L_FORE, R_UPPER, R_FORE]

/** The biggest angle between the arm parts of two moves. */
function armsDiff(a: DancePose, b: DancePose): number {
  let most = 0
  for (const i of ARM_PARTS) most = Math.max(most, Math.abs(angleDiff(a.angles[i], b.angles[i])))
  return most
}

/** Coach figure joints (dance/figure) and the same joints in Copy Cat's joint list (./pose). */
const COACH_JOINTS: readonly (readonly [number, number])[] = [
  [figure.HEAD, LM.nose], [figure.NECK, MID_SHOULDER], [figure.HIP, MID_HIP],
  [figure.L_SH, LM.leftShoulder], [figure.R_SH, LM.rightShoulder],
  [figure.L_EL, LM.leftElbow], [figure.R_EL, LM.rightElbow],
  [figure.L_WR, LM.leftWrist], [figure.R_WR, LM.rightWrist],
  [figure.L_HIP, LM.leftHip], [figure.R_HIP, LM.rightHip],
  [figure.L_KN, LM.leftKnee], [figure.R_KN, LM.rightKnee],
  [figure.L_AN, LM.leftAnkle], [figure.R_AN, LM.rightAnkle]
]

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
  /** The numbers of the age preset (turns, copy time, match levels), see levels.ts; set in reset(). */
  tuning: Tuning = atLevel(LEVELS, 1)
  /** True once the round runs (after the shell's countdown). */
  running = false
  /** The kids play sitting down: only the arms count, and the coach picks no leg moves. Set in reset(). */
  seated = false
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

  /**
   * Copy the Coach: the coach's poses for this round (from Dance Party), and the coach's part
   * angles now, eased from standing into the pose.
   */
  private coachPoses: DancePose[] = []
  readonly coach = new Float32Array(PART_COUNT)
  private readonly figureJoints = new Float32Array(figure.JOINT_COUNT * 2)

  private greatFor = 0
  private lastBeat = -1
  private matchedOnce = false
  private lastDraw = playClock.now()

  /** `solo`: Copy the Coach. The coach is the leader (1) every turn, Blue (0) copies. */
  constructor(private readonly events: MirrorEvents, readonly solo = false) {
    this.partScores.fill(-1)
    this.coach.set(REST.angles)
  }

  /** Copy Cat: each player leads turnsEach times. Copy the Coach: the coach leads every turn. */
  get turns(): number {
    return this.solo ? this.tuning.soloTurns : this.tuning.turnsEach * 2
  }

  get leader(): 0 | 1 {
    return this.solo ? 1 : (this.turn % 2) as 0 | 1
  }

  get copier(): 0 | 1 {
    return (1 - this.leader) as 0 | 1
  }

  /** The player the round waits for: the leader until the pose freezes, then the copier. Solo: Blue. */
  get active(): 0 | 1 {
    if (this.solo) return this.copier
    return this.phase === 'show' || this.phase === 'pose' ? this.leader : this.copier
  }

  get finished(): boolean {
    return this.turn >= this.turns
  }

  /** The coach's pose of this turn. */
  get coachPose(): DancePose {
    return this.coachPoses[this.turn] ?? REST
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

  /** A new round at the age preset `level`; `seated`: the kids play sitting down. */
  reset(level: Level, seated: boolean): void {
    this.seated = seated
    this.tuning = atLevel(LEVELS, level)
    this.turn = 0
    this.phase = 'show'
    this.phaseTime = 0
    this.running = false
    this.presence = 1
    this.rawMatch = this.meter = this.best = 0
    this.partScores.fill(-1)
    for (const p of this.players) p.score = 0
    if (this.solo) {
      // A new mix of Dance Party moves every round
      const all = Object.values(POSES)
      for (let i = all.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[all[i], all[j]] = [all[j], all[i]]
      }
      this.coachPoses = seated ? seatedPoses(all, this.tuning.soloTurns) : all.slice(0, this.tuning.soloTurns)
      this.coach.set(REST.angles)
    }
  }

  isPresent(now: number): boolean {
    return now - this.players[this.active].seenAt < LOST_MS
  }

  /** New joints from the camera, by player: 0 Blue, 1 Pink; null while out of view. */
  setPeople(people: readonly (TrackedPerson | null)[], aspect: number, now: number): void {
    const rect = coverRect(this.width, this.height, aspect)
    for (let i = 0; i < (this.solo ? 1 : 2); i++) {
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

    if (this.phase === 'copy') this.rawMatch = match(this.frozenAngles, this.players[this.copier].angles, this.partScores, this.seated)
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
    if (this.solo) this.moveCoach()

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
        if (this.meter >= this.tuning.great) {
          this.greatFor += dt
          if (!this.matchedOnce) {
            this.matchedOnce = true
            this.events.matched(this.copier)
          }
        } else {
          this.greatFor = 0
        }
        if (this.phaseTime >= this.tuning.copyMs || this.greatFor >= this.tuning.greatHoldMs) this.score()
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
    return this.phase === 'copy' ? Math.max(0, 1 - this.phaseTime / this.tuning.copyMs) : 1
  }

  private enter(phase: Phase): void {
    this.phase = phase
    this.phaseTime = 0
    this.lastBeat = -1
  }

  /** The coach stands while the turn starts, moves into the pose on the beats, then holds it. */
  private moveCoach(): void {
    const target = this.coachPose.angles
    if (this.phase !== 'show' && this.phase !== 'pose') {
      this.coach.set(target)
      return
    }
    const k = this.phase === 'pose' ? Math.min(1, this.phaseTime / (POSE_MS * COACH_MOVE)) : 0
    const e = k * k * (3 - 2 * k)
    for (let i = 0; i < PART_COUNT; i++) this.coach[i] = REST.angles[i] + angleDiff(target[i], REST.angles[i]) * e
  }

  private freeze(): void {
    if (this.solo) {
      this.freezeCoach()
    } else {
      const leader = this.players[this.leader]
      this.frozen.set(leader.target)
      this.frozenSeen.set(leader.seen)
      this.frozenAngles.copy(leader.angles)
      this.frozenBold = boldness(this.frozenAngles, this.seated) >= BOLD
      if (this.frozenBold) leader.score += BOLD_POINTS
    }
    this.rawMatch = this.meter = this.best = 0
    this.greatFor = 0
    this.matchedOnce = false
    this.partScores.fill(-1)
    this.enter('freeze')
    this.events.freeze(this.leader, this.frozenBold)
  }

  /**
   * The coach's pose becomes the pose to copy: the figure's joints for the photo card and the
   * ghost, and the pose angles for the match. Parts that a move leaves free (the legs of an
   * arm move) do not count.
   */
  private freezeCoach(): void {
    const pose = this.coachPose
    const joints = this.figureJoints
    figure.layoutFigure(joints, pose.angles, this.height * 0.5, this.width / 2, this.height * 0.9)
    this.frozenSeen.fill(0)
    for (const [f, j] of COACH_JOINTS) {
      this.frozen[j * 2] = joints[f * 2]
      this.frozen[j * 2 + 1] = joints[f * 2 + 1]
      this.frozenSeen[j] = 1
    }
    this.frozenAngles.angle.set(pose.angles)
    for (let i = 0; i < PART_COUNT; i++) this.frozenAngles.ok[i] = pose.weights[i] > 0 ? 1 : 0
    this.frozenBold = false
  }

  private score(): void {
    const { great, good } = this.tuning
    this.grade = this.best >= great ? 'great' : this.best >= good ? 'good' : 'try'
    this.points = this.grade === 'great' ? GREAT_POINTS : this.grade === 'good' ? GOOD_POINTS : 0
    this.players[this.copier].score += this.points
    this.enter('result')
    this.events.result(this.copier, this.grade, this.points)
  }
}

/**
 * Sitting down: `count` moves from the shuffled `all` that need no legs, each with arms that
 * differ from the move before, so every turn asks for a new arm pose. When no move left differs
 * enough, the next one in the shuffle comes.
 */
function seatedPoses(all: readonly DancePose[], count: number): DancePose[] {
  const left = all.filter((p) => !p.legs)
  const picked: DancePose[] = []
  while (picked.length < count && left.length > 0) {
    const last = picked[picked.length - 1]
    const i = last ? Math.max(0, left.findIndex((p) => armsDiff(p, last) >= ARMS_DIFFER)) : 0
    picked.push(left.splice(i, 1)[0])
  }
  return picked
}
