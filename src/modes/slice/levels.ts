import type { Tuned } from '../../game/level'

/**
 * Age presets for Super Slice: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Round length, ms; Infinity: the round ends only when the hearts are gone. */
  roundMs:        [90_000, Infinity, Infinity],
  /** A dropped fruit costs a heart (after the warm-up). */
  dropsHurt:      [false,  true,     true],
  /** Share of waves with a bomb at the start, and how much it grows at full difficulty. */
  bombChance:     [0,      0.3,      0.4],
  bombChanceStep: [0,      0.4,      0.45],
  /** Most fruit in a wave at the start, and how many more at full difficulty. */
  waveFruit:      [3,      3,        4],
  waveFruitStep:  [1,      3,        3],
  /** Ms between waves at the start, and how much shorter at full difficulty. */
  waveMs:         [2400,   2100,     1800],
  waveMsStep:     [1000,   1100,     1000],
  /** Gravity, times the normal: lower is slower fruit that stays longer in the air. */
  gravity:        [0.55,   1,        1.5],
  /** The blade cuts a fruit this far from its center, in fruit radii. */
  fruitReach:     [1.5,    1.1,      1]
} as const

export type Tuning = Tuned<typeof LEVELS>
