import type { Tuned } from '../../game/level'

/**
 * Difficulty presets for Funny Faces: [Easy, Normal, Hard]. The game has no way to lose: a
 * higher level asks for more faces, held a little longer.
 */
export const LEVELS = {
  /** Faces in a game. */
  faces:    [5,     7,     9],
  /** Ms a face must stay to count, so a face that the model reads for one frame does not count. */
  holdMs:   [300,   500,   700],
  /** Ms a face is asked before the game goes on to the next one, also when nobody made it. */
  moveMs:   [12000, 10000, 9000],
  /** 1: the surprised face (mouth open and eyebrows up) is one of the faces. */
  surprise: [0,     0,     1]
} as const

export type Tuning = Tuned<typeof LEVELS>
