import { LM, type Landmark } from '../../pose/PoseDetector'

/** Bow arm counts as held out when the wrist is this many shoulder widths from its shoulder. */
const BOW_OUT = 1.0
/** The bow wrist must be at least this far out to the side of its shoulder, and not lower than
 *  BOW_LOW below it (a hanging arm is long too), in shoulder widths. */
const BOW_SIDE = 0.6
const BOW_LOW = 0.9
/** The bow arm must stay down this long before the bow goes away (tracking flickers). */
const BOW_LOST_MS = 450
/** The pull hand nocks the arrow when it comes this close to the bow hand, in shoulder widths. */
const NOCK_DIST = 0.9
/** Hand distance (shoulder widths) where the draw starts, and where it is full. */
const DRAW_START = 0.75
const DRAW_FULL = 1.75
/** A shot needs at least this much draw. */
export const MIN_DRAW = 0.25
/** A release flick: the pull hand moves faster than this, in shoulder widths per second.
 *  Pulling further away from full draw needs a faster snap, so a quick draw does not shoot. */
const FLICK_SPEED = 3.6
const SNAP_SPEED = 7
/** Holding the draw still this long fires by itself. */
export const HOLD_FIRE_MS = 1000
/** The hold timer restarts when the draw changes more than this, or is weaker than HOLD_MIN. */
const HOLD_WOBBLE = 0.12
const HOLD_MIN = 0.4
/** The draw used for a shot is the best draw in this window before the release. */
const PEAK_MS = 280
/** After a shot, a new arrow can be nocked after this long. */
const NOCK_LOCK_MS = 600
const MIN_VISIBILITY = 0.3
const HISTORY = 12

/** Aim: shoulder widths of hand movement for a full half-screen of reticle movement. */
const AIM_X_RANGE = 0.8
const AIM_Y_RANGE = 0.8
/** Where the bow hand rests, shoulder widths out from the body center: aim center. */
const AIM_X_REST = 1.9
/** How much moving the whole body sideways adds to the aim. */
const BODY_AIM = 0.25

export type BowPhase = 'idle' | 'ready' | 'drawing'

/** One Euro filter: smooth when the hand is still, quick when it moves. Rates in Hz. */
class OneEuro {
  private x = 0
  private dx = 0
  private primed = false

  constructor(private readonly minCutoff: number, private readonly beta: number) {}

  reset(): void {
    this.primed = false
  }

  filter(value: number, dt: number): number {
    if (!this.primed || dt <= 0) {
      this.primed = true
      this.x = value
      this.dx = 0
      return value
    }
    const ad = alpha(1, dt)
    this.dx += ((value - this.x) / dt - this.dx) * ad
    const a = alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt)
    this.x += (value - this.x) * a
    return this.x
  }
}

function alpha(cutoff: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoff)
  return 1 / (1 + tau / dt)
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * Turns the pose into a bow. One arm held out is the bow arm (either side). The other hand
 * comes next to it to nock an arrow, then pulls back: the hand distance is the draw. A quick
 * flick of the pull hand (back past full draw, down, or forward) shoots, and so does holding
 * a strong draw still for a second. The bow hand aims.
 */
export class BowInput {
  phase: BowPhase = 'idle'
  /** -1: the bow hand is on the left of the screen, 1: on the right. */
  side: -1 | 1 = -1
  /** Draw strength now, 0-1. */
  draw = 0
  /** Aim, about -1..1 on each axis (y up), filtered. */
  aimX = 0
  aimY = 0
  /** 0-1 progress of the hold-to-fire timer. */
  hold = 0
  /** Set when a shot is released, with its draw; the game clears it. */
  shot = 0
  /** Wrists and shoulder width in the camera frame (mirrored 0-1), for the self view. */
  bowX = 0
  bowY = 0
  pullX = 0
  pullY = 0
  seen = false

  private bowLostAt = 0
  private holdStart = 0
  private holdDraw = 0
  private nockLockUntil = 0
  private lastAt = 0
  private lastPullX = 0
  private lastPullY = 0
  private readonly drawT = new Float64Array(HISTORY)
  private readonly drawV = new Float32Array(HISTORY)
  private head = 0
  private readonly fx = new OneEuro(0.8, 1.2)
  private readonly fy = new OneEuro(0.8, 1.2)

  reset(): void {
    this.phase = 'idle'
    this.draw = 0
    this.hold = 0
    this.shot = 0
    this.nockLockUntil = 0
    this.fx.reset()
    this.fy.reset()
  }

  update(lm: readonly Landmark[], aspect: number, now: number): void {
    const dt = Math.min((now - this.lastAt) / 1000, 0.2)
    this.lastAt = now
    const ls = lm[LM.leftShoulder]
    const rs = lm[LM.rightShoulder]
    const lw = lm[LM.leftWrist]
    const rw = lm[LM.rightWrist]
    // Work in frame heights on both axes, so distances are round
    const sw = Math.max(0.03, Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y))
    const extL = lw.visibility < MIN_VISIBILITY ? 0 : Math.hypot((lw.x - ls.x) * aspect, lw.y - ls.y) / sw
    const extR = rw.visibility < MIN_VISIBILITY ? 0 : Math.hypot((rw.x - rs.x) * aspect, rw.y - rs.y) / sw
    // Arm held out: long, out to its own side, and not hanging down
    const outL = extL >= BOW_OUT && (lw.y - ls.y) / sw < BOW_LOW ? ((ls.x - lw.x) * aspect) / sw : 0
    const outR = extR >= BOW_OUT && (rw.y - rs.y) / sw < BOW_LOW ? ((rw.x - rs.x) * aspect) / sw : 0
    this.seen = true

    if (this.phase === 'idle') {
      if (Math.max(outL, outR) < BOW_SIDE) return
      this.side = outL >= outR ? -1 : 1
      this.phase = 'ready'
      this.bowLostAt = 0
      this.fx.reset()
      this.fy.reset()
    }

    const left = this.side === -1
    const bw = left ? lw : rw
    const bs = left ? ls : rs
    const pw = left ? rw : lw
    const bowExt = (bw.y - bs.y) / sw < BOW_LOW * 1.3 ? (left ? extL : extR) : 0
    this.bowX = bw.x
    this.bowY = bw.y
    this.pullX = pw.x
    this.pullY = pw.y

    // The bow goes away only after the arm has been down for a while
    if (bowExt < BOW_OUT * 0.8) {
      if (this.bowLostAt === 0) this.bowLostAt = now
      if (now - this.bowLostAt > BOW_LOST_MS) {
        this.phase = 'idle'
        this.draw = 0
        this.hold = 0
        return
      }
    } else {
      this.bowLostAt = 0
    }

    // Aim from the bow hand relative to the body, plus a little of the body position
    const midX = (ls.x + rs.x) / 2
    const handX = ((bw.x - midX) * aspect) / sw - this.side * AIM_X_REST
    const bodyX = ((midX - 0.5) * aspect) / sw
    this.aimX = clamp(this.fx.filter(handX / AIM_X_RANGE + bodyX * BODY_AIM, dt), -1.2, 1.2)
    this.aimY = clamp(this.fy.filter((bs.y - bw.y) / sw / AIM_Y_RANGE, dt), -1, 1.2)

    const pullSeen = pw.visibility >= MIN_VISIBILITY
    const d = Math.hypot((pw.x - bw.x) * aspect, pw.y - bw.y) / sw

    if (this.phase === 'ready') {
      if (pullSeen && d < NOCK_DIST && now >= this.nockLockUntil) {
        this.phase = 'drawing'
        this.draw = 0
        this.holdStart = now
        this.holdDraw = 0
        this.head = 0
        this.drawT.fill(-Infinity)
        this.lastPullX = pw.x
        this.lastPullY = pw.y
      }
      return
    }

    // Drawing
    if (!pullSeen) return
    const prev = this.draw
    const draw = clamp((d - DRAW_START) / (DRAW_FULL - DRAW_START), 0, 1)
    this.draw = draw
    this.head = (this.head + 1) % HISTORY
    this.drawT[this.head] = now
    this.drawV[this.head] = draw

    // Pull hand speed, and how much of it goes away from the bow hand (drawing further)
    const vx = ((pw.x - this.lastPullX) * aspect) / sw
    const vy = (pw.y - this.lastPullY) / sw
    this.lastPullX = pw.x
    this.lastPullY = pw.y
    const speed = dt > 0 ? Math.hypot(vx, vy) / dt : 0
    const ux = ((pw.x - bw.x) * aspect) / sw / Math.max(d, 0.01)
    const uy = (pw.y - bw.y) / sw / Math.max(d, 0.01)
    const away = dt > 0 ? (vx * ux + vy * uy) / dt : 0

    // A fast move that is not just pulling further, or a fast pull past full draw, lets go
    if ((speed > FLICK_SPEED && away < speed * 0.6) || (speed > SNAP_SPEED && prev >= 0.9)) {
      this.fire(now)
      return
    }

    if (Math.abs(draw - this.holdDraw) > HOLD_WOBBLE || draw < HOLD_MIN) {
      this.holdStart = now
      this.holdDraw = draw
    }
    this.hold = draw < HOLD_MIN ? 0 : clamp((now - this.holdStart) / HOLD_FIRE_MS, 0, 1)
    if (this.hold >= 1) this.fire(now)
  }

  private fire(now: number): void {
    // The release frame itself does not count: a flick away from the bow is not a draw
    let peak = 0
    for (let i = 0; i < HISTORY; i++) {
      if (i !== this.head && now - this.drawT[i] <= PEAK_MS && this.drawV[i] > peak) peak = this.drawV[i]
    }
    this.phase = 'ready'
    this.hold = 0
    this.draw = 0
    this.nockLockUntil = now + NOCK_LOCK_MS
    if (peak >= MIN_DRAW) this.shot = peak
  }
}
