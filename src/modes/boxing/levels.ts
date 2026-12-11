import type { Tuned } from '../../game/level'

/**
 * Age presets for Robot Boxing: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Wind-up before a swing, times each robot's own wind-up. */
  windup:           [1.5,   1,    0.75],
  /** Time between swings, times each robot's own. */
  attackGap:        [1.4,   1,    0.8],
  /** Time between guard changes, and how fast the guard moves to a hit, times each robot's own. */
  guardGap:         [1.4,   1,    0.8],
  reactGap:         [1.5,   1,    0.75],
  /** A dodge or block counts when it was there this long (ms) before the swing lands. */
  defenseMs:        [650,   450,  350],
  /** Damage of a punch, times the normal damage. */
  damage:           [1.4,   1,    0.8],
  /** Open zones reach this far (robot sizes) across the head-body line and across the middle. */
  zoneReachY:       [0.2,   0.13, 0.1],
  zoneReachX:       [0.15,  0.1,  0.08],
  /** A swing that lands breaks the combo; on Little it only bonks. */
  swingBreaksCombo: [false, true, true]
} as const

export type Tuning = Tuned<typeof LEVELS>
