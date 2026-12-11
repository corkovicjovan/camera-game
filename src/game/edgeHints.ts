import type { BodyNeed } from '../modes/types'
import type { Landmark } from '../pose/PoseDetector'
import { screenX, screenY, type ViewPart } from '../vision/screenRect.ts'
import {
  EDGE_MARGIN, GUESS_MIN_VISIBILITY, HAND_OUT, HEAD_TOP, HINT_GAP_MS, HINT_HOLD_MS, HINT_SHOW_MS, MOVE_APART, TOO_CLOSE, TOO_FAR
} from './edgeTuning.ts'

/*
 * Edge and distance hints during play: "Step left", "Step right", "Step back", "Come
 * closer", "Hands in the picture" and "Move apart". The rules look at the part of the view
 * that the screen shows (vision/screenRect), so a hand that the screen cuts off counts as out.
 * The thresholds are in game/edgeTuning. The module reads no browser API, so `node --test`
 * can test it.
 */

export type EdgeHint = 'stepLeft' | 'stepRight' | 'stepBack' | 'comeCloser' | 'handsIn' | 'moveApart'

/** A body part that an edge marker shows. */
export type MarkerPart = 'head' | 'hand' | 'foot'

// Landmark indices (LM in pose/PoseDetector), repeated here so that this file has no runtime
// import of the pose model
const NOSE = 0
const L_SHOULDER = 11
const R_SHOULDER = 12
const L_WRIST = 15
const R_WRIST = 16
const L_HIP = 23
const R_HIP = 24
const L_ANKLE = 27
const R_ANKLE = 28

/** What the rules need from one frame of play. */
export interface HintScene {
  /** The points (view coordinates) of each player, null for a player out of view. */
  readonly players: readonly (readonly Landmark[] | null)[]
  /** The part of the view that the screen shows. */
  readonly part: ViewPart
  /** How much body the game asks for (ModeInfo.body). */
  readonly body: BodyNeed
  /**
   * The mirror setting. On, the screen works like a mirror: a kid at the left screen edge
   * steps to the own right to come to the middle. Off, the sides swap.
   */
  readonly mirror: boolean
}

function center(lm: readonly Landmark[]): number {
  return (lm[L_SHOULDER].x + lm[R_SHOULDER].x + lm[L_HIP].x + lm[R_HIP].x) / 4
}

/** Shoulder middle to hip middle, in view heights. */
function torso(lm: readonly Landmark[]): number {
  return Math.abs(lm[L_HIP].y + lm[R_HIP].y - lm[L_SHOULDER].y - lm[R_SHOULDER].y) / 2
}

/** True when the point is out of the screen by more than `margin` (screen sizes). */
function out(p: Landmark, part: ViewPart, margin: number): boolean {
  if (p.visibility < GUESS_MIN_VISIBILITY) return false
  const x = screenX(part, p.x)
  const y = screenY(part, p.y)
  return x < -margin || x > 1 + margin || y < -margin || y > 1 + margin
}

/**
 * The most important hint for this frame, or null. Order: "Step back" (the head is out of the
 * top, or the body is too big), "Move apart", "Step left" or "Step right", "Come closer",
 * "Hands in the picture".
 */
export function edgeHint({ players, part, body, mirror }: HintScene): EdgeHint | null {
  if (body === 'hands') return null
  let side: EdgeHint | null = null
  let far = false
  let hands = false
  for (const lm of players) {
    if (!lm) continue
    const size = torso(lm) / part.h
    const nose = lm[NOSE]
    if (size > TOO_CLOSE[body] || (nose.visibility >= GUESS_MIN_VISIBILITY && screenY(part, nose.y) < HEAD_TOP)) return 'stepBack'
    const x = screenX(part, center(lm))
    // To the middle of the screen: toward the right edge when the kid stands at the left one
    if (x < EDGE_MARGIN) side ??= mirror ? 'stepRight' : 'stepLeft'
    else if (x > 1 - EDGE_MARGIN) side ??= mirror ? 'stepLeft' : 'stepRight'
    if (size < TOO_FAR[body]) far = true
    if (out(lm[L_WRIST], part, HAND_OUT) || out(lm[R_WRIST], part, HAND_OUT)) hands = true
  }
  if (tooNear(players)) return 'moveApart'
  return side ?? (far ? 'comeCloser' : hands ? 'handsIn' : null)
}

/** Two players stand so near that the camera can take them for one. */
function tooNear(players: readonly (readonly Landmark[] | null)[]): boolean {
  for (let i = 0; i < players.length; i++) {
    const a = players[i]
    if (!a) continue
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j]
      if (!b) continue
      const shoulders = Math.max(Math.abs(a[L_SHOULDER].x - a[R_SHOULDER].x), Math.abs(b[L_SHOULDER].x - b[R_SHOULDER].x))
      if (Math.abs(center(a) - center(b)) < MOVE_APART * shoulders) return true
    }
  }
  return false
}

/**
 * Calls `found` for each head, hand and foot of a player that is out of the screen, with its
 * place in screen parts (0-1 is on the screen; the place is past the edge). Feet count only in
 * games that use the whole body.
 */
export function forEachOutside(
  lm: readonly Landmark[],
  part: ViewPart,
  body: BodyNeed,
  found: (what: MarkerPart, x: number, y: number) => void
): void {
  const check = (index: number, what: MarkerPart): void => {
    const p = lm[index]
    if (out(p, part, 0)) found(what, screenX(part, p.x), screenY(part, p.y))
  }
  check(NOSE, 'head')
  check(L_WRIST, 'hand')
  check(R_WRIST, 'hand')
  if (body === 'body' || body === 'jump') {
    check(L_ANKLE, 'foot')
    check(R_ANKLE, 'foot')
  }
}

/**
 * When a hint shows: its condition held for HINT_HOLD_MS, at most one new hint every
 * HINT_GAP_MS, each for HINT_SHOW_MS at most, and only while its condition holds.
 */
export class HintTimer {
  private candidate: EdgeHint | null = null
  private since = 0
  private shown: EdgeHint | null = null
  private shownAt = -Infinity

  /** The hint of this frame (from `edgeHint`) in; the hint to show now out. */
  update(hint: EdgeHint | null, now: number): EdgeHint | null {
    if (hint !== this.candidate) {
      this.candidate = hint
      this.since = now
    }
    if (this.shown !== null && (hint !== this.shown || now - this.shownAt >= HINT_SHOW_MS)) this.shown = null
    if (this.shown === null && hint !== null && now - this.since >= HINT_HOLD_MS && now - this.shownAt >= HINT_GAP_MS) {
      this.shown = hint
      this.shownAt = now
    }
    return this.shown
  }

  /** A new round: no hint, and the first one may come at once after its hold time. */
  reset(): void {
    this.candidate = null
    this.shown = null
    this.shownAt = -Infinity
  }
}
