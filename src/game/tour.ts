/**
 * A tour: a few short steps that show how to use the app or a game. Each step has one
 * sentence on the screen, one recorded voice line, and a spotlight on the part of the screen
 * that it explains. Next, Back and Skip move through it, by touch or with the hand cursor.
 *
 * - appTour.ts: the tour of the app, from the Help button and once on the first visit.
 * - src/modes/<id>/tutorial.ts: the tutorial of each game (an `auto` tour), from the "?" button
 *   while the game looks for the players, and once at the first start of the game.
 * - TourView.ts: shows a tour as a screen of nav.ts, so Escape and the browser Back close it.
 * - This module: the step list type and the parts that need no browser, so `node --test` can
 *   test them (scripts/tour.test.mjs). It has no imports for the same reason.
 *
 * See "Tours" in README.md for how a game gets a tour of its own.
 */

/** What the card shows above its sentence, for a step whose part is not on the screen. */
export type TourDemo =
  /**
   * The coach figure moves from standing into each pose in turn: pose ids of
   * src/modes/dance/poses.ts, for example `hands-up`, or of COACH_MOVES below.
   */
  | { readonly poses: readonly string[] }
  /** A picture under public/art (art.ts), and an emoji for when it cannot load. */
  | { readonly art: string; readonly icon: string }
  /** Emojis that show in turn, a small flip book: `['🖐️', '✊']` opens and closes a hand. */
  | { readonly icons: readonly string[] }

/**
 * Moves of the coach figure that the dance games do not use, so they are not in
 * src/modes/dance/poses.ts (Copy the Coach picks from all poses there). The numbers are in
 * degrees, as in the `pose` function of poses.ts: arms are upper arm and forearm (left), upper
 * arm and forearm (right), away from hanging down, positive is outward. Legs are thigh and shin
 * in the same way. `lean` tilts the body, positive to the right of the screen.
 */
export const COACH_MOVES: Readonly<Record<string, {
  readonly color: string
  readonly arms: readonly [number, number, number, number]
  readonly legs?: readonly [number, number, number, number]
  readonly lean?: number
}>> = {
  // A step to the side: one leg out, the body leans a little after it
  'step-l': { color: '#3DCB8C', arms: [50, 50, 20, 20], legs: [42, 12, 8, 0], lean: -15 },
  'step-r': { color: '#3DCB8C', arms: [20, 20, 50, 50], legs: [8, 0, 42, 12], lean: 15 },
  // Punches up and out to a glowing spot, and both gloves up in front of the face
  'punch-l': { color: '#FF5A5F', arms: [110, 110, 25, -150] },
  'punch-r': { color: '#FF5A5F', arms: [25, -150, 110, 110] },
  block: { color: '#7C8CA8', arms: [20, -165, 20, -165] },
  // The bow arm out to the side, the other hand pulled back to the cheek
  'draw-bow': { color: '#F2A93B', arms: [90, 90, 75, -100] },
  // A bowling swing: the arm back, then low across in front of the body
  'swing-back': { color: '#FF9F4A', arms: [10, 10, 50, 50] },
  'swing-low': { color: '#FF9F4A', arms: [10, 10, -30, -30] },
  // Seated play (game/seated): a lean of the upper body, the legs stay still
  'lean-l': { color: '#3DCB8C', arms: [25, 10, 25, 10], lean: -18 },
  'lean-r': { color: '#3DCB8C', arms: [25, 10, 25, 10], lean: 18 },
  // Running with the arms only: one fist up in front, the other down, then the other way
  'pump-l': { color: '#FF5D8F', arms: [150, -110, 20, 40] },
  'pump-r': { color: '#FF5D8F', arms: [20, 40, 150, -110] }
}

/**
 * An `auto` tour goes on by itself: each step waits for the end of its voice line and a short
 * pause, at least AUTO_MIN_MS in all. After the last step the tour closes. The game tutorials
 * are auto tours, because the youngest players cannot read and need no button to go on.
 */
export const AUTO_PAUSE_MS = 900
export const AUTO_MIN_MS = 3500

/** How long a step of an auto tour shows, for a voice line of `voiceMs` (0: no voice). */
export function autoStepMs(voiceMs: number): number {
  return Math.max(AUTO_MIN_MS, voiceMs + AUTO_PAUSE_MS)
}

export interface TourStep<K extends string = string> {
  /** The key of the sentence on the screen, in the text table of the tour (src/i18n). */
  readonly text: K
  /** What the voice says, in English: a row in scripts/voice/lines.tsv. */
  readonly say: string
  /**
   * A CSS selector of the part of the screen that the step explains. One spotlight goes
   * around all shown matches. When none shows, the card stands in the middle.
   */
  readonly target?: string
  readonly demo?: TourDemo
  /**
   * What the step shows and says instead with "I play sitting down" on (game/seated): for a
   * step about steps, jumps or the legs. Its text is a key of the same table; a demo or a
   * target it leaves out comes from the step.
   */
  readonly seated?: TourStep<K>
}

export interface Tour<K extends string = string> {
  /** A short name; the "seen" flag of the tour is saved under it (tourKey). */
  readonly id: string
  /** The `t` of the text table that holds the step keys. */
  readonly t: (key: K) => string
  readonly steps: readonly TourStep<K>[]
  /** The steps go on by themselves, and the tour closes after the last (see AUTO_MIN_MS). */
  readonly auto?: boolean
}

/** Which step shows. */
export class TourProgress {
  private at = 0
  readonly count: number

  constructor(count: number) {
    if (count < 1) throw new Error('A tour needs at least one step')
    this.count = count
  }

  get index(): number {
    return this.at
  }

  get first(): boolean {
    return this.at === 0
  }

  get last(): boolean {
    return this.at === this.count - 1
  }

  /** Goes to the next step. False on the last step: the tour is done. */
  next(): boolean {
    if (this.last) return false
    this.at++
    return true
  }

  /** Goes to the step before; on the first step it stays. */
  back(): void {
    if (this.at > 0) this.at--
  }
}

/** A box on the screen, in CSS pixels (a DOMRect fits). */
export interface Box {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

export interface Size {
  readonly width: number
  readonly height: number
}

/**
 * The spotlight around `boxes`: one box around all of them, `pad` bigger on each side, cut to
 * the view. Null when no box shows in the view (no size, or outside it).
 */
export function spotlight(boxes: readonly Box[], view: Size, pad: number): Box | null {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const box of boxes) {
    if (box.right <= box.left || box.bottom <= box.top) continue
    if (box.right <= 0 || box.bottom <= 0 || box.left >= view.width || box.top >= view.height) continue
    left = Math.min(left, box.left)
    top = Math.min(top, box.top)
    right = Math.max(right, box.right)
    bottom = Math.max(bottom, box.bottom)
  }
  if (left === Infinity) return null
  return {
    left: Math.max(0, left - pad),
    top: Math.max(0, top - pad),
    right: Math.min(view.width, right + pad),
    bottom: Math.min(view.height, bottom + pad)
  }
}

/**
 * The top left corner of the card. Without a spotlight the card stands in the middle. Else it
 * goes below the spotlight when it fits there, else above it. When it fits on neither side,
 * it goes to the edge of the side with more room, over a part of the spotlight. Across, it
 * centers on the spotlight. It always keeps `margin` from the edges of the view.
 */
export function placeCard(spot: Box | null, card: Size, view: Size, margin: number): { left: number; top: number } {
  const across = (center: number): number => clamp(center - card.width / 2, margin, view.width - margin - card.width)
  if (!spot) return { left: across(view.width / 2), top: clamp((view.height - card.height) / 2, margin, view.height - margin - card.height) }
  const left = across((spot.left + spot.right) / 2)
  const below = spot.bottom + margin
  if (below + card.height <= view.height - margin) return { left, top: below }
  const above = spot.top - margin - card.height
  if (above >= margin) return { left, top: above }
  const roomBelow = view.height - spot.bottom
  const top = roomBelow >= spot.top ? view.height - margin - card.height : margin
  return { left, top: Math.max(margin, top) }
}

/** `min` wins over `max`: a card bigger than the view keeps its top left corner in view. */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** The parts of localStorage that the flag uses; the tests give a fake. */
export interface FlagStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** The localStorage key of the "seen" flag of a tour. */
export function tourKey(id: string): string {
  return `camera-game-tour-${id}`
}

function browserStorage(): FlagStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/**
 * True when the tour has not shown on this device yet, so it opens by itself. A browser
 * without storage cannot keep the flag: there the tour opens on each visit, like the phone
 * setup guide.
 */
export function firstVisit(id: string, storage: FlagStorage | null = browserStorage()): boolean {
  try {
    return storage?.getItem(tourKey(id)) == null
  } catch {
    return true
  }
}

/** Saves that the tour showed. */
export function markSeen(id: string, storage: FlagStorage | null = browserStorage()): void {
  try {
    storage?.setItem(tourKey(id), 'seen')
  } catch {
    // No storage: the tour opens again on the next visit
  }
}
