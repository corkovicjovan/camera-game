import type { Tuned } from '../../game/level'

/**
 * Age presets for Balloon Battle and Balloon Pop: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Length of a round in ms. */
  roundMs:      [75_000, 60_000, 60_000],
  /** Hand hit circle radius, share of the screen height, and its smallest size in px. */
  handSize:     [0.063,  0.045,  0.036],
  minHandPx:    [30,     22,     18],
  /** Ms between two balloon pairs at the start, how much shorter it gets by the end, and in the last 10 s. */
  spawnMs:      [1250,   900,    760],
  spawnMsDrop:  [300,    220,    180],
  finalSpawnMs: [750,    520,    420],
  /** Rise speed of the balloons, times the Big kid speed. */
  riseSpeed:    [0.7,    1,      1.25],
  /** Ice balloons freeze the other player only on Normal and Hard. */
  freeze:       [false,  true,   true],
  /** Spiky balloons that stun the hands; without them those turn into own balloons. */
  spiky:        [false,  true,   true]
} as const

export type Tuning = Tuned<typeof LEVELS>
