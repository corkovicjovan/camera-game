import type { Tuned } from '../../game/level'

/**
 * Age presets for Window Wipe: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Brush radius of a hand, in camera frame heights. */
  handBrush:  [0.11,   0.085,  0.07],
  /** This clean share shows the picture. */
  goal:       [0.55,   0.7,    0.8],
  /** Past this clean share, a picture that gets no cleaner for stallMs shows by itself. */
  stallShare: [0.3,    0.4,    0.5],
  stallMs:    [3500,   5000,   6000],
  /** Any picture shows by itself after this much wiping, ms. */
  helpMs:     [20_000, 30_000, 36_000]
} as const

export type Tuning = Tuned<typeof LEVELS>
