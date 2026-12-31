import { Seen } from '../../game/playClock'
import { LANDMARK_COUNT, LM, MIN_VISIBILITY, type Landmark, type TrackedPerson } from '../../pose/PoseDetector'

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
/** A wrist with a lower visibility does not count. */
const WRIST_VISIBILITY = 0.4

/** Arms only: lean the shoulders this many torso lengths past the hips to go to a side lane, and under this to come back. */
const LEAN_OUT = 0.28
const LEAN_BACK = 0.15
/** Arms only: both wrists this many torso lengths below the hips to duck, and above this to stand up. */
const HANDS_DOWN = 0.45
const HANDS_DOWN_RELEASE = 0.3
/** Arms only, hips out of view: the lean is measured from the shoulder middle's slow average. */
const LEAN_BASE_TAU_MS = 3000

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
 * Turns the player's pose into runner input. All heights are relative to a standing baseline
 * measured during the countdown, in torso lengths, so near and far players work the same.
 *
 * Full body (default): lane from the body position, jump from a real jump (or both hands up),
 * duck from a squat. Arms only (small rooms and phones, where the camera does not see the
 * feet): lane from a lean to the side, jump from both hands up, duck from both hands down
 * (or a bow).
 */
export class PoseInput {
  lane = 1
  ducking = false
  /** Set on the rising edge of a jump; the world clears it when it uses it. */
  jumpQueued = false
  /** The first pose after a stop: the world takes the lane and the duck without a move, and clears it. */
  resumed = false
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
  /** Arms-only control (set by the mode), and the last lean in torso lengths (+ is right on screen). */
  armsOnly = false
  lean = 0
  /** Pose time since the camera last saw an ankle, and for how long it has seen one without a break (ms). */
  feetHiddenMs = 0
  feetSeenMs = 0
  /** The smoothed points of the last pose (mirrored, 0-1), for the costume. */
  readonly points: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }))

  private readonly pose = new Seen()
  private firstPose = -1
  private lastPose = 0
  private jumpArmed = true
  private handsArmed = true
  /** Squat (full body) or bow (arms only): the shoulders are down. */
  private bowed = false
  private handsDown = false
  private leanBaseX = 0.5
  private lastFeetAt = 0
  private feetSince = -1

  /** `aspect`: camera frame width / height, to compare sideways and up-down distances. */
  constructor(private readonly aspect: () => number) {}

  reset(): void {
    this.lane = 1
    this.ducking = false
    this.jumpQueued = false
    this.firstPose = -1
    this.jumpArmed = true
    this.handsArmed = true
    this.bowed = false
    this.handsDown = false
    this.lean = 0
  }

  /** Feet height in the camera frame when standing. */
  get baseFeetY(): number {
    return this.baseHipY + this.torso * FEET_BELOW_HIPS
  }

  /** `timestamp` is the pose frame time in ms. */
  update(person: TrackedPerson, timestamp: number): void {
    const first = this.pose.mark(timestamp)
    const queued = this.jumpQueued
    // Moves use the raw points: a jump lasts only a few frames, and smoothing would shave its
    // peak and add lag. The baseline below uses the smoothed points, which hold still better.
    const lm = person.rawLandmarks ?? person.landmarks
    const shoulderX = (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2
    const shoulderY = (lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2
    const hipX = (lm[LM.leftHip].x + lm[LM.rightHip].x) / 2
    const hipY = (lm[LM.leftHip].y + lm[LM.rightHip].y) / 2
    const hipsSeen = lm[LM.leftHip].visibility >= MIN_VISIBILITY && lm[LM.rightHip].visibility >= MIN_VISIBILITY
    this.bodyX = (shoulderX + hipX) / 2
    this.seen = true

    const smooth = person.landmarks
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      const from = smooth[i]
      const to = this.points[i]
      to.x = from.x
      to.y = from.y
      to.visibility = from.visibility
    }
    const smoothShoulderY = (smooth[LM.leftShoulder].y + smooth[LM.rightShoulder].y) / 2
    const smoothHipY = (smooth[LM.leftHip].y + smooth[LM.rightHip].y) / 2
    if (this.firstPose < 0) {
      this.firstPose = this.lastPose = this.lastFeetAt = timestamp
      this.baseShoulderY = smoothShoulderY
      this.baseHipY = smoothHipY
      this.torso = Math.max(0.08, smoothHipY - smoothShoulderY)
      this.leanBaseX = shoulderX
    }
    const step = Math.min(MAX_STEP_MS, Math.max(0, timestamp - this.lastPose))
    this.lastPose = timestamp

    // Feet in view, for the automatic switch to arms only
    if (lm[LM.leftAnkle].visibility >= MIN_VISIBILITY || lm[LM.rightAnkle].visibility >= MIN_VISIBILITY) {
      if (this.feetSince < 0) this.feetSince = timestamp
      this.lastFeetAt = timestamp
    } else {
      this.feetSince = -1
    }
    this.feetHiddenMs = timestamp - this.lastFeetAt
    this.feetSeenMs = this.feetSince < 0 ? 0 : timestamp - this.feetSince

    const torso = this.torso
    // Arms only: the hips may be out of view, so the rise is from the shoulders alone
    const rise = this.armsOnly
      ? (this.baseShoulderY - shoulderY) / torso
      : (this.baseShoulderY - shoulderY + this.baseHipY - hipY) / 2 / torso
    const drop = (shoulderY - this.baseShoulderY) / torso
    this.rise = rise
    this.drop = drop

    if (this.armsOnly) {
      this.updateLean(shoulderX, hipsSeen ? hipX : null, step)
    } else {
      this.updateLane(this.bodyX)
      // Real jump: the whole body goes up, once per jump
      if (rise > JUMP_RISE && this.jumpArmed) {
        this.jumpArmed = false
        this.jumpQueued = true
      } else if (rise < JUMP_REARM) {
        this.jumpArmed = true
      }
    }

    // Both hands up high: the jump of arms only, and a fallback for the full body
    const handsUp = wristAbove(lm[LM.leftWrist], shoulderY, torso) && wristAbove(lm[LM.rightWrist], shoulderY, torso)
    if (handsUp && this.handsArmed) {
      this.handsArmed = false
      this.jumpQueued = true
    } else if (!handsUp) {
      this.handsArmed = true
    }
    // Hands that went up in a stop are no jump
    if (first) {
      this.jumpQueued = queued
      this.resumed = true
    }

    if (drop > DUCK_DROP) this.bowed = true
    else if (drop < DUCK_RELEASE) this.bowed = false
    // Both hands down low, past where they hang when standing
    const hipLine = hipsSeen ? hipY : shoulderY + torso
    const left = lm[LM.leftWrist]
    const right = lm[LM.rightWrist]
    if (wristBelow(left, hipLine + torso * HANDS_DOWN) && wristBelow(right, hipLine + torso * HANDS_DOWN)) {
      this.handsDown = true
    } else if (!wristBelow(left, hipLine + torso * HANDS_DOWN_RELEASE) || !wristBelow(right, hipLine + torso * HANDS_DOWN_RELEASE)) {
      this.handsDown = false
    }
    this.ducking = this.bowed || (this.armsOnly && this.handsDown)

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

  /**
   * Arms only: the lane from a lean to the side, the shoulders past the hips. Without the
   * hips in view, past the slow average of the shoulder middle while standing upright.
   */
  private updateLean(shoulderX: number, hipX: number | null, step: number): void {
    if (hipX !== null) this.leanBaseX = hipX
    const lean = ((shoulderX - this.leanBaseX) * this.aspect()) / this.torso
    if (hipX === null && Math.abs(lean) < LEAN_BACK) {
      this.leanBaseX += (shoulderX - this.leanBaseX) * (1 - Math.exp(-step / LEAN_BASE_TAU_MS))
    }
    this.lean = lean
    if (lean > LEAN_OUT) this.lane = 2
    else if (lean < -LEAN_OUT) this.lane = 0
    else if (Math.abs(lean) < LEAN_BACK) this.lane = 1
  }
}

function wristAbove(wrist: Landmark, shoulderY: number, torso: number): boolean {
  return wrist.visibility > WRIST_VISIBILITY && wrist.y < shoulderY - torso * HANDS_UP
}

/** A wrist out of the bottom of the picture (a phone close up) counts by its guessed place. */
function wristBelow(wrist: Landmark, y: number): boolean {
  return (wrist.visibility > WRIST_VISIBILITY || wrist.y > 1) && wrist.y > y
}
