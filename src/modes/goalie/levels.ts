import type { Tuned } from '../../game/level'

/**
 * Age presets for Goalie: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** The aim ring shows this long before the kick, ms. */
  aimMs:         [1100,     750,   550],
  /** Flight time of a ball, at the start and at the end of the round, ms. */
  flightStartMs: [3000,     2300,  1900],
  flightEndMs:   [2100,     1400,  1100],
  /** Pause after a ball is saved or missed, at the start and at the end of the round, ms. */
  gapStartMs:    [1100,     800,   600],
  gapEndMs:      [600,      350,   250],
  /** Ball and ring size at the player, times the normal size (drawn and hit alike). */
  ballSize:      [1.3,      1,     0.85],
  /** A body part on the ring from this part of the flight on blocks the ball. */
  blockFrom:     [0.65,     0.8,   0.88],
  /** From these game ms on, some balls go wide (a step or a dive) and some curve; never for Little. */
  wideFromMs:    [Infinity, 15000, 10000],
  curveFromMs:   [Infinity, 28000, 20000]
} as const

export type Tuning = Tuned<typeof LEVELS>
