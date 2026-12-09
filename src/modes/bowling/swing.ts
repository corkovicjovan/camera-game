import { LM, type Landmark } from '../../pose/PoseDetector'

// All heights are in torso lengths (shoulder middle to hip middle), so near and far
// kids work the same. "Drop" is how far the wrist is below its shoulder.

/** The arm counts as swung back (or up) when the wrist rises above this drop. */
const WOUND_DROP = 0.78
/** The wrist is at the bottom of the swing below this drop. */
const BOTTOM_DROP = 0.86
/** After the bottom, the wrist must rise this much to release the ball. */
const RISE_TO_RELEASE = 0.1
/** An arm that hangs at the bottom this long was lowered, not swung. */
const BOTTOM_TIMEOUT_MS = 900
/** A gap in the pose longer than this starts the arm over. */
const GAP_MS = 400
/** Peak wrist speed (torso lengths per second) of a gentle and of a strong swing. */
export const SLOW_SWING = 1.5
export const FAST_SWING = 7

const enum Stage { Ready, Wound, Bottom }

interface Arm {
  shoulder: number
  wrist: number
  stage: Stage
  lastX: number
  lastY: number
  lastT: number
  vx: number          // last wrist velocity, torso lengths per second (x already in frame heights)
  vy: number
  peak: number        // fastest wrist speed since the arm was wound
  lowest: number      // deepest drop at the bottom
  bottomSince: number
  drop: number
}

export interface Throw {
  speed: number   // peak wrist speed, torso lengths per second
  side: number    // -1..1, sideways part of the wrist motion at release (+ is right on screen)
}

function newArm(shoulder: number, wrist: number): Arm {
  return {
    shoulder, wrist, stage: Stage.Ready, lastX: 0, lastY: 0, lastT: -Infinity,
    vx: 0, vy: 0, peak: 0, lowest: 0, bottomSince: 0, drop: 1
  }
}

/**
 * Finds an underarm bowling swing in either arm: the wrist goes up (swing back), comes
 * down through the bottom, and starts to rise again (swing forward). The ball leaves the
 * hand at that moment. Works on any pose rate: it uses timestamps and does not need a
 * sample exactly at the bottom.
 */
export class SwingDetector {
  private readonly arms = [newArm(LM.leftShoulder, LM.leftWrist), newArm(LM.rightShoulder, LM.rightWrist)]
  /** True while an arm is swung back, ready to come down. */
  wound = false
  /** Wrist of the arm that moves most, mirrored camera coords, for drawing the ball in hand. */
  handX = 0.5
  handY = 0.6
  private hand = 1
  private cooldownUntil = 0

  reset(): void {
    for (const arm of this.arms) {
      arm.stage = Stage.Ready
      arm.lastT = -Infinity
      arm.peak = 0
    }
    this.wound = false
  }

  /** Feeds one pose. Returns a throw when a swing has just finished. aspect = frame width / height. */
  update(lm: readonly Landmark[], aspect: number, now: number): Throw | null {
    const shoulderY = (lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2
    const hipY = (lm[LM.leftHip].y + lm[LM.rightHip].y) / 2
    const torso = Math.max(0.05, hipY - shoulderY)
    let result: Throw | null = null
    this.wound = false

    for (const arm of this.arms) {
      const s = lm[arm.shoulder]
      const w = lm[arm.wrist]
      const x = (w.x * aspect) / torso
      const y = w.y / torso
      const drop = (w.y - s.y) / torso
      arm.drop = drop
      const dt = (now - arm.lastT) / 1000
      if (dt > GAP_MS / 1000 || dt <= 0) {
        arm.stage = Stage.Ready
        arm.vx = arm.vy = 0
      } else {
        arm.vx = (x - arm.lastX) / dt
        arm.vy = (y - arm.lastY) / dt
      }
      arm.lastX = x
      arm.lastY = y
      arm.lastT = now
      const speed = Math.hypot(arm.vx, arm.vy)

      switch (arm.stage) {
        case Stage.Ready:
          if (drop < WOUND_DROP) {
            arm.stage = Stage.Wound
            arm.peak = 0
          }
          break
        case Stage.Wound:
          arm.peak = Math.max(arm.peak, speed)
          if (drop > BOTTOM_DROP) {
            arm.stage = Stage.Bottom
            arm.lowest = drop
            arm.bottomSince = now
          }
          break
        case Stage.Bottom:
          arm.peak = Math.max(arm.peak, speed)
          arm.lowest = Math.max(arm.lowest, drop)
          if (drop < arm.lowest - RISE_TO_RELEASE) {
            // Swinging forward: the ball goes. Side motion compared with the whole motion.
            const total = Math.abs(arm.vx) + Math.abs(arm.vy)
            result ??= { speed: arm.peak, side: total > 0 ? arm.vx / total : 0 }
          } else if (now - arm.bottomSince > BOTTOM_TIMEOUT_MS) {
            arm.stage = Stage.Ready
          }
          break
      }
      if (arm.stage !== Stage.Ready) this.wound = true
    }
    // The ball sits in the hand that is higher, with some stickiness against jitter
    const other = 1 - this.hand
    if (this.arms[other].drop < this.arms[this.hand].drop - 0.15) this.hand = other
    if (result) {
      // Both arms start over. The cooldown keeps the follow-through from counting as a new swing back.
      for (const arm of this.arms) arm.stage = Stage.Ready
      this.cooldownUntil = now + 700
    }
    if (now < this.cooldownUntil) {
      for (const arm of this.arms) arm.stage = Stage.Ready
      this.wound = false
    }
    const w = lm[this.arms[this.hand].wrist]
    this.handX = w.x
    this.handY = w.y
    return result
  }
}
