import { LM, MIN_VISIBILITY, type Landmark } from '../pose/PoseDetector'
import { LOST_MS } from './types'

/*
 * Running on the spot and jumping, for one player, read from the pose: the knee lifts (or arm
 * pumps when the camera cannot see the legs) give a step rate, and the shoulders and hips
 * rising over the standing pose give a jump. The values are the ones Sprint Race was tuned
 * with (src/modes/race/RaceState.ts).
 */

/** Most steps per second that still count. */
export const MAX_CADENCE = 4.4
/** Knee lift needed for a step, as a share of the torso length, and the lower mark that re-arms it. */
const KNEE_UP = 0.24
const KNEE_DOWN = 0.12
/** The standing knee height is the lowest knee seen lately; it creeps up by this much per second. */
const KNEE_BASE_DECAY_PER_S = 0.012
/** Wrist height under the shoulder, in torso lengths: above UP is a pump up, below DOWN re-arms it. */
const ARM_UP = 0.55
const ARM_DOWN = 0.75
/** Arm pumps count only when no knee step came for this long, so legs lead when the camera sees them. */
const ARM_FALLBACK_MS = 1000
/** The same leg (or arm) twice in a row counts only after this gap; a new side counts after STEP_GAP_MS. */
const SAME_SIDE_MS = 400
const STEP_GAP_MS = 110
/** Steps older than this no longer count for the step rate. */
const STEP_WINDOW_MS = 1500
const STEP_RING = 6
/** Rise of the shoulders and hips over the standing pose, in torso lengths, that counts as a jump. */
const JUMP_RISE = 0.16
const JUMP_REARM = 0.07
/**
 * Seated jump: both wrists this many torso lengths above the shoulders (over the head). It
 * re-arms when both wrists are back under the shoulders.
 */
const HANDS_UP = 0.4
/** Time constant (ms) of the standing pose following the kid while they stand still. */
const BASE_FOLLOW_MS = 2200
/** Time constant (ms) for learning the standing pose while `learning` is on. */
const LEARN_MS = 230
/** Longest gap between two pose frames that still counts as one stream. */
const MAX_POSE_GAP_MS = 250

function visible(p: Landmark): boolean {
  return p.visibility > MIN_VISIBILITY && p.y < 0.98
}

export interface RunEvents {
  step(leg: boolean): void
  jump(): void
}

export class RunInput {
  /** Standing pose in camera frame units: shoulder and hip height, torso length, feet. */
  baseShoulder = 0.35
  baseHip = 0.6
  baseTorso = 0.25
  baseFoot = 0.95
  /** Body center in the camera frame. */
  centerX = 0.5
  /** Rise of the shoulders and hips over the standing pose, in torso lengths (jumping > 0). */
  rise = 0
  /** Both knees in view at the last pose. */
  legsSeen = false
  /**
   * Seated play ("I play sitting down"), set by the game; default off. Steps then come from arm
   * pumps only, counted at once, and a jump is both hands up over the head, since a seated kid
   * cannot lift the knees or rise.
   */
  seated = false
  private calibrated = false
  private poseAt = 0
  private readonly baseKnee: [number, number] = [NaN, NaN]
  private readonly kneeUp: [boolean, boolean] = [false, false]
  private readonly armUp: [boolean, boolean] = [false, false]
  private jumpUp = false
  private lastSide = -1
  private lastStepAt = -Infinity
  private lastKneeStepAt = -Infinity
  private readonly steps: number[] = new Array(STEP_RING).fill(0)
  private stepCount = 0

  constructor(private readonly events: RunEvents) {}

  /** Forgets the steps and the standing pose; the next poses learn it again. */
  reset(): void {
    this.calibrated = false
    this.poseAt = 0
    this.baseKnee[0] = this.baseKnee[1] = NaN
    this.kneeUp[0] = this.kneeUp[1] = false
    this.armUp[0] = this.armUp[1] = false
    this.jumpUp = false
    this.lastSide = -1
    this.lastStepAt = this.lastKneeStepAt = -Infinity
    this.stepCount = 0
    this.rise = 0
  }

  /**
   * Reads one pose; `now` is frame.timestamp. While `learning` (before the start, when the kid
   * stands still) the standing pose follows quickly and no steps or jumps are reported.
   */
  read(lm: readonly Landmark[], now: number, learning: boolean): void {
    const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder]
    const lh = lm[LM.leftHip], rh = lm[LM.rightHip]
    const shoulder = (ls.y + rs.y) / 2
    const hip = (lh.y + rh.y) / 2
    const torso = hip - shoulder
    if (torso < 0.03) return
    const dt = this.poseAt > 0 ? Math.min(MAX_POSE_GAP_MS, Math.max(0, now - this.poseAt)) : 0
    // Back after a walk: a new standing pose
    if (now - this.poseAt >= LOST_MS) this.calibrated = false
    this.poseAt = now
    this.centerX = (ls.x + rs.x + lh.x + rh.x) / 4

    const la = lm[LM.leftAnkle], ra = lm[LM.rightAnkle]
    const foot = visible(la) && visible(ra) ? Math.max(la.y, ra.y) + 0.02 : hip + torso * 1.8

    if (learning || !this.calibrated) {
      const k = this.calibrated ? 1 - Math.exp(-dt / LEARN_MS) : 1
      this.follow(shoulder, hip, torso, foot, k)
      this.calibrated = true
    }

    this.rise = ((this.baseShoulder - shoulder) + (this.baseHip - hip)) / 2 / this.baseTorso
    let up: boolean
    let down: boolean
    if (this.seated) {
      const lift = (wrist: Landmark, side: Landmark) =>
        wrist.visibility < MIN_VISIBILITY ? -Infinity : (side.y - wrist.y) / torso
      const left = lift(lm[LM.leftWrist], ls), right = lift(lm[LM.rightWrist], rs)
      up = left > HANDS_UP && right > HANDS_UP
      down = left < 0 && right < 0
    } else {
      up = this.rise > JUMP_RISE
      down = this.rise < JUMP_REARM
    }
    if (!this.jumpUp && up) {
      this.jumpUp = true
      if (!learning) this.events.jump()
    } else if (this.jumpUp && down) {
      this.jumpUp = false
    }
    if (!learning && Math.abs(this.rise) < JUMP_REARM) this.follow(shoulder, hip, torso, foot, 1 - Math.exp(-dt / BASE_FOLLOW_MS))

    // Seated: the knees do not count, a kid in a chair may jiggle them without running
    let legs = 0
    for (let leg = 0; leg < 2 && !this.seated; leg++) {
      const knee = lm[leg === 0 ? LM.leftKnee : LM.rightKnee]
      if (!visible(knee)) continue
      legs++
      const drop = (knee.y - (leg === 0 ? lh.y : rh.y)) / torso
      const base = this.baseKnee[leg]
      this.baseKnee[leg] = Number.isNaN(base) ? drop : Math.max(drop, base - (KNEE_BASE_DECAY_PER_S * dt) / 1000)
      const lift = this.baseKnee[leg] - drop
      if (!this.kneeUp[leg] && lift > KNEE_UP) {
        this.kneeUp[leg] = true
        if (this.countStep(leg, now, learning)) {
          this.lastKneeStepAt = now
          if (!learning) this.events.step(true)
        }
      } else if (this.kneeUp[leg] && lift < KNEE_DOWN) {
        this.kneeUp[leg] = false
      }
    }
    this.legsSeen = legs === 2

    for (let arm = 0; arm < 2; arm++) {
      const wrist = lm[arm === 0 ? LM.leftWrist : LM.rightWrist]
      if (wrist.visibility < MIN_VISIBILITY) continue
      const below = (wrist.y - (arm === 0 ? ls.y : rs.y)) / torso
      if (!this.armUp[arm] && below < ARM_UP) {
        this.armUp[arm] = true
        if ((this.seated || now - this.lastKneeStepAt > ARM_FALLBACK_MS) && this.countStep(2 + arm, now, learning) && !learning) {
          this.events.step(false)
        }
      } else if (this.armUp[arm] && below > ARM_DOWN) {
        this.armUp[arm] = false
      }
    }
  }

  /** Steps per second over the last moments, falling off when the steps stop. */
  cadence(now: number): number {
    let count = 0
    let oldest = now
    for (let k = 0; k < Math.min(this.stepCount, STEP_RING); k++) {
      const t = this.steps[k]
      if (now - t > STEP_WINDOW_MS) continue
      count++
      if (t < oldest) oldest = t
    }
    if (count < 2) return count === 1 ? 1000 / STEP_WINDOW_MS : 0
    const newest = this.lastStepAt
    let rate = ((count - 1) * 1000) / Math.max(1, newest - oldest)
    // A pause since the last step lowers the rate right away
    const since = now - newest
    if (since > 0) rate = Math.min(rate, (count * 1000) / (newest - oldest + since))
    return Math.min(rate, MAX_CADENCE)
  }

  private follow(shoulder: number, hip: number, torso: number, foot: number, k: number): void {
    this.baseShoulder += (shoulder - this.baseShoulder) * k
    this.baseHip += (hip - this.baseHip) * k
    this.baseTorso += (torso - this.baseTorso) * k
    this.baseFoot += (foot - this.baseFoot) * k
  }

  /** Counts a step on side 0-1 (legs) or 2-3 (arms) unless it came too soon. */
  private countStep(side: number, now: number, learning: boolean): boolean {
    if (now - this.lastStepAt < STEP_GAP_MS) return false
    if (side === this.lastSide && now - this.lastStepAt < SAME_SIDE_MS) return false
    this.lastSide = side
    this.lastStepAt = now
    if (learning) return true
    this.steps[this.stepCount % STEP_RING] = now
    this.stepCount++
    return true
  }
}
