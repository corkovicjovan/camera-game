import type { Tuned } from '../../game/level'

/**
 * Difficulty presets for Show and Find: [Easy, Normal, Hard]. The game has no way to lose: a
 * thing that does not come is skipped with a kind word.
 */
export const LEVELS = {
  /** Things the voice asks for in one game. */
  goal:     [4,     5,     6],
  /**
   * The least score of the object model (0-1) that counts. A hand around a cup hides part of
   * it and lowers the score, so Easy takes a less sure find.
   */
  minScore: [0.35,  0.4,   0.45],
  /** Ms the kid holds the thing up before it counts, so one lucky frame does not count. */
  holdMs:   [400,   600,   800],
  /** Ms the voice waits for a thing before "Let's find something else!". */
  askMs:    [60000, 45000, 40000]
} as const

export type Tuning = Tuned<typeof LEVELS>
