import { Seen } from '../../game/playClock'
import { LM, type Landmark } from '../../pose/PoseDetector'

/**
 * Turns pose frames into boxing input: where each glove is, punches, the block pose
 * and leaning to the side. Everything is measured in shoulder widths, so it works
 * for small and tall players and at any distance from the camera. Time windows are
 * in milliseconds, so it works at 15 and at 30 pose frames per second.
 */

/**
 * Gloves and elbows count as seen from this visibility. Robot Boxing keeps its own tuned value,
 * between the looser hand cut (MIN_HAND_VISIBILITY) and the pose cut (MIN_VISIBILITY):
 * changing it changes when a glove drops out during a punch, so it stays until tested with
 * a real camera.
 */
const MIN_GLOVE_VISIBILITY = 0.4
/** How far back a punch looks for the start of the arm extension. */
const WINDOW_MS = 360
const HISTORY = 16
/** The arm must reach this much further out (shoulder widths) inside the window. */
const PUNCH_REACH = 0.38
/** Without the elbow opening, a punch needs this much more reach. */
const PUNCH_REACH_STRAIGHT = 0.65
/** A wide swing (hook) barely changes the reach: it counts when the glove travels this far with the elbow opening. */
const HOOK_TRAVEL = 1.0
/** Elbow opening (radians) that marks a real punch and not just a moving arm. */
const ELBOW_OPEN = 0.3
/** Weight of MediaPipe's rough depth: a punch at the camera barely moves the wrist in the image. */
const DEPTH_WEIGHT = 0.6
const PUNCH_COOLDOWN_MS = 230
/** Screen heights per shoulder width of hand movement, across and up. */
const GAIN_X = 0.55
const GAIN_Y = 0.36
/** A hand not seen for this long is hidden. */
const HAND_LOST_MS = 500
/** Smoothing of the drawn gloves toward the latest pose (ms). */
const GLOVE_SMOOTH_MS = 45
/** Block: both wrists above the shoulder line by this much (shoulder widths) and near the face. */
const BLOCK_V = -0.1
const BLOCK_U = 0.9
/** How fast the standing spot follows the player (ms), for leaning. */
const BASE_FOLLOW_MS = 1600
/** Lean (shoulder widths away from the standing spot) that counts as a dodge. */
export const DODGE_LEAN = 0.42

export interface Hand {
  /** 0 = left glove on screen, 1 = right glove. */
  readonly side: 0 | 1
  visible: boolean
  lastPoseAt: number
  /** Glove target on screen from the latest pose, and the drawn glove moving toward it. */
  tx: number
  ty: number
  x: number
  y: number
  /** Last punch: when, and where it aimed on screen. */
  punchAt: number
  aimX: number
  aimY: number
  cooldownUntil: number
  // Recent samples: time, reach, depth reach, elbow angle, screen position
  readonly t: Float64Array
  readonly reach: Float32Array
  readonly depth: Float32Array
  readonly elbow: Float32Array
  readonly sx: Float32Array
  readonly sy: Float32Array
  head: number
  count: number
}

function newHand(side: 0 | 1): Hand {
  return {
    side, visible: false, lastPoseAt: -Infinity,
    tx: 0, ty: 0, x: 0, y: 0,
    punchAt: -Infinity, aimX: 0, aimY: 0, cooldownUntil: 0,
    t: new Float64Array(HISTORY),
    reach: new Float32Array(HISTORY),
    depth: new Float32Array(HISTORY),
    elbow: new Float32Array(HISTORY),
    sx: new Float32Array(HISTORY),
    sy: new Float32Array(HISTORY),
    head: 0, count: 0
  }
}

export interface Punch {
  side: 0 | 1
  x: number
  y: number
}

export class PunchInput {
  readonly hands: [Hand, Hand] = [newHand(0), newHand(1)]
  /** Both hands up in front of the face. */
  blocking = false
  /** Sideways lean in shoulder widths, + = to the right of the screen. */
  lean = 0
  /** Lean drawn on screen, eased at display rate. */
  shownLean = 0
  /** While true, the standing spot stays put, so a dodge step is not absorbed. */
  holdBase = false
  /** Punches since the last take(); the first `take()` entries are new. */
  readonly punches: Punch[] = [{ side: 0, x: 0, y: 0 }, { side: 1, x: 0, y: 0 }]
  private punchCount = 0
  private base = NaN
  private center = 0
  private readonly pose = new Seen()
  private lastPoseAt = 0
  private lastStep = 0
  private width = 1
  private height = 1

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
  }

  reset(): void {
    for (const hand of this.hands) {
      hand.count = 0
      hand.punchAt = -Infinity
      hand.cooldownUntil = 0
    }
    this.punchCount = 0
    this.blocking = false
    this.base = NaN
    this.lean = 0
  }

  update(lm: readonly Landmark[], aspect: number, now: number): void {
    const ls = lm[LM.leftShoulder]
    const rs = lm[LM.rightShoulder]
    // Work in frame heights on both axes, so distances are true to the image
    const midX = (ls.x + rs.x) / 2 * aspect
    const midY = (ls.y + rs.y) / 2
    const sw = Math.max(0.06, Math.hypot((rs.x - ls.x) * aspect, rs.y - ls.y))

    // Lean: the middle of nose and shoulders against a slowly following standing spot
    const nose = lm[LM.nose]
    const center = (nose.x * aspect + midX) / 2
    const dt = Math.min(now - this.lastPoseAt, 200)
    this.lastPoseAt = now
    if (this.pose.mark(now)) {
      // After a stop: the same lean at the new place, and no punch from the old one
      this.base += center - this.center
      for (const hand of this.hands) hand.count = 0
    }
    this.center = center
    if (Number.isNaN(this.base)) this.base = center
    else if (!this.holdBase) this.base += (center - this.base) * (1 - Math.exp(-dt / BASE_FOLLOW_MS))
    this.lean = (center - this.base) / sw

    let up = 0
    for (const hand of this.hands) {
      const left = hand.side === 0
      const wrist = lm[left ? LM.leftWrist : LM.rightWrist]
      const elbow = lm[left ? LM.leftElbow : LM.rightElbow]
      const shoulder = left ? ls : rs
      if (wrist.visibility < MIN_GLOVE_VISIBILITY) {
        hand.visible = false
        hand.count = 0
        continue
      }
      const wx = wrist.x * aspect
      const u = (wx - midX) / sw
      const v = (wrist.y - midY) / sw
      if (v < BLOCK_V && Math.abs(wx - nose.x * aspect) / sw < BLOCK_U) up++

      // Glove on screen: a guard at the chest sits low beside the robot, hands at the face cover its face
      const tx = this.width / 2 + u * this.height * GAIN_X
      const ty = this.height * 0.46 + v * this.height * GAIN_Y
      if (!hand.visible || now - hand.lastPoseAt > HAND_LOST_MS) {
        hand.x = tx
        hand.y = ty
        hand.count = 0
      }
      hand.tx = tx
      hand.ty = ty
      hand.visible = true
      hand.lastPoseAt = now

      const reach = Math.hypot(wx - shoulder.x * aspect, wrist.y - shoulder.y) / sw
      const depth = ((shoulder.z - wrist.z) * aspect) / sw
      const angle = elbow.visibility < MIN_GLOVE_VISIBILITY ? 0 : elbowAngle(shoulder, elbow, wrist, aspect)
      this.record(hand, now, reach, depth, angle, tx, ty)
    }
    // Punches still count from the block pose: a jab from the chin stays near the face in the image
    this.blocking = up === 2
    for (const hand of this.hands) {
      if (hand.visible && now >= hand.cooldownUntil) this.detect(hand, now)
    }
  }

  private record(hand: Hand, now: number, reach: number, depth: number, angle: number, x: number, y: number): void {
    hand.head = (hand.head + 1) % HISTORY
    const i = hand.head
    hand.t[i] = now
    hand.reach[i] = reach
    hand.depth[i] = depth
    hand.elbow[i] = angle
    hand.sx[i] = x
    hand.sy[i] = y
    if (hand.count < HISTORY) hand.count++
  }

  /** A punch: the arm reached out fast inside the window, ideally with the elbow opening. */
  private detect(hand: Hand, now: number): void {
    if (hand.count < 2) return
    const i = hand.head
    const reach = hand.reach[i] + DEPTH_WEIGHT * Math.max(0, hand.depth[i])
    let minReach = Infinity
    let minElbow = Infinity
    let from = i
    let oldest = i
    for (let k = 1; k < hand.count; k++) {
      const j = (i - k + HISTORY) % HISTORY
      if (now - hand.t[j] > WINDOW_MS) break
      oldest = j
      const r = hand.reach[j] + DEPTH_WEIGHT * Math.max(0, hand.depth[j])
      if (r < minReach) {
        minReach = r
        from = j
      }
      if (hand.elbow[j] < minElbow) minElbow = hand.elbow[j]
    }
    if (from === i) return
    const gain = reach - minReach
    const open = hand.elbow[i] - minElbow
    // Screen distance back to shoulder widths (see the glove mapping in update)
    const travel = Math.hypot((hand.sx[i] - hand.sx[oldest]) / GAIN_X, (hand.sy[i] - hand.sy[oldest]) / GAIN_Y) / this.height
    const straight = gain >= PUNCH_REACH && (open >= ELBOW_OPEN || gain >= PUNCH_REACH_STRAIGHT)
    const hook = travel >= HOOK_TRAVEL && open >= ELBOW_OPEN && gain > 0.1
    if (!straight && !hook) return

    // Aim where the glove is now, pushed a little further along its path
    hand.punchAt = now
    hand.aimX = hand.sx[i] + (hand.sx[i] - hand.sx[from]) * 0.3
    hand.aimY = hand.sy[i] + (hand.sy[i] - hand.sy[from]) * 0.3
    hand.cooldownUntil = now + PUNCH_COOLDOWN_MS
    // The next punch needs a new extension from wherever the arm is now
    hand.count = 1
    if (this.punchCount < this.punches.length) {
      const p = this.punches[this.punchCount++]
      p.side = hand.side
      p.x = hand.aimX
      p.y = hand.aimY
    }
  }

  /** How many new punches wait at the start of `punches`; the next pose frame may overwrite them. */
  take(): number {
    const count = this.punchCount
    this.punchCount = 0
    return count
  }

  /** Moves the drawn gloves toward the latest pose at display rate. */
  step(now: number): void {
    const dt = Math.min(now - this.lastStep, 50)
    this.lastStep = now
    if (dt <= 0) return
    const k = 1 - Math.exp(-dt / GLOVE_SMOOTH_MS)
    for (const hand of this.hands) {
      if (hand.visible && now - hand.lastPoseAt > HAND_LOST_MS) hand.visible = false
      hand.x += (hand.tx - hand.x) * k
      hand.y += (hand.ty - hand.y) * k
    }
    const lean = Math.max(-1.5, Math.min(1.5, this.lean))
    this.shownLean += (lean - this.shownLean) * (1 - Math.exp(-dt / 90))
  }
}

/** Angle at the elbow in radians: 0 = folded, PI = straight arm. */
function elbowAngle(s: Landmark, e: Landmark, w: Landmark, aspect: number): number {
  const ax = (s.x - e.x) * aspect
  const ay = s.y - e.y
  const bx = (w.x - e.x) * aspect
  const by = w.y - e.y
  const d = Math.hypot(ax, ay) * Math.hypot(bx, by)
  if (d === 0) return 0
  return Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / d)))
}
