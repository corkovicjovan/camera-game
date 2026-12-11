import type { Tuned } from '../../game/level'

/**
 * Age presets for Dance Party: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Share of rounds that play the fixed classic routine (it has leg moves and Big kid holds). */
  classicChance: [0,    0.25, 0],
  /** Moves in each part of a mix: arm warm-up every 4 beats, balance holds, arms every 2 beats, finale. */
  warmUpMoves:   [20,   8,    8],
  holdMoves:     [0,    6,    6],
  fastMoves:     [0,    16,   20],
  finaleMoves:   [0,    10,   12],
  /** Beats to keep each balance move in the hold part. */
  holdBeats:     [2,    2,    1],
  /** Times the angle errors that still score: higher is a looser match. */
  tolerance:     [1.3,  1,    0.8],
  /** Beats after the hit in which the best match still counts. */
  windowAfter:   [1,    0.7,  0.5]
} as const

export type Tuning = Tuned<typeof LEVELS>
