import type { Tuned } from '../../game/level'

/**
 * Age presets for Bow Hero: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Rounds in a game; the layouts repeat in order, so Little skips the hardest ones. */
  rounds:     [6,     10,    10],
  /** Arrows in each round. */
  arrows:     [5,     3,     2],
  /** Aiming time for each round's arrows, ms. The clock stops while arrows fly and between
   *  rounds, and a round whose time runs out goes on to the next, so every game ends. */
  roundMs:    [25000, 20000, 15000],
  /** Size of targets and balloons, times their normal radius (drawn and hit alike). */
  targetSize: [1.4,   1,     0.8],
  /** Apple hit radius, in apple radii: hits a little outside the drawn apple still count. */
  appleSlack: [1.8,   1.25,  1.1],
  /** Wind, times the wind of each round. */
  wind:       [0,     1,     1.3],
  /** Speed of the targets sliding on a rail, times their normal speed. */
  railSpeed:  [0.6,   1,     1.3],
  /** Reticle shake, times the normal shake. */
  shake:      [0.5,   1,     1.3],
  /** From this draw (0-1) on, the arrow flies at full speed; weaker draws fly slower. */
  fullDraw:   [0.55,  0.8,   0.8]
} as const

export type Tuning = Tuned<typeof LEVELS>
