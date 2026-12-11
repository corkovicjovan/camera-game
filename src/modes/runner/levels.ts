import type { Tuned } from '../../game/level'

/**
 * Age presets for Rainbow Runner: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Running speed (m/s) at the start, the top speed, and the speed gained per meter run. */
  baseSpeed:    [8,     11,    13],
  maxSpeed:     [12,    21,    25],
  speedRamp:    [0.003, 0.005, 0.0065],
  /** Free run between two patterns, in seconds at the current speed (plus 6 m). */
  gapSeconds:   [1.8,   1.2,   0.95],
  /** Hardest pattern stage (0-3); stage 2 brings walls, mixed rows and double ramps. */
  maxStage:     [1,     3,     3],
  /** Bars to squat under; without them the bar patterns are left out. */
  bars:         [false, true,  true],
  /** A crash costs a heart, and the puppy ends the run when they are gone. */
  loseHearts:   [false, true,  true],
  /** Meters to the end of the run; 0 runs until the hearts are gone. */
  finishMeters: [1200,  0,     0],
  /** Scale of the score needed for each star on the result panel. */
  ratingScale:  [0.5,   1,     1],
  /** Scale of the mission goals (missions.ts), and the coins a mission pays. */
  missionScale: [0.5,   1,     1.5]
} as const

export type Tuning = Tuned<typeof LEVELS>
