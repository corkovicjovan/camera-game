/**
 * World units are meters. The camera stands at the shooting line looking down +z, x to the
 * right, y up. The camera only moves (no turning), so the horizon line never moves.
 */
export const EYE_Y = 1.5
/** Focal length in screen heights, and the horizon line as a fraction of the screen height. */
export const FOCAL = 1.6
export const HORIZON = 0.42
/** Points closer than this to the camera are not drawn. */
export const NEAR = 0.3

/** Arrows start here (x is mirrored to the bow side) and fly this fast at full draw, m/s. */
export const LAUNCH_X = 0.13
export const LAUNCH_Y = 1.3
export const LAUNCH_Z = 0.6
export const ARROW_SPEED = 34
export const GRAVITY = 6
export const ARROW_LENGTH = 0.8
/** The hay wall at the back of the range. */
export const HEDGE_Z = 46

/** Target ring points from the outside in; each ring is 0.2 of the radius wide. */
export const RING_POINTS = [2, 4, 6, 8, 10]
/** Inside this fraction of the radius is a bullseye (a little bigger than the yellow). */
export const BULLSEYE = 0.22
export const TARGET_Y = 1.3
export const MOVING_BONUS = 3
export const BALLOON_POINTS = 5
export const GOLD_POINTS = 15
export const APPLE_POINTS = 12
export const BALLOON_R = 0.5
export const APPLE_R = 0.3
/** Scarecrow: hat top height; the apple sits on it. */
export const SCARECROW_TOP = 2.2

export const ROUNDS = 10
export const ARROWS_PER_ROUND = 3
/** Aiming time for each round's arrows. The clock stops while arrows fly and between rounds,
 *  and a round whose time runs out goes on to the next, so every game reaches the last round. */
export const ROUND_MS = 20000

export type ThingKind = 'target' | 'balloon' | 'scarecrow'
export type BalloonColor = 'red' | 'blue' | 'gold'

export interface Thing {
  active: boolean
  kind: ThingKind
  x: number
  y: number
  z: number
  /** Target radius, or balloon radius. */
  r: number
  color: BalloonColor
  /** Moving targets slide on a rail: x + amp * sin(speed * t + phase). */
  amp: number
  speed: number
  phase: number
  /** Scarecrow still has its apple. */
  apple: boolean
  /** World time of the last hit, for the wobble. */
  hitAt: number
}

export type HitKind = 'target' | 'balloon' | 'apple' | 'scarecrow' | 'ground' | 'hedge'

export interface Flight {
  active: boolean
  ox: number
  oy: number
  oz: number
  vx: number
  vy: number
  vz: number
  /** Side push of the wind, m/s². */
  wind: number
  /** Time in the air so far and when it hits, seconds of world time. */
  t: number
  end: number
  hit: HitKind
  thing: number
  ring: number
  points: number
  /** Slow-motion follow camera for this arrow. */
  follow: boolean
  color: number
}

/** An arrow stuck in a thing (moves with it) or in the ground or hay. */
export interface Stuck {
  active: boolean
  /** Index into things, or -1. */
  thing: number
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  color: number
}

export interface Particle {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  decay: number
  size: number
  color: string
}

export interface Popup {
  active: boolean
  text: string
  color: string
  /** World position it rises from. */
  x: number
  y: number
  z: number
  life: number
  big: boolean
}

export const FLETCH_COLORS = ['#FF5DC8', '#3DDC97', '#4FA3FF']
