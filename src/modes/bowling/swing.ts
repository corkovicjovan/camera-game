import { Seen } from '../../game/playClock'
import { DEFAULT_SWING, elbowAngle, SwingArm, type BodyProfile } from '../../pose/calibration'
import { LM, type Landmark } from '../../pose/PoseDetector'

// Angles in radians, from the hanging arm. See SwingArm in pose/calibration for how the angle
// comes from the wrist height and the wrist depth (MediaPipe z).

const DEG = Math.PI / 180
/** The arm is swung back once its angle passes this share of the player's widest swing (from
 *  the calibration), kept between WIND_MIN and WIND_MAX, so a 30° swing always counts. */
const WIND_SHARE = 0.45
const WIND_MIN = 15 * DEG
const WIND_MAX = 20 * DEG
/** The arm is at the bottom when its angle falls below this share of the back swing, or BOTTOM_MIN. */
const BOTTOM_SHARE = 0.4
const BOTTOM_MIN = 10 * DEG
/** After the bottom, the angle grows by this share of the back swing (at least RISE_MIN):
 *  the forward swing starts, and the ball goes. */
const RISE_SHARE = 0.25
const RISE_MIN = 8 * DEG
/** A rise this far behind the body (by depth) is the back swing, not the forward swing. */
const BACK_ANGLE = -4 * DEG
/** A swing starts from a hanging arm: the angle must pass the wind angle this soon after the
 *  straight arm last hung near the bottom. An arm lowered from waving or scratching does not. */
const FROM_HANG_MS = 700
/** Swung back this long without coming down: the arm was raised, not swung. */
const WOUND_MS = 1500
/** An arm that hangs at the bottom this long was lowered, not swung. */
const BOTTOM_TIMEOUT_MS = 900
/** A gap in the pose longer than this starts the arm over. */
const GAP_MS = 400
/** No throw below this arm speed at the bottom (radians per second): an arm lowered slowly. */
const MIN_RATE = 0.9
/** Arm speed (radians per second) of a full-power roll, per radian of the player's widest
 *  swing: a kid with a small swing rolls as hard as an adult with a big one. A quarter of it
 *  rolls the slowest ball. */
const FULL_RATE_PER_RANGE = 3.5
/** After a throw, no new swing starts for this long: the follow-through is not a swing back. */
const COOLDOWN_MS = 700

/**
 * Seated play: the chair and the armrests keep the swing small, the hand may not hang far
 * below the hips, and an arm that swings past a wheel bends a little. So a smaller swing,
 * a slower arm and a slightly bent elbow count, and the arm may start from the lap.
 */
const SEATED = {
  windShare: 0.35,
  windMin: 10 * DEG,
  windMax: 15 * DEG,
  fromHangMs: 1500,
  minRate: 0.6,
  /** Elbow angle on screen that counts as straight enough. */
  elbow: 110 * DEG,
  /** The wrist must be seen at least this well. */
  visibility: 0.5
}

const enum Stage { Ready, Wound, Bottom }

interface Arm {
  readonly angle: SwingArm
  readonly shoulder: number
  readonly wrist: number
  stage: Stage
  lastT: number
  /** Largest angle of the back swing, and when. */
  peak: number
  peakAt: number
  woundAt: number
  bottomAt: number
  /** Last time the straight arm hung near the bottom. */
  hangAt: number
  /** Smallest angle at the bottom. */
  low: number
  /** Arm speed at the bottom, radians per second. */
  rate: number
  drop: number
}

export interface Throw {
  /** 0: the slowest roll, 1: the fastest. */
  power: number
  /** Back swing angle, radians, and arm speed at the bottom, radians per second. */
  angle: number
  rate: number
}

function newArm(side: 0 | 1): Arm {
  return {
    angle: new SwingArm(side),
    shoulder: side === 0 ? LM.leftShoulder : LM.rightShoulder,
    wrist: side === 0 ? LM.leftWrist : LM.rightWrist,
    stage: Stage.Ready, lastT: -Infinity, peak: 0, peakAt: 0, woundAt: 0, bottomAt: 0, hangAt: -Infinity, low: 0, rate: 0, drop: 1
  }
}

/**
 * Finds an underarm bowling swing in either arm: a straight arm swings from hanging back (or
 * up), comes down through the bottom, and starts forward. The ball leaves the hand at that moment.
 * A bent elbow (waving, scratching) or a hand above the shoulder starts the arm over.
 * The angles scale with the player's calibrated swing, so small swings of small kids work.
 * Works on any pose rate: it uses timestamps and does not need a sample at the bottom.
 */
export class SwingDetector {
  private readonly arms = [newArm(0), newArm(1)]
  /** True while an arm is swung back, ready to come down. */
  wound = false
  /** Wrist of the arm that moves most, mirrored camera coords, for drawing the ball in hand. */
  handX = 0.5
  handY = 0.6
  private hand = 1
  private cooldownUntil = 0
  private readonly pose = new Seen()
  private range = DEFAULT_SWING
  /** Seated play: see SEATED. */
  seated = false

  /** Sets the player who bowls next: their widest swing and hanging arms, or the defaults. */
  configure(body: BodyProfile | null): void {
    const swung = body?.steps.includes('swing') ?? false
    this.range = swung ? body!.swing : DEFAULT_SWING
    // Seated, the swing is never wider than an average standing one, and the hang is learned
    // live: a calibration from standing would make the hanging arm look swung back
    if (this.seated) this.range = Math.min(this.range, DEFAULT_SWING)
    this.arms.forEach((arm, i) => arm.angle.reset(swung && !this.seated ? body!.hang[i] : 0))
  }

  reset(): void {
    for (const arm of this.arms) {
      arm.stage = Stage.Ready
      arm.lastT = -Infinity
    }
    this.wound = false
  }

  /** Feeds one pose. Returns a throw when a swing has just finished. aspect = frame width / height. */
  update(lm: readonly Landmark[], aspect: number, now: number): Throw | null {
    // No swing across a stop
    if (this.pose.mark(now)) this.reset()
    let result: Throw | null = null
    this.wound = false
    const seated = this.seated
    const wind = seated
      ? Math.min(SEATED.windMax, Math.max(SEATED.windMin, SEATED.windShare * this.range))
      : Math.min(WIND_MAX, Math.max(WIND_MIN, WIND_SHARE * this.range))
    const fromHang = seated ? SEATED.fromHangMs : FROM_HANG_MS
    const minRate = seated ? SEATED.minRate : MIN_RATE

    for (const arm of this.arms) {
      let dt = (now - arm.lastT) / 1000
      if (dt > GAP_MS / 1000 || dt <= 0) {
        arm.stage = Stage.Ready
        dt = 0
      }
      arm.lastT = now
      const a = arm.angle
      a.update(lm, aspect, dt)
      arm.drop = lm[arm.wrist].y - lm[arm.shoulder].y
      const straight = a.straight || (seated && this.straightEnough(lm, aspect, arm))
      if (!straight) arm.stage = Stage.Ready
      else if (a.size < BOTTOM_MIN) arm.hangAt = now

      switch (arm.stage) {
        case Stage.Ready:
          if (straight && a.size > wind && now - arm.hangAt < fromHang) this.wind(arm, a.size, now)
          break
        case Stage.Wound: {
          if (a.size > arm.peak) {
            arm.peak = a.size
            arm.peakAt = now
          }
          const bottom = Math.max(BOTTOM_MIN, BOTTOM_SHARE * arm.peak)
          if (a.size < bottom) {
            // Down from the peak like a pendulum, angle = peak · cos(ω t): ω from the time it took
            arm.rate = (arm.peak * Math.acos(bottom / arm.peak)) / Math.max(0.03, (now - arm.peakAt) / 1000)
            arm.stage = Stage.Bottom
            arm.bottomAt = now
            arm.low = a.size
          } else if (now - arm.woundAt > WOUND_MS) {
            arm.stage = Stage.Ready
          }
          break
        }
        case Stage.Bottom:
          arm.low = Math.min(arm.low, a.size)
          if (a.size > arm.low + Math.max(RISE_MIN, RISE_SHARE * arm.peak)) {
            if (a.angle < BACK_ANGLE) {
              // Going back, not forward: that was a push away, this is the back swing
              this.wind(arm, a.size, now)
            } else if (arm.rate >= minRate) {
              const full = FULL_RATE_PER_RANGE * this.range
              const power = Math.min(1, Math.max(0, (arm.rate - 0.25 * full) / (0.75 * full)))
              result ??= { power, angle: arm.peak, rate: arm.rate }
            } else {
              arm.stage = Stage.Ready
            }
          } else if (now - arm.bottomAt > BOTTOM_TIMEOUT_MS) {
            arm.stage = Stage.Ready
          }
          break
      }
      if (arm.stage !== Stage.Ready) this.wound = true
    }
    // The ball sits in the hand that is higher, with some stickiness against jitter
    const other = 1 - this.hand
    if (this.arms[other].drop < this.arms[this.hand].drop - 0.04) this.hand = other
    if (result) this.cooldownUntil = now + COOLDOWN_MS
    if (now < this.cooldownUntil) {
      // Both arms start over; the follow-through does not count as a new swing back
      for (const arm of this.arms) arm.stage = Stage.Ready
      this.wound = false
    }
    const w = lm[this.arms[this.hand].wrist]
    this.handX = w.x
    this.handY = w.y
    return result
  }

  /** Seated: a slightly bent arm below the shoulder, with the wrist in view. */
  private straightEnough(lm: readonly Landmark[], aspect: number, arm: Arm): boolean {
    const w = lm[arm.wrist]
    return w.visibility >= SEATED.visibility && w.y > lm[arm.shoulder].y &&
      elbowAngle(lm, aspect, arm.angle.side) >= SEATED.elbow
  }

  private wind(arm: Arm, angle: number, now: number): void {
    arm.stage = Stage.Wound
    arm.peak = angle
    arm.peakAt = now
    arm.woundAt = now
  }
}
