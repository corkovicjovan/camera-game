import type { Tuned } from '../../game/level'

/**
 * Age presets for Copy Cat and Copy the Coach: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Turns in a round: Copy Cat, each player leads this many times; Copy the Coach, poses to copy. */
  turnsEach:   [3,    5,    5],
  soloTurns:   [6,    8,    10],
  /** Ms to copy the pose. */
  copyMs:      [6000, 4000, 3000],
  /** Match (0-1) for a good and for a great copy. */
  good:        [0.45, 0.6,  0.7],
  great:       [0.7,  0.8,  0.85],
  /** Ms of holding a great match that ends the copy early. */
  greatHoldMs: [500,  700,  900]
} as const

export type Tuning = Tuned<typeof LEVELS>
