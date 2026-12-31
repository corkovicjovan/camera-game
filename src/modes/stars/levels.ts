import type { Tuned } from '../../game/level'

/**
 * Age presets for Catch the Stars and Star Rush: [Little, Big kid, Grown-up].
 */
export const LEVELS = {
  /** Fall speed (px per 60 Hz frame at 720p) at level 1, the step per level, and the top speed. */
  fallSpeed:     [2,    3,    3.6],
  fallSpeedStep: [0.15, 0.3,  0.4],
  maxFallSpeed:  [3.5,  6,    8],
  /** Ms between two falling things at level 1, the step per level, and the shortest. */
  spawnMs:       [1500, 1200, 1000],
  spawnMsStep:   [60,   100,  100],
  minSpawnMs:    [1000, 700,  500],
  /** Share of stars and hearts; the rest are clouds and red Xs. */
  goodChance:    [0.9,  0.8,  0.7],
  /** Small hand targets in screen heights. Only Easy extends the body for good things. */
  handRadius:    [0.05, 0.038, 0.03],
  /** Extra catch width on each side of the body, 0-1 of the view width. */
  catchReach:    [0.05, 0,    0]
} as const

export type Tuning = Tuned<typeof LEVELS>
