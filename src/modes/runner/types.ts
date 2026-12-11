// World units are meters. x: 0 is the middle lane, + is right. y: up from the ground.
// z: ahead of the runner (the runner is always at z = 0). Track position s = distance + z.

/** Lane centers in meters. */
export const LANE_X = [-2.5, 0, 2.5] as const
export const LANE_COUNT = 3

/** Things farther than this are not drawn; they fade in from fog before it. */
export const DRAW_DISTANCE = 62
export const FADE_DISTANCE = 20

export const TRAIN_WIDTH = 2.3
export const TRAIN_HEIGHT = 3
/** Paints of the trains (TRAINS in RunnerRenderer). */
export const TRAIN_SKINS = 3
export const RAMP_LENGTH = 9
export const HURDLE_HEIGHT = 1
export const HURDLE_DEPTH = 0.5
export const BAR_BOTTOM = 1.42
export const BAR_HEIGHT = 2.6
export const BAR_DEPTH = 0.4
export const COIN_Y = 0.9

export const RUNNER_HEIGHT = 1.75
export const DUCK_HEIGHT = 0.85

export type ObjectKind = 'coin' | 'hurdle' | 'bar' | 'train' | 'power'
export type PowerKind = 'magnet' | 'double' | 'sneakers' | 'shield'

export const POWER_SPRITES: Record<PowerKind, string> = {
  magnet: 'pu-magnet',
  double: 'pu-double',
  sneakers: 'pu-sneakers',
  shield: 'pu-shield'
}

/** Seconds a power-up lasts. The shield also ends when it saves you. */
export const POWER_SECONDS: Record<PowerKind, number> = {
  magnet: 10,
  double: 12,
  sneakers: 10,
  shield: 25
}

export interface WorldObject {
  kind: ObjectKind
  lane: number
  s: number        // track position of the near end
  length: number   // trains: meters along the track
  y: number        // coins and power-ups: center height
  ramp: boolean    // trains: a ramp in front leads up to the roof
  skin: number     // trains: which paint
  power: PowerKind
  active: boolean
  hinted: boolean
  /** Hurdles, bars and trains: the runner got past it (or crashed into it), for the missions. */
  cleared: boolean
  // Coins pulled by the magnet fly in runner space
  pulled: boolean
  px: number
  py: number
  pz: number
}

export interface Particle {
  x: number   // screen pixels
  y: number
  vx: number  // pixels per 60 Hz frame
  vy: number
  life: number
  size: number
  color: string
  active: boolean
}
