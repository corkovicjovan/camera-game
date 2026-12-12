import type { BodyNeed, SeatFit } from '../modes/types'
import type { EdgeHint } from './edgeHints'
import type { Tour, TourStep } from './tour'

/*
 * Seated play: "I play sitting down" in Settings (game/settings `seated`), for kids in a
 * wheelchair and kids who must sit. The camera then sees the upper body only, or legs that
 * stay still.
 *
 * - Every game says how it plays from a chair in its meta.ts (`ModeInfo.seated`): 'chair'
 *   games need the upper body only; 'adapted' games are made for standing, and with the
 *   switch on they swap each move of the legs for a move of the upper body
 *   (`ModeContext.seated`). The table "Seated play" in README.md lists what changes per game.
 * - The menu shows a "needs standing" badge on the 'adapted' games while the switch is on.
 * - The hints say "sit" and "move" instead of "stand" and "step": the find hint, the
 *   "come back" and edge hints, and the game tutorials (a step's `seated` variant).
 * - The edge hints judge the distance as for an arms game: a seated kid does not need to
 *   show the feet.
 *
 * The module reads no browser API, so `node --test` can test it (scripts/seated.test.mjs).
 */

/** The menu shows the "needs standing" badge on this game. */
export function needsStanding(game: { readonly seated: SeatFit }, seatedOn: boolean): boolean {
  return seatedOn && game.seated === 'adapted'
}

/** The body need that the edge hints judge the distance by. */
export function hintBody(body: BodyNeed, seatedOn: boolean): BodyNeed {
  return seatedOn && body !== 'hands' ? 'arms' : body
}

/**
 * The edge hints that tell a seated kid to "move" instead of to "step": spoken line and the
 * key of the screen text (src/i18n). The other hints fit a seated kid as they are.
 */
export const SEATED_HINTS: Readonly<Partial<Record<EdgeHint, { readonly say: string; readonly text: string }>>> = {
  stepLeft: { say: 'Move left', text: 'hint.moveLeft' },
  stepRight: { say: 'Move right', text: 'hint.moveRight' },
  stepBack: { say: 'Move back', text: 'hint.moveBack' }
}

/** A step as the tour shows it: its `seated` variant when the switch is on. */
export function seatedStep<K extends string>(step: TourStep<K>, seatedOn: boolean): TourStep<K> {
  if (!seatedOn || !step.seated) return step
  return { ...step, ...step.seated, seated: undefined }
}

/** The tour with the seated variant of each step that has one. */
export function seatedTour<K extends string>(tour: Tour<K>, seatedOn: boolean): Tour<K> {
  if (!seatedOn) return tour
  return { ...tour, steps: tour.steps.map((step) => seatedStep(step, true)) }
}

/**
 * Words that a seated kid cannot do, for the tests: a hint or a tutorial step said in seated
 * mode has none of them. "Jump" counts only as an order at the start of a sentence, so the
 * names "long jump" and "hands up to jump" stay.
 */
export const STANDING_WORDS = /\b(step|steps|stand|squat|knee|knees|leg|legs|foot|feet)\b|(^|[.!?]\s+)jump\b/i
