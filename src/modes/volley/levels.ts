import type { Tuned } from '../../game/level'

/**
 * Age presets for Beach Volley and Keep It Up: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Gravity in screen heights per 60 Hz frame squared; the arcs keep their height, so lower is a slower ball. */
  gravity:      [0.00011, 0.00019, 0.00026],
  /** Ms the served ball floats above the server before it drops. */
  serveHoverMs: [2500,    1500,    1000],
  /** Hand hit circle radius, share of the screen height, and its smallest size in px. */
  handSize:     [0.07,    0.05,    0.04],
  minHandPx:    [34,      24,      19]
} as const

export type Tuning = Tuned<typeof LEVELS>
