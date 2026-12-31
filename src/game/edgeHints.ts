import type { BodyNeed } from '../modes/types'
import type { Landmark } from '../pose/PoseDetector'
import { screenX, screenY, WHOLE_VIEW, type ViewPart } from '../vision/screenRect.ts'
import {
  EDGE_MARGIN, GUESS_MIN_VISIBILITY, HAND_OUT, HEAD_SURE, HEAD_TOP, HINT_GAP_MS, HINT_HOLD_MS, HINT_SHOW_MS, MOVE_APART,
  OPEN_SHOULDERS, OPEN_TOP, TOO_FAR
} from './edgeTuning.ts'

/*
 * Edge and distance hints during play: "Step left", "Step right", "Step back", "Come
 * closer", "Hands in the picture" and "Move apart". Auto fit zooms in on the kids and keeps that
 * view for the round, so the rules look at the whole camera picture, not at the zoomed view: a
 * kid who comes closer than at the start is still in the picture. When a kid leaves the zoomed
 * view, the view opens (needsWiderView, Framing.opening); the kid does not have to move. Of the
 * camera picture, the part that the screen can show counts (vision/screenRect), so a hand that
 * the screen cuts off is out. The thresholds are in game/edgeTuning. The module reads no browser API, so `node --test`
 * can test it.
 */

export type EdgeHint = 'stepLeft' | 'stepRight' | 'stepBack' | 'comeCloser' | 'handsIn' | 'moveApart'

/** A hint and the players (by number) it is for: one kid, or the two who stand too near each other. */
export interface Hint {
  readonly what: EdgeHint
  readonly players: readonly number[]
}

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
  /**
   * The view as a crop of the picture that the rules judge (Framing.crop); without it, the view
   * is that picture. With a zoom set by hand it is, since that view cannot open.
   */
  readonly crop?: ViewPart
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
function out(p: Landmark, part: ViewPart, margin: number, crop: ViewPart = WHOLE_VIEW): boolean {
  if (p.visibility < GUESS_MIN_VISIBILITY) return false
  const x = screenX(part, crop.x + p.x * crop.w)
  const y = screenY(part, crop.y + p.y * crop.h)
  return x < -margin || x > 1 + margin || y < -margin || y > 1 + margin
}

/**
 * The most important hint for this frame, or null. Order: "Step back" (the head is out of the
 * top of the camera picture), "Move apart", "Step left" or "Step right", "Come closer",
 * "Hands in the picture". Of the players with the same need, the lowest number gets the hint.
 */
export function edgeHint({ players, part, crop = WHOLE_VIEW, body, mirror }: HintScene): Hint | null {
  if (body === 'hands') return null
  let side: Hint | null = null
  let far: Hint | null = null
  let hands: Hint | null = null
  for (const [i, lm] of players.entries()) {
    if (!lm) continue
    const nose = lm[NOSE]
    if (nose.visibility >= HEAD_SURE && screenY(part, crop.y + nose.y * crop.h) < HEAD_TOP) return { what: 'stepBack', players: [i] }
    const x = screenX(part, crop.x + center(lm) * crop.w)
    // To the middle of the screen: toward the right edge when the kid stands at the left one
    if (x < EDGE_MARGIN) side ??= { what: mirror ? 'stepRight' : 'stepLeft', players: [i] }
    else if (x > 1 - EDGE_MARGIN) side ??= { what: mirror ? 'stepLeft' : 'stepRight', players: [i] }
    // The zoomed view counts here: a far kid whom the zoom makes big enough plays well
    if (torso(lm) / part.h < TOO_FAR[body]) far ??= { what: 'comeCloser', players: [i] }
    if (out(lm[L_WRIST], part, HAND_OUT, crop) || out(lm[R_WRIST], part, HAND_OUT, crop)) hands ??= { what: 'handsIn', players: [i] }
  }
  const near = tooNear(players)
  if (near) return { what: 'moveApart', players: near }
  return side ?? far ?? hands
}

/**
 * True when a player is about to leave the zoomed view: the head at the top of the screen, or the
 * body at its left or right edge. The view then opens toward the whole camera picture.
 */
export function needsWiderView(players: readonly (readonly Landmark[] | null)[], part: ViewPart): boolean {
  return players.some((lm) => {
    if (!lm) return false
    const nose = lm[NOSE]
    const shoulders = [lm[L_SHOULDER], lm[R_SHOULDER]]
    if (nose.visibility >= HEAD_SURE) {
      if (screenY(part, nose.y) < OPEN_TOP) return true
    } else if (shoulders.every((p) => p.visibility >= HEAD_SURE && screenY(part, p.y) < OPEN_SHOULDERS)) return true
    const x = screenX(part, center(lm))
    return x < EDGE_MARGIN || x > 1 - EDGE_MARGIN
  })
}

/** Two players who stand so near that the camera can take them for one, or null. */
function tooNear(players: readonly (readonly Landmark[] | null)[]): [number, number] | null {
  for (let i = 0; i < players.length; i++) {
    const a = players[i]
    if (!a) continue
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j]
      if (!b) continue
      const shoulders = Math.max(Math.abs(a[L_SHOULDER].x - a[R_SHOULDER].x), Math.abs(b[L_SHOULDER].x - b[R_SHOULDER].x))
      if (Math.abs(center(a) - center(b)) < MOVE_APART * shoulders) return [i, j]
    }
  }
  return null
}

/**
 * Calls `found` for each head, hand and foot of a player that is out of the screen, with its
 * place in screen parts (0-1 is on the screen; the place is past the edge). Feet count only for
 * the body needs 'body' and 'jump'; the shell passes 'arms' for a game that does not judge the
 * feet (ModeInfo.feet).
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

/** What to show now: the first hint of a round with its words, later ones as a small arrow only. */
export interface ShownHint extends Hint {
  readonly first: boolean
}

const same = (a: Hint | null, b: Hint | null): boolean => a?.what === b?.what && a?.players[0] === b?.players[0]

/**
 * When a hint shows: its condition held for HINT_HOLD_MS (for the same kid), at most one new hint
 * every HINT_GAP_MS, each for HINT_SHOW_MS at most, only while its condition holds, and never in a
 * quiet moment of the game (ModeInstance.quiet). Only the first hint of a round has words.
 */
export class HintTimer {
  private candidate: Hint | null = null
  private since = 0
  private shown: ShownHint | null = null
  private shownAt = -Infinity
  private first = true

  /** The hint of this frame (from `edgeHint`) in; the hint to show now out. */
  update(hint: Hint | null, now: number, quiet = false): ShownHint | null {
    if (!same(hint, this.candidate)) {
      this.candidate = hint
      this.since = now
    }
    if (this.shown && (quiet || !same(hint, this.shown) || now - this.shownAt >= HINT_SHOW_MS)) this.shown = null
    if (!this.shown && !quiet && hint && now - this.since >= HINT_HOLD_MS && now - this.shownAt >= HINT_GAP_MS) {
      this.shown = { ...hint, first: this.first }
      this.shownAt = now
      this.first = false
    }
    return this.shown
  }

  /** A countdown: no hint, and the next one may come at once after its hold time. */
  reset(): void {
    this.candidate = null
    this.shown = null
    this.shownAt = -Infinity
  }

  /** A new round: its first hint has words again. */
  newRound(): void {
    this.reset()
    this.first = true
  }
}
