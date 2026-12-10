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
/** From this draw on, the arrow flies at full speed and the game says "Let go!". */
export const FULL_DRAW = 0.8
/** A release: the pull hand moves faster than this, in shoulder widths per second, and mostly
 *  (this fraction of its speed) down (it drops), or away from the bow hand (it flies back off
 *  the string) from BACK_DRAW or more, where pulling further adds nothing. Other directions,
 *  and pulling further from a weaker draw, never shoot. */
const FLICK_SPEED = 3.6
const FLICK_DIRECTION = 0.6
const BACK_DRAW = 0.9
/** A release counts only after the draw was held this long without changing more than
 *  HOLD_WOBBLE: a fast pull is drawing, not letting go. */
const ANCHOR_MS = 200
const HOLD_WOBBLE = 0.12
/** The draw used for a shot is the best draw in this window before the release. */
const PEAK_MS = 280
/** The aim used for a shot is the mean aim from AIM_FROM_MS to PEAK_MS before the release,
 *  before letting go jerks the arms. */
const AIM_FROM_MS = 150
/** After a shot, a new arrow can be nocked after this long. */
const NOCK_LOCK_MS = 600
const MIN_VISIBILITY = 0.3
/** Pose frames kept for the draw and aim history: more than PEAK_MS at 60 frames per second. */
const HISTORY = 24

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
 * comes next to it to nock an arrow, then pulls back: the hand distance is the draw. Once the
 * draw is held still, a quick flick of the pull hand back or down shoots. The bow hand aims;
 * the shot uses the aim from just before the flick.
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
  /** The draw is strong and held still: letting go now shoots well. */
  letGo = false
  /** Set when a shot is released, with its draw; the game clears it. */
  shot = 0
  /** Aim for the shot, taken before the release, and its time (ms). */
  shotAimX = 0
  shotAimY = 0
  shotAimAt = 0
  /** Why the last draw did not shoot, for the player, and when (ms). */
  notice = ''
  noticeAt = -Infinity
  /** Wrists and shoulder width in the camera frame (mirrored 0-1), for the self view. */
  bowX = 0
  bowY = 0
  pullX = 0
  pullY = 0
  seen = false

  private bowLostAt = 0
  private drawStart = 0
  private nockLockUntil = 0
  private lastAt = 0
  private lastPullX = 0
  private lastPullY = 0
  private readonly drawT = new Float64Array(HISTORY)
  private readonly drawV = new Float32Array(HISTORY)
  private readonly aimXV = new Float32Array(HISTORY)
  private readonly aimYV = new Float32Array(HISTORY)
  private head = 0
  private readonly fx = new OneEuro(0.8, 1.2)
  private readonly fy = new OneEuro(0.8, 1.2)

  reset(): void {
    this.phase = 'idle'
    this.draw = 0
    this.letGo = false
    this.shot = 0
    this.notice = ''
    this.noticeAt = -Infinity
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
        if (this.phase === 'drawing' && this.draw >= MIN_DRAW) this.say('Keep your bow arm up!', now)
        this.phase = 'idle'
        this.draw = 0
        this.letGo = false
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
        this.drawStart = now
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
    // Held still before this frame: the release frame itself moves
    const anchored = this.steady(now)
    this.head = (this.head + 1) % HISTORY
    this.drawT[this.head] = now
    this.drawV[this.head] = draw
    this.aimXV[this.head] = this.aimX
    this.aimYV[this.head] = this.aimY

    // Pull hand speed, how much of it goes away from the bow hand, and how much goes down
    const vx = ((pw.x - this.lastPullX) * aspect) / sw
    const vy = (pw.y - this.lastPullY) / sw
    this.lastPullX = pw.x
    this.lastPullY = pw.y
    const speed = dt > 0 ? Math.hypot(vx, vy) / dt : 0
    const ux = ((pw.x - bw.x) * aspect) / sw / Math.max(d, 0.01)
    const uy = (pw.y - bw.y) / sw / Math.max(d, 0.01)
    const away = dt > 0 ? (vx * ux + vy * uy) / dt : 0
    const down = dt > 0 ? vy / dt : 0

    const drop = down > speed * FLICK_DIRECTION
    const back = away > speed * FLICK_DIRECTION
    if (speed > FLICK_SPEED && (drop || (back && prev >= BACK_DRAW))) {
      if (anchored) {
        this.fire(now)
        return
      }
      // A drop before the draw was held: say so. A fast pull back is just drawing.
      if (!back && prev >= MIN_DRAW) this.say('Hold still, then let go!', now)
    }
    this.letGo = draw >= FULL_DRAW && this.steady(now)
  }

  /** The draw has been at least MIN_DRAW and within HOLD_WOBBLE for the last ANCHOR_MS. */
  private steady(now: number): boolean {
    if (now - this.drawStart < ANCHOR_MS) return false
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < HISTORY; i++) {
      if (now - this.drawT[i] > ANCHOR_MS) continue
      lo = Math.min(lo, this.drawV[i])
      hi = Math.max(hi, this.drawV[i])
    }
    return hi >= lo && lo >= MIN_DRAW && hi - lo <= HOLD_WOBBLE
  }

  /** Shows a short message to the player. */
  say(text: string, now: number): void {
    this.notice = text
    this.noticeAt = now
  }

  private fire(now: number): void {
    // The release frame itself does not count: a flick away from the bow is not a draw, and
    // letting go jerks the arms. Aim: the mean of the samples AIM_FROM_MS to PEAK_MS old, or the
    // oldest sample in PEAK_MS when pose frames are slow.
    let peak = 0
    let sumX = 0
    let sumY = 0
    let sumT = 0
    let count = 0
    let oldest = this.head
    for (let i = 0; i < HISTORY; i++) {
      const age = now - this.drawT[i]
      if (i === this.head || age > PEAK_MS) continue
      if (this.drawV[i] > peak) peak = this.drawV[i]
      if (this.drawT[i] < this.drawT[oldest]) oldest = i
      if (age < AIM_FROM_MS) continue
      sumX += this.aimXV[i]
      sumY += this.aimYV[i]
      sumT += this.drawT[i]
      count++
    }
    if (count > 0) {
      this.shotAimX = sumX / count
      this.shotAimY = sumY / count
      this.shotAimAt = sumT / count
    } else {
      this.shotAimX = this.aimXV[oldest]
      this.shotAimY = this.aimYV[oldest]
      this.shotAimAt = this.drawT[oldest]
    }
    this.phase = 'ready'
    this.letGo = false
    this.draw = 0
    this.nockLockUntil = now + NOCK_LOCK_MS
    // steady() before the release saw MIN_DRAW or more inside PEAK_MS
    this.shot = peak
  }
}
