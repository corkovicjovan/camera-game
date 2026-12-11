import type { Tuned } from '../../game/level'

/**
 * Age presets for Sports Day: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Run speed in m/s for each step per second. */
  speedPerStep:   [2.6,  2.2, 2],
  /** The athlete always jogs at least this fast (m/s), so every try gets to the line. */
  jog:            [2.2,  1.6, 1.2],
  /** An early jump or throw loses this share of the meters left to the line. */
  gapLoss:        [0.25, 0.5, 0.7],
  /** The throwing hand must go from low to over the head within this time, ms. */
  throwWindowMs:  [1300, 900, 700],
  /** Hand rise speed for a full-power throw, torso lengths per second. */
  fullThrowSpeed: [3,    4,   4.5]
} as const

export type Tuning = Tuned<typeof LEVELS>
