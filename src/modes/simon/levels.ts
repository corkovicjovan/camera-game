import type { Tuned } from '../../game/level'

/**
 * Difficulty presets for Simon Says: [Easy, Normal, Hard]. Easy is for the youngest kids:
 * every move is a "Simon says" move, and nobody is ever out.
 */
export const LEVELS = {
  /** Moves without "Simon says" (tricks): a player who does one gets it wrong. */
  tricks:      [false, true,  true],
  /** Chance that a move is a trick, from round FIRST_TRICK_ROUND on, never two in a row. */
  trickChance: [0,     0.25,  0.33],
  /** A wrong move costs a heart; false: an "oops" only, and nobody is ever out. */
  loseHearts:  [false, true,  true],
  /** Ms to do the move after the call in the first round, and the shortest in later rounds. */
  actMs:       [5000,  4000,  3200],
  minActMs:    [3500,  2400,  1800],
  /** The hold time of each move (moves.ts) times this. */
  holdScale:   [0.8,   1,     1.2]
} as const

export type Tuning = Tuned<typeof LEVELS>
