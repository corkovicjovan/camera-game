import type { Tuned } from '../../game/level'

/**
 * Age presets for Bowling Party and Solo Bowling: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /**
   * Frames in a game; the last one works like the 10th frame of a real game. Grown-up keeps 5:
   * the score sheet of 10 frames is too tight on a phone, and a 2-player game of 10 takes too long.
   */
  frames:        [3,    5,    5],
  /** Ball size, times the normal ball radius (drawn and hit alike). */
  ballSize:      [1.3,  1,    0.9],
  /** Bumpers are up in this many first frames. */
  bumperFrames:  [3,    2,    0],
  /** Bumpers also come up on the roll after a gutter ball. */
  gutterBumpers: [true, true, false]
} as const

export type Tuning = Tuned<typeof LEVELS>
