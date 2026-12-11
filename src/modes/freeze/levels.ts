import type { Tuned } from '../../game/level'

/**
 * Age presets for Freeze Dance: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Moving during a freeze costs a heart; false: "moved" is shown but nobody is ever out. */
  loseHearts:    [false, true,  true],
  /** Motion below this is standing still, in torso lengths per second. */
  stillMotion:   [0.9,   0.6,   0.5],
  /** How fast the wobble meter rises per unit of motion above stillMotion, per second, and the step per round. */
  wobbleRate:    [1.1,   1.6,   2],
  wobbleStep:    [0.06,  0.12,  0.15],
  /** Ms to react to the music stop in the first round, and the shortest in later rounds. */
  graceMs:       [1200,  800,   600],
  minGraceMs:    [700,   350,   300],
  /** Ms to hold the freeze in the first round, and the longest in later rounds. */
  holdMs:        [2000,  2500,  3000],
  maxHoldMs:     [3000,  4000,  4500]
} as const

export type Tuning = Tuned<typeof LEVELS>
