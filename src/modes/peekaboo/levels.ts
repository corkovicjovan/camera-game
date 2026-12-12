import type { Tuned } from '../../game/level'

/**
 * Difficulty presets for Peekaboo: [Easy, Normal, Hard]. The game has no way to lose: a
 * higher level only asks for more peekaboos and a clearer hide.
 */
export const LEVELS = {
  /** Peekaboos in a game, for all kids together. */
  goal:   [5,   6,   8],
  /** Hands at the face that count as hiding: one is enough for the youngest kids. */
  hands:  [1,   2,   2],
  /**
   * Ms the kid must stay hidden (no face, hands at the face) before the chick loses them, so
   * a face that the model misses for a frame or two does not count.
   */
  hideMs: [350, 450, 600]
} as const

export type Tuning = Tuned<typeof LEVELS>
