import type { Tuned } from '../../game/level'

/**
 * Age presets for Beat Blocks: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** A block can be cut this many beats before and after its beat. */
  earlyBeats:   [1.1,  0.75, 0.6],
  lateBeats:    [1.3,  0.9,  0.7],
  /** Within this many beats of the beat a cut is Perfect, else Good. */
  perfectBeats: [0.5,  0.35, 0.25],
  /** A hand cuts above this speed, in torso lengths per second. */
  cutSpeed:     [1.1,  1.6,  2],
  /** The swipe may be this far off the arrow (cos of the angle); -1: any way counts. */
  dirTolerance: [-1,   0.47, 0.64],
  /** Block size, times the normal size (drawn and hit alike). */
  blockSize:    [1.3,  1,    0.85]
} as const

export type Tuning = Tuned<typeof LEVELS>
