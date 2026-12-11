import type { Tuned } from '../../game/level'

/**
 * Age presets for Body Bop: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** How long a bubble waits for its part at the start and at the end of the round, ms. */
  lifeStartMs:     [7800,  5200, 4000],
  lifeEndMs:       [5400,  3600, 2800],
  /** Pause between the last bubble of a wave and the next call, ms. */
  waveGapMs:       [1000,  650,  500],
  /** Bubble radius in torso lengths, and its top size in shares of the short screen side. */
  bubbleSize:      [0.4,   0.3,  0.24],
  maxBubbleSize:   [0.17,  0.13, 0.11],
  /** The first waves with one bubble only; then two, one on each side. */
  singleWaves:     [4,     2,    1],
  /** A bubble that pops by itself breaks the combo. */
  missBreaksCombo: [false, true, true]
} as const

export type Tuning = Tuned<typeof LEVELS>
