import type { Tuned } from '../../game/level'

/**
 * Difficulty presets for Feed the Monster: [Easy, Normal, Hard]. The game has no way to lose:
 * a higher level asks for more bites and a fruit nearer to the mouth.
 */
export const LEVELS = {
  /** Bites until the monster is full. */
  goal:     [4,    5,    6],
  /** The least score of the object model (0-1) that counts; a hand around the fruit lowers it. */
  minScore: [0.35, 0.4,  0.45],
  /** Ms the fruit stays at the mouth before the monster bites, so a fruit that passes by does not count. */
  eatMs:    [300,  400,  500],
  /** A fruit this close to the middle of the mouth (view heights) is at the mouth. */
  mouth:    [0.14, 0.12, 0.1]
} as const

export type Tuning = Tuned<typeof LEVELS>
