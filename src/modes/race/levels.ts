import type { Tuned } from '../../game/level'

/**
 * Age presets for Sprint Race and Race the Clock: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Meters a racer moves per step: a longer stride makes the 100 m shorter to run. */
  strideM:       [1.3,  1,    1],
  /** First hurdle (m), and the gap (m) to the next; each gets up to 3 or 4 m more at random. */
  firstHurdleM:  [22,   14,   12],
  hurdleGapM:    [22,   11,   8],
  /** A hurdle is cleared while the jump is at least this high (0-1); lower forgives early and late jumps. */
  clearHeight:   [0.1,  0.2,  0.3],
  /** Share of the speed kept after tripping on a hurdle. */
  tripKeep:      [0.75, 0.5,  0.4],
  /** Scale of the times (s) for each star on the result panel; above 1 is kinder. */
  ratingScale:   [1.3,  1,    1]
} as const

export type Tuning = Tuned<typeof LEVELS>
