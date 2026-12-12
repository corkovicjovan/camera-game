import { LM, MIN_VISIBILITY, type Landmark } from '../../pose/PoseDetector'
import { L_FORE, L_UPPER, matchPose, PART_COUNT, PoseAngles, R_FORE, R_UPPER, type Tolerance } from '../../pose/poseMatch'

/*
 * The moves of Simon Says and the check of each move on the pose of one player. A check is a
 * pure function of one pose frame (BodyFrame), the standing baseline of the player (Baseline)
 * and where the player stood when the game called the move (anchorX). The arm shapes use the
 * shared pose matcher (pose/poseMatch), as Dance Party, Copy Cat and Shape Wall do. The touches
 * (head, knees), the steps, the squat, the jump and the one-leg stand compare body points.
 *
 * Units: x is scaled by the camera aspect, so x and y are both in view heights. Distances are
 * in `unit`, the torso length of the player (shoulders to hips), so a small kid far away and a
 * tall kid near the camera do the same move the same way.
 */

export type MoveId = 'hands-up' | 'head' | 'plane' | 'victory' | 'knees' | 'squat' | 'step-left' | 'step-right' | 'jump' | 'tree'

export interface Move {
  id: MoveId
  /** The move needs the legs: the game leaves it out when the kids play sitting down. */
  legs: boolean
  /** Ms the move must be held to count (times `holdScale` of levels.ts); 0: one frame is enough. */
  holdMs: number
}

function move(id: MoveId, legs: boolean, holdMs: number): Move {
  return { id, legs, holdMs }
}

export const MOVES: Readonly<Record<MoveId, Move>> = {
  'hands-up': move('hands-up', false, 600),
  head: move('head', false, 600),
  plane: move('plane', false, 600),
  victory: move('victory', false, 600),
  knees: move('knees', true, 600),
  squat: move('squat', true, 600),
  'step-left': move('step-left', true, 300),
  'step-right': move('step-right', true, 300),
  jump: move('jump', true, 0),
  tree: move('tree', true, 800)
}

export const MOVE_IDS = Object.keys(MOVES) as MoveId[]
/** The moves of the upper body, for kids who play sitting down. */
export const SEATED_MOVE_IDS = MOVE_IDS.filter((id) => !MOVES[id].legs)

/**
 * The coach figure of each move (dance/figure), in the degrees of the `pose` function of
 * dance/poses.ts: arms are upper arm and forearm (left), upper arm and forearm (right), away
 * from hanging down, positive is outward; legs are thigh and shin in the same way. `lean` tilts
 * the body, positive to the right of the screen; `hop` makes the figure jump.
 */
export const FIGURES: Readonly<Record<MoveId, {
  readonly arms: readonly [number, number, number, number]
  readonly legs?: readonly [number, number, number, number]
  readonly lean?: number
  readonly hop?: boolean
}>> = {
  'hands-up': { arms: [170, 175, 170, 175] },
  head: { arms: [140, -130, 140, -130] },
  plane: { arms: [90, 90, 90, 90] },
  victory: { arms: [140, 145, 140, 145] },
  knees: { arms: [25, 15, 25, 15], legs: [40, -25, 40, -25] },
  squat: { arms: [70, 70, 70, 70], legs: [55, -20, 55, -20] },
  'step-left': { arms: [50, 50, 20, 20], legs: [42, 12, 8, 0], lean: -15 },
  'step-right': { arms: [20, 20, 50, 50], legs: [8, 0, 42, 12], lean: 15 },
  jump: { arms: [150, 160, 150, 160], legs: [20, -30, 20, -30], hop: true },
  tree: { arms: [160, -165, 160, -165], legs: [60, -70, 8, 0] }
}

const DEG = Math.PI / 180

/** Arm shape match (0-1, pose/poseMatch) from which an arm move counts. */
const ARMS_MATCH = 0.7
/** Within 20 degrees a part matches fully, from 45 degrees not at all. */
const ARM_TOLERANCE: Tolerance = { full: 20 * DEG, zero: 45 * DEG }
const TOLERANCE: readonly Tolerance[] = Array.from({ length: PART_COUNT }, () => ARM_TOLERANCE)
/** Only the arms count for the arm shapes; the upper arm a little more than the forearm. */
const ARM_WEIGHTS = new Float32Array(PART_COUNT)
ARM_WEIGHTS[L_UPPER] = ARM_WEIGHTS[R_UPPER] = 1
ARM_WEIGHTS[L_FORE] = ARM_WEIGHTS[R_FORE] = 0.7

/** Target part angles (pose/poseMatch) of an arm shape in the degrees of FIGURES. */
function armAngles(id: MoveId): Float32Array {
  const [lu, lf, ru, rf] = FIGURES[id].arms
  const angles = new Float32Array(PART_COUNT)
  // The left side is on the left of the screen: outward is the negative screen direction
  angles[L_UPPER] = -lu * DEG
  angles[L_FORE] = -lf * DEG
  angles[R_UPPER] = ru * DEG
  angles[R_FORE] = rf * DEG
  return angles
}

const HANDS_UP = armAngles('hands-up')
const PLANE = armAngles('plane')
const VICTORY = armAngles('victory')

/** The top of the head is about this far above the nose (as in Freeze Dance). */
const HEAD_TOP = 0.4
/** A wrist this near the top of the head is on the head, and a wrist this near a knee touches it. */
const HEAD_REACH = 0.5
const KNEE_REACH = 0.5
/** A wrist higher than this above the nose is up in the air, not on the head. */
const HEAD_CEILING = 0.7
/** Squat: the knees are at most this far below the hips, or the hips this far below standing. */
const SQUAT_THIGH = 0.45
const SQUAT_DROP = 0.4
/** A step to the side moves the body middle this far from where the player stood at the call. */
const STEP = 0.45
/** A jump lifts the hips this far over the standing baseline. */
const JUMP_RISE = 0.2
/** Tree pose: one ankle this far higher than the other, and the wrists this close together. */
const TREE_FOOT = 0.35
const HANDS_TOGETHER = 0.6
/** The knees are this far below the hips, or more, while the player stands (or is in the air). */
const STRAIGHT_THIGH = 0.7
/** Torso length as a share of the shoulder width, when the camera does not see the hips. */
const SEATED_TORSO = 1.4
/** The baseline follows the hips while they move slower than this, in units per second... */
const STILL_SPEED = 0.8
/** ...with this time constant, ms. */
const BASE_MS = 700
/** Frames further apart than this give no hip speed (the player was missing). */
const MAX_FRAME_GAP_MS = 250

/**
 * One pose frame of one player, measured for the checks. It keeps the landmarks of the frame,
 * so it is valid only while that frame is: measure, check, then let it go.
 */
export class BodyFrame {
  readonly angles = new PoseAngles()
  /** Torso length in view heights, or the shoulder width times SEATED_TORSO without hips. */
  unit = 0.25
  hipsSeen = false
  /** Hip middle height (shoulders plus one unit without hips), and the body middle across. */
  hipY = 0
  centerX = 0
  /** The thighs point down: standing, or in the air. */
  legsStraight = false
  private lm: readonly Landmark[] = []
  private aspect = 1

  measure(landmarks: readonly Landmark[], aspect: number): this {
    this.lm = landmarks
    this.aspect = aspect
    this.angles.measure(landmarks, aspect)
    const { leftShoulder: ls, rightShoulder: rs, leftHip: lh, rightHip: rh } = LM
    const shoulderX = (this.x(ls) + this.x(rs)) / 2
    const shoulderY = (this.y(ls) + this.y(rs)) / 2
    this.hipsSeen = this.seen(lh) && this.seen(rh)
    if (this.hipsSeen) {
      const hipX = (this.x(lh) + this.x(rh)) / 2
      this.hipY = (this.y(lh) + this.y(rh)) / 2
      this.unit = Math.max(0.05, Math.hypot(shoulderX - hipX, shoulderY - this.hipY))
      this.centerX = (shoulderX + hipX) / 2
    } else {
      this.unit = Math.max(0.05, Math.hypot(this.x(ls) - this.x(rs), this.y(ls) - this.y(rs)) * SEATED_TORSO)
      this.hipY = shoulderY + this.unit
      this.centerX = shoulderX
    }
    const { leftKnee: lk, rightKnee: rk } = LM
    this.legsStraight = this.hipsSeen && this.seen(lk) && this.seen(rk) &&
      (this.y(lk) + this.y(rk)) / 2 - this.hipY > STRAIGHT_THIGH * this.unit
    return this
  }

  x(i: number): number {
    return this.lm[i].x * this.aspect
  }

  y(i: number): number {
    return this.lm[i].y
  }

  seen(i: number): boolean {
    return this.lm[i].visibility >= MIN_VISIBILITY
  }

  /** Distance from landmark `i` to the point (x, y), in units. */
  dist(i: number, x: number, y: number): number {
    return Math.hypot(this.x(i) - x, this.y(i) - y) / this.unit
  }
}

/**
 * Where the hips of a player are while standing, for the jump and the squat. It follows the
 * hips only while the legs are straight and the hips hardly move, so a squat or a jump does not
 * move it, and standing up after a squat is no jump.
 */
export class Baseline {
  valid = false
  hipY = 0
  unit = 0
  private lastY = 0
  private lastT = 0

  reset(): void {
    this.valid = false
    this.lastT = 0
  }

  /** `t`: frame time in ms. */
  update(body: BodyFrame, t: number): void {
    if (!body.hipsSeen) {
      this.lastT = 0
      return
    }
    const ms = t - this.lastT
    const fresh = this.lastT > 0 && ms > 0 && ms < MAX_FRAME_GAP_MS
    const speed = fresh ? Math.abs(body.hipY - this.lastY) / body.unit / (ms / 1000) : Infinity
    this.lastY = body.hipY
    this.lastT = t
    if (!body.legsStraight || speed > STILL_SPEED) return
    if (!this.valid) {
      this.valid = true
      this.hipY = body.hipY
      this.unit = body.unit
      return
    }
    const k = 1 - Math.exp(-ms / BASE_MS)
    this.hipY += (body.hipY - this.hipY) * k
    this.unit += (body.unit - this.unit) * k
  }
}

/** True while the player does the move in this frame. `anchorX`: the body middle at the call. */
export function doesMove(id: MoveId, body: BodyFrame, base: Baseline, anchorX: number): boolean {
  switch (id) {
    case 'hands-up':
      return armsLike(body, HANDS_UP) && wristsAbove(body, body.y(LM.nose))
    case 'plane':
      return armsLike(body, PLANE)
    case 'victory':
      return armsLike(body, VICTORY) && wristsAbove(body, (body.y(LM.leftShoulder) + body.y(LM.rightShoulder)) / 2)
    case 'head':
      return handsOnHead(body)
    case 'knees':
      return handsOnKnees(body)
    case 'squat':
      return squats(body, base)
    case 'step-left':
      return stepped(body, base, anchorX, -1)
    case 'step-right':
      return stepped(body, base, anchorX, 1)
    case 'jump':
      return jumps(body, base)
    case 'tree':
      return treePose(body)
  }
}

/** Both arms seen and shaped like `target`. */
function armsLike(body: BodyFrame, target: Float32Array): boolean {
  const ok = body.angles.ok
  if (!ok[L_UPPER] || !ok[L_FORE] || !ok[R_UPPER] || !ok[R_FORE]) return false
  return matchPose(target, null, body.angles, ARM_WEIGHTS, TOLERANCE, null) >= ARMS_MATCH
}

function wristsAbove(body: BodyFrame, y: number): boolean {
  return body.y(LM.leftWrist) < y && body.y(LM.rightWrist) < y
}

function wristsSeen(body: BodyFrame): boolean {
  return body.seen(LM.leftWrist) && body.seen(LM.rightWrist)
}

/** Both wrists on the top of the head, with bent arms (straight arms up are "hands up"). */
function handsOnHead(body: BodyFrame): boolean {
  if (!wristsSeen(body) || !body.seen(LM.nose)) return false
  const x = body.x(LM.nose)
  const y = body.y(LM.nose) - HEAD_TOP * body.unit
  const ceiling = body.y(LM.nose) - HEAD_CEILING * body.unit
  for (const wrist of [LM.leftWrist, LM.rightWrist]) {
    if (body.dist(wrist, x, y) > HEAD_REACH || body.y(wrist) < ceiling) return false
  }
  return !armsLike(body, HANDS_UP)
}

/** Each wrist near a knee. */
function handsOnKnees(body: BodyFrame): boolean {
  const { leftKnee: lk, rightKnee: rk } = LM
  if (!wristsSeen(body) || !body.seen(lk) || !body.seen(rk)) return false
  for (const wrist of [LM.leftWrist, LM.rightWrist]) {
    const near = Math.min(body.dist(wrist, body.x(lk), body.y(lk)), body.dist(wrist, body.x(rk), body.y(rk)))
    if (near > KNEE_REACH) return false
  }
  return true
}

/** Thighs near level (a squat, or sitting on a chair or the floor), or the hips well below standing. */
function squats(body: BodyFrame, base: Baseline): boolean {
  if (!body.hipsSeen) return false
  const unit = base.valid ? base.unit : body.unit
  if (base.valid && body.hipY - base.hipY > SQUAT_DROP * unit) return true
  const { leftKnee: lk, rightKnee: rk } = LM
  if (!body.seen(lk) || !body.seen(rk)) return false
  return (body.y(lk) + body.y(rk)) / 2 - body.hipY < SQUAT_THIGH * unit
}

/** The body middle moved to the side `sign` (-1 the player's left, on the left of the mirrored view). */
function stepped(body: BodyFrame, base: Baseline, anchorX: number, sign: -1 | 1): boolean {
  if (Number.isNaN(anchorX)) return false
  const unit = base.valid ? base.unit : body.unit
  return (body.centerX - anchorX) * sign > STEP * unit
}

/** The hips rose quickly over the standing baseline. */
function jumps(body: BodyFrame, base: Baseline): boolean {
  return base.valid && body.hipsSeen && base.hipY - body.hipY > JUMP_RISE * base.unit
}

/** One foot up, and the hands together above the head. */
function treePose(body: BodyFrame): boolean {
  const { leftAnkle: la, rightAnkle: ra, leftWrist: lw, rightWrist: rw } = LM
  if (!body.seen(la) || !body.seen(ra) || !wristsSeen(body) || !body.seen(LM.nose)) return false
  if (Math.abs(body.y(la) - body.y(ra)) < TREE_FOOT * body.unit) return false
  return wristsAbove(body, body.y(LM.nose)) && body.dist(lw, body.x(rw), body.y(rw)) < HANDS_TOGETHER
}
