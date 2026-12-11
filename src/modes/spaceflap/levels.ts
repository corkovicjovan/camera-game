import type { Tuned } from '../../game/level'

/**
 * Age presets for Space Flap: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Fall speed: pull down (screen heights per s²) and the top fall speed (screen heights per s). */
  gravity:     [0.4,   0.55, 0.65],
  maxFall:     [0.32,  0.42, 0.5],
  /** Up speed per radian that both arms swing down: smaller swings fly for Little. */
  flapLift:    [0.55,  0.45, 0.4],
  /** Time for stars and rocks to cross the screen, times the time of each in-round level. */
  crossTime:   [1.35,  1,    0.8],
  /** Time between rocks, times the time of each in-round level, and the game ms of the first rock. */
  rockGap:     [2,     1,    0.75],
  rocksFromMs: [20000, 8000, 5000],
  /** A star counts this far from its center, times the normal reach. */
  starReach:   [1.4,   1,    0.9],
  /** How long the bird spins after a rock bump, ms. */
  dizzyMs:     [800,   1300, 1600]
} as const

export type Tuning = Tuned<typeof LEVELS>
