import { LM, type TrackedPerson } from '../pose/PoseDetector'
import { bodyCenter } from '../pose/players'
import type { Rect } from '../renderer/body'
import { playClock } from './playClock'
import { FRAME_MS } from './types'

/*
 * The hand tracker of the side-by-side games (Balloon Battle, Beach Volley): each player hits
 * with the left hand, the right hand and the head. The points come from the pose frames and
 * are eased toward them every display frame, so they move smoothly between camera frames.
 */

/**
 * Hands and head count as seen from this visibility. Lower than MIN_VISIBILITY (pose/
 * PoseDetector) because fast hands blur; kept at the value both games were tuned with.
 */
export const HIT_VISIBILITY = 0.35
/** Time constant for the drawn points between pose updates. */
const SMOOTHING_MS = 45
/** A body this far past the middle line (fraction of the screen width) is on the other side. */
const CROSS_MARGIN = 0.04
/** Being on the other side this long counts as crossed; shorter crosses are ignored. */
const CROSS_MS = 450
/**
 * Both kids on the other side this long: they swapped for good. The colors then follow the
 * sides again (left = Blue), so each side has a player and the round goes on.
 */
const SWAP_GIVE_UP_MS = 2500

export interface HitPoint {
  visible: boolean
  x: number
  y: number
  /** Smoothed speed in px per 60 Hz frame. */
  vx: number
  vy: number
  /** Position at the last hit check: points sweep a line, so fast swings still hit. */
  lastX: number
  lastY: number
  targetX: number
  targetY: number
  targetVisible: boolean
  radius: number
  /** PlayClock.stops at the last camera position: after a stop of the round the point waits for a new one. */
  stops: number
}

/** Left hand, right hand, head. */
export type HitPoints = [HitPoint, HitPoint, HitPoint]

/** Where the head point sits: `lift` above the nose (camera heights), and its radius in hand radii. */
export interface HeadSpot {
  lift: number
  size: number
}

export function newHitPoint(): HitPoint {
  return { visible: false, x: 0, y: 0, vx: 0, vy: 0, lastX: 0, lastY: 0, targetX: 0, targetY: 0, targetVisible: false, radius: 1, stops: 0 }
}

export function newHitPoints(): HitPoints {
  return [newHitPoint(), newHitPoint(), newHitPoint()]
}

/**
 * New camera positions for one player's points, in screen px (`rect` is the camera frame on
 * screen, see coverRect). Sets the first three points (see HitPoints) of `points`. True when
 * the camera saw any of them.
 */
export function aimHitPoints(points: readonly HitPoint[], person: TrackedPerson, rect: Rect, radius: number, head: HeadSpot): boolean {
  const lm = person.landmarks
  let seen = false
  for (let k = 0; k < 3; k++) {
    const pt = points[k]
    let x: number, y: number, visible: boolean
    if (k === 2) {
      const nose = lm[LM.nose]
      x = nose.x
      y = nose.y - head.lift
      visible = nose.visibility > HIT_VISIBILITY
    } else {
      const wrist = lm[k === 0 ? LM.leftWrist : LM.rightWrist]
      const index = lm[k === 0 ? LM.leftIndex : LM.rightIndex]
      visible = wrist.visibility > HIT_VISIBILITY
      // The middle of the hand sits between the wrist and the finger tips
      const useIndex = index.visibility > HIT_VISIBILITY
      x = useIndex ? (wrist.x + index.x) / 2 : wrist.x
      y = useIndex ? (wrist.y + index.y) / 2 : wrist.y
    }
    pt.radius = k === 2 ? radius * head.size : radius
    pt.targetX = rect.x + x * rect.width
    pt.targetY = rect.y + y * rect.height
    pt.targetVisible = visible
    pt.stops = playClock.stops
    if (visible) seen = true
  }
  return seen
}

/** Eases one player's points toward the camera positions over `dt` ms; `present` false hides them. */
export function easeHitPoints(points: readonly HitPoint[], dt: number, present: boolean): void {
  // The round stood still: no sweep from the old place to the new one
  for (const pt of points) if (pt.stops !== playClock.stops) pt.visible = pt.targetVisible = false
  if (dt <= 0) return
  const k = 1 - Math.exp(-dt / SMOOTHING_MS)
  const frames = dt / FRAME_MS
  for (const pt of points) {
    if (!pt.targetVisible || !present) {
      pt.visible = false
      continue
    }
    if (!pt.visible) {
      // Back in view: appear in place instead of sweeping across the screen
      pt.x = pt.lastX = pt.targetX
      pt.y = pt.lastY = pt.targetY
      pt.vx = pt.vy = 0
      pt.visible = true
      continue
    }
    const dx = (pt.targetX - pt.x) * k
    const dy = (pt.targetY - pt.y) * k
    pt.x += dx
    pt.y += dy
    pt.vx += (dx / frames - pt.vx) * 0.5
    pt.vy += (dy / frames - pt.vy) * 0.5
  }
}

/**
 * Which player plays which half of the screen, for games where Blue plays the left half and
 * Pink the right. Players keep their color when they cross for a moment (pose/players follows
 * them); when both stay on the other side for SWAP_GIVE_UP_MS, the colors follow the sides.
 */
export class Sides {
  /** Since when each side's player stands on the other half, NaN when they do not. */
  readonly crossedSince: [number, number] = [NaN, NaN]
  /** True: player 1 plays the left half. */
  private swapped = false
  /** Decide from where the kids stand at the next frame with both in view. */
  private fresh = true

  /** The player number of each side. */
  get order(): readonly number[] {
    return this.swapped ? [1, 0] : [0, 1]
  }

  /** A new round: left = Blue again. */
  reset(): void {
    this.fresh = true
    this.crossedSince[0] = this.crossedSince[1] = NaN
  }

  /**
   * Players by side (0 left half, 1 right half) from players by number. `rect` is the camera
   * frame on screen (coverRect), `width` the screen width.
   */
  assign(players: readonly (TrackedPerson | null)[], rect: Rect, width: number, now: number,
    out: [TrackedPerson | null, TrackedPerson | null]): void {
    const [a, b] = players
    if (this.fresh && a && b) {
      this.fresh = false
      this.swapped = bodyCenter(a) > bodyCenter(b)
    }
    if (now - this.crossedSince[0] >= SWAP_GIVE_UP_MS && now - this.crossedSince[1] >= SWAP_GIVE_UP_MS) {
      this.swapped = !this.swapped
      this.crossedSince[0] = this.crossedSince[1] = NaN
    }
    out[0] = (this.swapped ? b : a) ?? null
    out[1] = (this.swapped ? a : b) ?? null
    const half = width / 2
    const margin = width * CROSS_MARGIN
    for (let side = 0; side < 2; side++) {
      const person = out[side]
      if (!person) {
        // Nobody swaps with a kid who is away
        this.crossedSince[side] = NaN
        continue
      }
      const x = rect.x + bodyCenter(person) * rect.width
      const crossed = side === 0 ? x > half + margin : x < half - margin
      if (!crossed) this.crossedSince[side] = NaN
      else if (Number.isNaN(this.crossedSince[side])) this.crossedSince[side] = now
    }
  }

  /** The player of this side has stood on the other half for a while. */
  isCrossed(side: 0 | 1, now: number): boolean {
    return now - this.crossedSince[side] >= CROSS_MS
  }
}
