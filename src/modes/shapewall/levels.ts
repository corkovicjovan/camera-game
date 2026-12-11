import type { Tuned } from '../../game/level'

/**
 * Age presets for Shape Wall: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Walls in a round of each tier (see shapes.ts): easy arms only, medium, hard. */
  easyWalls:       [3,    3,    2],
  mediumWalls:     [2,    3,    3],
  hardWalls:       [0,    2,    4],
  /** Ms the card shows the shape before the wall comes on, for the first wall and the others. */
  firstPreviewMs:  [3200, 2300, 1900],
  previewMs:       [2200, 1500, 1200],
  /** Ms the wall takes to arrive, first wall and last wall. */
  firstApproachMs: [8000, 5600, 4500],
  lastApproachMs:  [5400, 3600, 2900],
  /** Pose tolerance angles, times the Big kid angles: bigger is an easier hole. */
  tolerance:       [1.4,  1,    0.85]
} as const

export type Tuning = Tuned<typeof LEVELS>
