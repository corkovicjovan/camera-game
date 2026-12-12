import type { Tuned } from '../../game/level'

/**
 * Difficulty presets for Rock Paper Scissors: [Easy, Normal, Hard]. Easy is for the youngest
 * kids (4+): a slow count, a long time to show the hand, and big pictures of the three hands.
 */
export const LEVELS = {
  /** Ms per beat of "Rock! Paper! Scissors! Shoot!". */
  beatMs:      [1200,  850,   650],
  /** Ms from "Shoot!" to show the hand; after that the throw counts again. */
  throwMs:     [4000,  2500,  1800],
  /** Ms the same throw must show before it counts, so a hand that still moves does not count. */
  holdMs:      [450,   350,   280],
  /** Big pictures of rock, paper and scissors at the bottom of the screen, with their names. */
  bigPictures: [true,  false, false]
} as const

export type Tuning = Tuned<typeof LEVELS>
