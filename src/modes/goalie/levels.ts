import type { Tuned } from '../../game/level'

/**
 * Age presets for Goalie: [Little, Big kid, Grown-up].
 * Big kid is the game as it was before the presets.
 */
export const LEVELS = {
  /** Award gold for saving at least four in five, even below the usual score threshold. */
  easyGold:      [true,     false, false],
  /** The aim ring shows this long before the kick, ms. */
  aimMs:         [1100,     750,   550],
  /** Flight time of a ball, at the start and at the end of the round, ms. */
  flightStartMs: [3000,     2300,  1900],
  flightEndMs:   [2100,     1400,  1100],
  /** Pause after a ball is saved or missed, at the start and at the end of the round, ms. */
  gapStartMs:    [1100,     800,   600],
  gapEndMs:      [600,      350,   250],
  /** Ball and ring size at the goal, times the normal size (drawn and hit alike). */
  ballSize:      [1.3,      1,     0.85],
  /** A body part on the ring from this part of the flight on blocks the ball. */
  blockFrom:     [0.65,     0.8,   0.88],
  /** From these game ms on, some balls curve; never for Little. */
  curveFromMs:   [Infinity, 28000, 20000],
  /**
   * How far the kid must reach, see GoalieState.measureReach. Torsos (shoulders to hips) of the
   * kid: a step to the side, a jump up, a bend down. Little: a small step, no jump.
   */
  stepT:         [0.35,     0.7,   0.9],
  jumpT:         [0,        0.25,  0.4],
  bendT:         [0.6,      1,     1.25],
  /** How far out along the arm a ball goes: 1 is the edge of the reach. */
  edge:          [0.8,      0.92,  1],
  /** The four corners: never for Little, who gets the sides at the chest, high and low in the middle. */
  corners:       [false,    true,  true],
  /** The kicker shows the side from this part of the run-up on: later on the higher levels. */
  hintFrom:      [0,        0.35,  0.6]
} as const

export type Tuning = Tuned<typeof LEVELS>
