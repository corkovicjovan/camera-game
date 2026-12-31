import type { BodyNeed } from '../modes/types'
import type { Landmark } from '../pose/PoseDetector'
import { screenX, screenY, WHOLE_VIEW, type ViewPart } from '../vision/screenRect.ts'
import {
  EDGE_MARGIN, GUESS_MIN_VISIBILITY, HAND_OUT, HEAD_SURE, HEAD_TOP, HINT_GAP_MS, HINT_HOLD_MS, HINT_SHOW_MS, MOVE_APART,
  SHOULDERS_TOP, TOO_FAR
} from './edgeTuning.ts'

/*
 * Edge and distance hints during play: "Step left", "Step right", "Step back", "Come
 * closer", "Hands in the picture" and "Move apart". Auto fit zooms in on the kids and keeps that
 * view for the round, and a screen of another shape cuts off a part of it. So the rules look at the
 * whole camera picture: a kid who is in it, or shows on the screen, does nothing wrong. Only a head
 * that left the screen of a zoomed view gets a hint sooner, since the view stays for the round. The
 * thresholds are in game/edgeTuning. The module reads no browser API, so `node --test` can test it.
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
   * The view as a crop of the camera picture (Framing.crop). Without it the view is the picture:
   * a zoom set by hand, since that view cannot open.
   */
  readonly crop?: ViewPart
  /** The view is zoomed in: a head that the screen does not show is out. */
  readonly zoomed?: boolean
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
export function torso(lm: readonly Landmark[]): number {
  return Math.abs(lm[L_HIP].y + lm[R_HIP].y - lm[L_SHOULDER].y - lm[R_SHOULDER].y) / 2
}

/** True when the point is out of `part` by more than `margin` (sizes of the part). */
function out(p: Landmark, part: ViewPart, margin: number): boolean {
  if (p.visibility < GUESS_MIN_VISIBILITY) return false
  const x = screenX(part, p.x)
  const y = screenY(part, p.y)
  return x < -margin || x > 1 + margin || y < -margin || y > 1 + margin
}

/**
 * The head is past the top of `part` (in view coordinates): the model is sure of the nose, or it
 * guesses the nose there and the shoulders are out as well, or surely just below the edge.
 */
function headOut(lm: readonly Landmark[], part: ViewPart): boolean {
  const sure = (i: number): boolean => lm[i].visibility >= HEAD_SURE
  const high = (i: number): boolean => screenY(part, lm[i].y) < (sure(i) ? SHOULDERS_TOP : HEAD_TOP)
  return screenY(part, lm[NOSE].y) < HEAD_TOP && (sure(NOSE) || (high(L_SHOULDER) && high(R_SHOULDER)))
}

/**
 * The most important hint for this frame, or null. Order: "Step back" (the head is out of the
 * top), "Move apart", "Step left" or "Step right" (the body is partly out at a side), "Come
 * closer", "Hands in the picture". Of the players with the same need, the lowest number gets it.
 */
export function edgeHint({ players, part, crop = WHOLE_VIEW, zoomed = false, body, mirror }: HintScene): Hint | null {
  if (body === 'hands') return null
  // The camera picture in view coordinates
  const picture: ViewPart = { x: -crop.x / crop.w, y: -crop.y / crop.h, w: 1 / crop.w, h: 1 / crop.h }
  let side: Hint | null = null
  let far: Hint | null = null
  let hands: Hint | null = null
  for (const [i, lm] of players.entries()) {
    if (!lm) continue
    if (headOut(lm, zoomed ? part : picture)) return { what: 'stepBack', players: [i] }
    const x = screenX(picture, center(lm))
    const upper = [NOSE, L_SHOULDER, R_SHOULDER].map((k) => screenX(picture, lm[k].x))
    // To the middle: toward the right edge when the kid stands at the left one
    if (x < EDGE_MARGIN && Math.min(...upper) < 0) side ??= { what: mirror ? 'stepRight' : 'stepLeft', players: [i] }
    else if (x > 1 - EDGE_MARGIN && Math.max(...upper) > 1) side ??= { what: mirror ? 'stepLeft' : 'stepRight', players: [i] }
    if (torso(lm) / part.h < TOO_FAR[body]) far ??= { what: 'comeCloser', players: [i] }
    if (out(lm[L_WRIST], picture, HAND_OUT) || out(lm[R_WRIST], picture, HAND_OUT)) hands ??= { what: 'handsIn', players: [i] }
  }
  const near = tooNear(players)
  if (near) return { what: 'moveApart', players: near }
  return side ?? far ?? hands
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

const same = (a: Hint | null, b: Hint | null): boolean =>
  a?.what === b?.what && a?.players.length === b?.players.length && (a?.players.every((i, k) => i === b?.players[k]) ?? true)

/**
 * When a hint shows: its condition held for HINT_HOLD_MS (for the same kids), at most one new hint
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

  /** A quiet moment starts between two pose frames: the hint goes away at once. */
  hide(): null {
    return (this.shown = null)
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
