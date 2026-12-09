import { LM, type Landmark, type TrackedPerson } from '../../pose/PoseDetector'

/** Lane borders across the camera frame (0-1), and how far past a border the body must go. */
const LANE_BORDERS = [0.4, 0.6]
const LANE_HYSTERESIS = 0.035

/** Jump: shoulders and hips rise this many torso lengths above the standing baseline. */
const JUMP_RISE = 0.18
const JUMP_REARM = 0.08
/** Duck: shoulders drop this many torso lengths below the baseline. */
const DUCK_DROP = 0.22
const DUCK_RELEASE = 0.12
/** Hands-up fallback: both wrists this many torso lengths above the shoulders. */
const HANDS_UP = 0.25

/**
 * Baseline smoothing as time constants, so it works the same at any pose rate: fast for the
 * first moments (countdown), then slow. The values match the old per-frame rates at 15 Hz.
 */
const FAST_MS = 800
const FAST_TAU_MS = 155
const SLOW_TAU_MS = 2200
/** Longest step between two pose frames that the baseline follows (after a gap or a pause). */
const MAX_STEP_MS = 200

/** Full body height (head top to feet) in torso lengths, and feet below the hips. */
export const BODY_TORSOS = 3.1
export const FEET_BELOW_HIPS = 1.4

/**
 * Turns the player's pose into runner input: lane from the body position, jump from a real
 * jump (or both hands up), duck from a squat. All heights are relative to a standing baseline
 * measured during the countdown, in torso lengths, so near and far players work the same.
 */
export class PoseInput {
  lane = 1
  ducking = false
  /** Set on the rising edge of a jump; the world clears it when it uses it. */
  jumpQueued = false
  /** True once a pose has been seen, so the cut-out can be placed. */
  seen = false
  /** Body center x in the camera frame (mirrored, 0-1), from the raw points so it matches the cut-out. */
  bodyX = 0.5
  baseShoulderY = 0.35
  baseHipY = 0.6
  torso = 0.25
  /** Last body rise and shoulder drop, in torso lengths (shown in the debug view). */
  rise = 0
  drop = 0

  private firstPose = -1
  private lastPose = 0
  private jumpArmed = true
  private handsArmed = true

  reset(): void {
    this.lane = 1
    this.ducking = false
    this.jumpQueued = false
    this.firstPose = -1
    this.jumpArmed = true
    this.handsArmed = true
  }

  /** Feet height in the camera frame when standing. */
  get baseFeetY(): number {
    return this.baseHipY + this.torso * FEET_BELOW_HIPS
  }

  /** `timestamp` is the pose frame time in ms. */
  update(person: TrackedPerson, timestamp: number): void {
    // Moves use the raw points: a jump lasts only a few frames, and smoothing would shave its
    // peak and add lag. The baseline below uses the smoothed points, which hold still better.
    const lm = person.rawLandmarks ?? person.landmarks
    const shoulderY = (lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2
    const hipY = (lm[LM.leftHip].y + lm[LM.rightHip].y) / 2
    this.bodyX = (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x + lm[LM.leftHip].x + lm[LM.rightHip].x) / 4
    this.seen = true
    this.updateLane(this.bodyX)

    const smooth = person.landmarks
    const smoothShoulderY = (smooth[LM.leftShoulder].y + smooth[LM.rightShoulder].y) / 2
    const smoothHipY = (smooth[LM.leftHip].y + smooth[LM.rightHip].y) / 2
    if (this.firstPose < 0) {
      this.firstPose = this.lastPose = timestamp
      this.baseShoulderY = smoothShoulderY
      this.baseHipY = smoothHipY
      this.torso = Math.max(0.08, smoothHipY - smoothShoulderY)
    }
    const step = Math.min(MAX_STEP_MS, Math.max(0, timestamp - this.lastPose))
    this.lastPose = timestamp

    const torso = this.torso
    const rise = (this.baseShoulderY - shoulderY + this.baseHipY - hipY) / 2 / torso
    const drop = (shoulderY - this.baseShoulderY) / torso
    this.rise = rise
    this.drop = drop

    // Real jump: the whole body goes up, once per jump
    if (rise > JUMP_RISE && this.jumpArmed) {
      this.jumpArmed = false
      this.jumpQueued = true
    } else if (rise < JUMP_REARM) {
      this.jumpArmed = true
    }

    // Fallback: both hands up high
    const handsUp = wristAbove(lm[LM.leftWrist], shoulderY, torso) && wristAbove(lm[LM.rightWrist], shoulderY, torso)
    if (handsUp && this.handsArmed) {
      this.handsArmed = false
      this.jumpQueued = true
    } else if (!handsUp) {
      this.handsArmed = true
    }

    if (drop > DUCK_DROP) this.ducking = true
    else if (drop < DUCK_RELEASE) this.ducking = false

    // Follow slow changes (stepping closer or back) only while standing normally
    if (Math.abs(rise) < JUMP_REARM && drop < DUCK_RELEASE) {
      const tau = timestamp - this.firstPose < FAST_MS ? FAST_TAU_MS : SLOW_TAU_MS
      const rate = 1 - Math.exp(-step / tau)
      this.baseShoulderY += (smoothShoulderY - this.baseShoulderY) * rate
      this.baseHipY += (smoothHipY - this.baseHipY) * rate
      this.torso += (Math.max(0.08, smoothHipY - smoothShoulderY) - this.torso) * rate
    }
  }

  /** Lane with hysteresis: a border must be passed by a margin, so standing on it does not flicker. */
  private updateLane(x: number): void {
    let lane = this.lane
    while (lane > 0 && x < LANE_BORDERS[lane - 1] - LANE_HYSTERESIS) lane--
    while (lane < 2 && x > LANE_BORDERS[lane] + LANE_HYSTERESIS) lane++
    this.lane = lane
  }
}

function wristAbove(wrist: Landmark, shoulderY: number, torso: number): boolean {
  return wrist.visibility > 0.4 && wrist.y < shoulderY - torso * HANDS_UP
}
