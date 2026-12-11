import type { Tuned } from '../../game/level'

/**
 * Age presets for Puppet Show: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Ms between snacks at the start and at the end of the round. */
  spawnStartMs: [1500,      1250,      1050],
  spawnEndMs:   [1000,      720,       560],
  /** Most snacks on stage at once. */
  maxSnacks:    [5,         7,         8],
  /** Snack speed, times the Big kid speed. */
  speed:        [0.7,       1,         1.3],
  /** Pull on tossed snacks, screen heights per ms²; less is a slower, higher arc. */
  gravity:      [0.0000007, 0.0000011, 0.0000014],
  /** Bite radius of the mouth, in head radii. */
  mouthReach:   [1.15,      0.85,      0.7],
  /** A snack still counts as bitten this long after it left the open mouth, ms. */
  biteGraceMs:  [400,       250,       200],
  /** Yucky socks come (they break the combo). */
  socks:        [false,     true,      true]
} as const

export type Tuning = Tuned<typeof LEVELS>
