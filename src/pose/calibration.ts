import { LM, type Landmark } from './PoseDetector'

/*
 * Body sizes per player, measured once in a short calibration (see game/CalibrationWizard)
 * and kept for this session. Games read them instead of fixed constants, so a small kid and
 * a tall adult get the same game feel.
 *
 * Lengths are in shoulder widths or torso lengths, so they do not change when the player
 * steps closer to the camera or farther away. Angles are in radians.
 */

/** The calibration steps, in the order the wizard runs them. */
export type CalStep = 'tpose' | 'reach' | 'swing'
export const CAL_STEPS: readonly CalStep[] = ['tpose', 'reach', 'swing']

export interface BodyProfile {
  /** Shoulder middle to hip middle, and ear to ear, in shoulder widths: to know the player again. */
  torso: number
  head: number
  /** Shoulder to wrist of a straight arm, in shoulder widths. */
  arm: number
  /** Arm angle above level in the T-pose, [left, right]: where this player holds a "level" arm. */
  level: [number, number]
  /** Widest bowling swing seen, angle from the hanging arm. */
  swing: number
  /** Drop of the hanging wrist below its shoulder, in torso lengths, [left, right]. */
  hang: [number, number]
  /** The steps measured so far; the others keep the defaults below. */
  steps: CalStep[]
}

/** Average proportions, used for a player who skipped the calibration. */
export const DEFAULT_ARM = 1.4
export const DEFAULT_SWING = (50 * Math.PI) / 180
const DEFAULT_HANG = 1.1

const MIN_VISIBILITY = 0.3
/** An arm is straight when the elbow angle on screen is at least this. A straight arm stays
 *  straight on screen from any side, so a bent elbow on screen is a bent arm. */
export const STRAIGHT_ELBOW = (130 * Math.PI) / 180
/** The T-pose and the reach must be held this long. */
const TPOSE_MS = 1000
const REACH_MS = 600
/** A pose that breaks for less than this does not start the hold over (tracking flickers). */
const BREAK_MS = 150
/** T-pose: wrists this far out to the side of their shoulders, at most this far from level. */
const TPOSE_OUT = 0.8
const TPOSE_TILT = (30 * Math.PI) / 180
/** Reach: a wrist this far above its shoulder. */
const REACH_UP = 1.0
/** Swing step: a half swing counts from this angle; done after this many half swings. */
const SWING_COUNT = (15 * Math.PI) / 180
const SWING_HALVES = 3
/** The measured swing is kept in this range. */
const SWING_MIN = (20 * Math.PI) / 180
const SWING_MAX = (80 * Math.PI) / 180
/** Two players are the same when torso and head ratios differ by less than this share. */
const SAME_TORSO = 0.1
const SAME_HEAD = 0.15

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

export function newProfile(): BodyProfile {
  return { torso: 0, head: 0, arm: DEFAULT_ARM, level: [0, 0], swing: DEFAULT_SWING, hang: [DEFAULT_HANG, DEFAULT_HANG], steps: [] }
}

/** Shoulder width in frame heights. */
export function shoulderWidth(lm: readonly Landmark[], aspect: number): number {
  const ls = lm[LM.leftShoulder]
  const rs = lm[LM.rightShoulder]
  return Math.max(0.01, Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y))
}

/** Shoulder middle to hip middle, in frame heights. */
export function torsoLength(lm: readonly Landmark[], aspect: number): number {
  const sx = (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2
  const sy = (lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2
  const hx = (lm[LM.leftHip].x + lm[LM.rightHip].x) / 2
  const hy = (lm[LM.leftHip].y + lm[LM.rightHip].y) / 2
  return Math.max(0.02, Math.hypot((sx - hx) * aspect, sy - hy))
}

/** Elbow angle on screen, π for a straight arm. side 0: the player's left arm, 1: right. */
export function elbowAngle(lm: readonly Landmark[], aspect: number, side: 0 | 1): number {
  const s = lm[side === 0 ? LM.leftShoulder : LM.rightShoulder]
  const e = lm[side === 0 ? LM.leftElbow : LM.rightElbow]
  const w = lm[side === 0 ? LM.leftWrist : LM.rightWrist]
  const ax = (s.x - e.x) * aspect
  const ay = s.y - e.y
  const bx = (w.x - e.x) * aspect
  const by = w.y - e.y
  const la = Math.hypot(ax, ay)
  const lb = Math.hypot(bx, by)
  if (la < 1e-6 || lb < 1e-6) return Math.PI
  return Math.acos(clamp((ax * bx + ay * by) / (la * lb), -1, 1))
}

/** Body shape for knowing a player again: [torso, head] in shoulder widths. */
export function bodyShape(lm: readonly Landmark[], aspect: number): [number, number] {
  const sw = shoulderWidth(lm, aspect)
  const le = lm[LM.leftEar]
  const re = lm[LM.rightEar]
  return [torsoLength(lm, aspect) / sw, Math.hypot((le.x - re.x) * aspect, le.y - re.y) / sw]
}

/** The profile in `profiles` that fits this body shape best, or null when none fits. */
export function matchProfile(
  shape: readonly [number, number], profiles: readonly BodyProfile[], skip: ReadonlySet<BodyProfile> = new Set()
): BodyProfile | null {
  let best: BodyProfile | null = null
  let bestCost = Infinity
  for (const p of profiles) {
    if (skip.has(p)) continue
    const dt = Math.abs(shape[0] - p.torso) / p.torso
    const dh = Math.abs(shape[1] - p.head) / p.head
    if (!(dt <= SAME_TORSO && dh <= SAME_HEAD)) continue // also skips NaN from an unseen head
    const cost = dt / SAME_TORSO + dh / SAME_HEAD
    if (cost < bestCost) {
      bestCost = cost
      best = p
    }
  }
  return best
}

/** Body sizes measured in this session (the page), newest last. */
export const sessionProfiles: BodyProfile[] = []

// --------------------------------------------------------------- arm swing angle

/** Hang baseline follows a lower arm this fast (share per frame), and a raised arm this slowly
 *  (torso lengths per second), so a swing does not pull it up. */
const BASE_RISE = 0.3
const BASE_LEAK = 0.05
/** The angle from the wrist height alone is noisy near the bottom; it counts from here on. */
const DROP_ANGLE_MIN = (14 * Math.PI) / 180
/** The depth of the hanging wrist follows over this many seconds. */
const Z_HANG_S = 1.5

/**
 * The angle of one arm swinging from the shoulder, forward (toward the camera) and back,
 * from the wrist height below the shoulder and the MediaPipe depth (z) of the wrist.
 *
 * The camera sees a swing toward it mostly in depth: at 30° the wrist rises only 13% of
 * the arm, but moves half an arm in depth. Depth is noisier than height, so both count:
 * the depth gives the direction and small angles, the height gives large angles (the model
 * often guesses the depth of a hand behind the body).
 */
export class SwingArm {
  /** Signed angle from depth and height: + forward, − back. */
  angle = 0
  /** Size of the swing angle from both signals. */
  size = 0
  /** The arm is straight and the wrist is below the shoulder. */
  straight = false
  /** Hanging wrist drop in torso lengths; 0 until seen. */
  base = 0
  private zHang = 0
  private zSeen = false

  constructor(readonly side: 0 | 1) {}

  /** Starts over, with the hang from a calibration (torso lengths) or unknown (0). */
  reset(hang = 0): void {
    this.base = hang
    this.zSeen = false
    this.angle = 0
    this.size = 0
  }

  update(lm: readonly Landmark[], aspect: number, dt: number): void {
    const s = lm[this.side === 0 ? LM.leftShoulder : LM.rightShoulder]
    const w = lm[this.side === 0 ? LM.leftWrist : LM.rightWrist]
    const torso = torsoLength(lm, aspect)
    const drop = (w.y - s.y) / torso
    if (drop > this.base) this.base += (drop - this.base) * (this.base === 0 ? 1 : BASE_RISE)
    else this.base = Math.max(drop, this.base - BASE_LEAK * dt)
    const arm = Math.max(0.2, this.base) * torso
    const c = clamp((w.y - s.y) / arm, -1, 1)
    // Wrist depth before the shoulder, in arm lengths; z is in frame widths
    const z = ((w.z - s.z) * aspect) / arm
    if (!this.zSeen) {
      this.zHang = z
      this.zSeen = true
    } else if (c > 0.985) {
      this.zHang += (z - this.zHang) * Math.min(1, dt / Z_HANG_S)
    }
    const forward = clamp(this.zHang - z, -1, 1)
    this.angle = Math.atan2(forward, Math.max(0, c))
    const fromDrop = Math.acos(c)
    this.size = Math.max(Math.abs(this.angle), fromDrop >= DROP_ANGLE_MIN ? fromDrop : 0)
    this.straight = c > 0.3 && w.visibility >= MIN_VISIBILITY && elbowAngle(lm, aspect, this.side) >= STRAIGHT_ELBOW
  }
}

// --------------------------------------------------------------- calibration steps

/** One step of the calibration for one player: feed poses, read the progress, then apply. */
export interface StepMeter {
  /** Progress 0-1; 1 when the step is done. */
  update(lm: readonly Landmark[], aspect: number, now: number): number
  /** Writes what the step measured into the profile. */
  apply(profile: BodyProfile): void
}

export function stepMeter(step: CalStep): StepMeter {
  return step === 'tpose' ? new TPoseMeter() : step === 'reach' ? new ReachMeter() : new SwingMeter()
}

/** Holds a pose for a while; samples are kept only for the current hold. */
abstract class HoldMeter implements StepMeter {
  private since = -1
  private brokeAt = -1
  protected count = 0
  private progress = 0

  constructor(private readonly holdMs: number) {}

  /** Checks the pose; when it is right, adds a sample and returns true. */
  protected abstract sample(lm: readonly Landmark[], aspect: number): boolean
  protected abstract clear(): void
  abstract apply(profile: BodyProfile): void

  update(lm: readonly Landmark[], aspect: number, now: number): number {
    if (this.progress >= 1) return 1
    if (this.sample(lm, aspect)) {
      if (this.since < 0) this.since = now
      this.brokeAt = -1
      this.count++
    } else if (this.since >= 0) {
      if (this.brokeAt < 0) this.brokeAt = now
      if (now - this.brokeAt > BREAK_MS) {
        this.since = -1
        this.count = 0
        this.clear()
      }
    }
    this.progress = this.since < 0 ? 0 : Math.min(1, (now - this.since) / this.holdMs)
    return this.progress
  }
}

/** Arms straight out to the sides near level: arm length, the player's "level", body shape. */
class TPoseMeter extends HoldMeter {
  private arm = 0
  private level: [number, number] = [0, 0]
  private torso = 0
  private head = 0

  constructor() {
    super(TPOSE_MS)
  }

  protected clear(): void {
    this.arm = 0
    this.level = [0, 0]
    this.torso = 0
    this.head = 0
  }

  protected sample(lm: readonly Landmark[], aspect: number): boolean {
    const sw = shoulderWidth(lm, aspect)
    const ext: number[] = []
    const lv: number[] = []
    for (const side of [0, 1] as const) {
      const s = lm[side === 0 ? LM.leftShoulder : LM.rightShoulder]
      const w = lm[side === 0 ? LM.leftWrist : LM.rightWrist]
      if (w.visibility < MIN_VISIBILITY) return false
      const out = ((side === 0 ? s.x - w.x : w.x - s.x) * aspect) / sw
      const up = (s.y - w.y) / sw
      const len = Math.hypot(out, up)
      if (out < TPOSE_OUT || Math.abs(Math.atan2(up, out)) > TPOSE_TILT) return false
      if (elbowAngle(lm, aspect, side) < STRAIGHT_ELBOW) return false
      ext.push(len)
      lv.push(Math.asin(clamp(up / len, -1, 1)))
    }
    const [torso, head] = bodyShape(lm, aspect)
    this.arm += (ext[0] + ext[1]) / 2
    this.level[0] += lv[0]
    this.level[1] += lv[1]
    this.torso += torso
    this.head += head
    return true
  }

  apply(p: BodyProfile): void {
    const n = Math.max(1, this.count)
    p.arm = Math.max(p.steps.includes('reach') ? p.arm : 0, this.arm / n)
    p.level = [this.level[0] / n, this.level[1] / n]
    p.torso = this.torso / n
    p.head = this.head / n
  }
}

/** One or both arms straight up: a second arm length, with no arm pointing at the camera. */
class ReachMeter extends HoldMeter {
  private arm = 0

  constructor() {
    super(REACH_MS)
  }

  protected clear(): void {
    this.arm = 0
  }

  protected sample(lm: readonly Landmark[], aspect: number): boolean {
    const sw = shoulderWidth(lm, aspect)
    let best = 0
    for (const side of [0, 1] as const) {
      const s = lm[side === 0 ? LM.leftShoulder : LM.rightShoulder]
      const w = lm[side === 0 ? LM.leftWrist : LM.rightWrist]
      if (w.visibility < MIN_VISIBILITY || (s.y - w.y) / sw < REACH_UP) continue
      if (elbowAngle(lm, aspect, side) < STRAIGHT_ELBOW) continue
      best = Math.max(best, Math.hypot((w.x - s.x) * aspect, w.y - s.y) / sw)
    }
    if (best === 0) return false
    this.arm += best
    return true
  }

  apply(p: BodyProfile): void {
    // An arm seen at a slant looks short: keep the longer of the T-pose and the reach
    p.arm = Math.max(p.steps.includes('tpose') ? p.arm : 0, this.arm / Math.max(1, this.count))
  }
}

/** Swing an arm forward and back a few times: the widest swing and the hanging arm. */
class SwingMeter implements StepMeter {
  private readonly arms = [new SwingArm(0), new SwingArm(1)]
  /** Largest angle of the current half swing, and of each finished half swing, per arm. */
  private readonly peak = [0, 0]
  private readonly peaks: number[][] = [[], []]
  private lastAt = -1

  update(lm: readonly Landmark[], aspect: number, now: number): number {
    const dt = this.lastAt < 0 ? 0 : Math.min(0.2, (now - this.lastAt) / 1000)
    this.lastAt = now
    let done = 0
    this.arms.forEach((arm, i) => {
      arm.update(lm, aspect, dt)
      if (arm.straight && arm.size > this.peak[i]) this.peak[i] = arm.size
      // A half swing ends when the arm comes back down through the bottom
      if (arm.size < SWING_COUNT * 0.5 && this.peak[i] >= SWING_COUNT) {
        this.peaks[i].push(this.peak[i])
        this.peak[i] = 0
      } else if (!arm.straight) {
        this.peak[i] = 0
      }
      done = Math.max(done, this.peaks[i].length / SWING_HALVES)
    })
    return Math.min(1, done)
  }

  apply(p: BodyProfile): void {
    const i = this.peaks[0].length >= this.peaks[1].length ? 0 : 1
    const peaks = [...this.peaks[i]].sort((a, b) => b - a).slice(0, 2)
    if (peaks.length > 0) p.swing = clamp(peaks.reduce((a, b) => a + b, 0) / peaks.length, SWING_MIN, SWING_MAX)
    for (const k of [0, 1] as const) if (this.arms[k].base > 0) p.hang[k] = this.arms[k].base
  }
}
