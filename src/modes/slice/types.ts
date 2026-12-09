import type { SpriteName } from '../../renderer/sprites'

/** One kind of fruit: its sprite and the colors of its juice and its cut face. */
export interface FruitKind {
  sprite: SpriteName
  size: number   // radius factor, 1 = normal fruit
  juice: string  // splat and droplet color
  rind: string   // outer ring of the cut face
  flesh: string  // inside of the cut face
  core?: string  // small center of the cut face
  seeds?: string // dots on the cut face
}

export const FRUITS: FruitKind[] = [
  { sprite: 'slice-watermelon', size: 1.2, juice: '#FF3B5C', rind: '#2E9E48', flesh: '#FF4D6A', seeds: '#2B2D5B' },
  { sprite: 'slice-orange', size: 1, juice: '#FF9A1F', rind: '#FF7A00', flesh: '#FFB347', core: '#FFE2B0' },
  { sprite: 'slice-apple', size: 1, juice: '#FFF0B3', rind: '#E8303A', flesh: '#FFF4D6', seeds: '#7A4A23' },
  { sprite: 'slice-banana', size: 1.05, juice: '#FFE680', rind: '#E0A800', flesh: '#FFF5C2' },
  { sprite: 'slice-pineapple', size: 1.1, juice: '#FFD23F', rind: '#D9821A', flesh: '#FFE15A', core: '#FFF3B0' },
  { sprite: 'slice-strawberry', size: 0.85, juice: '#FF2E55', rind: '#E8283F', flesh: '#FF7088', core: '#FFD0D8' }
]

/** fruit: score; bomb: costs a life; party: a fruit shower; slowmo: everything moves slowly; heart: a life back. */
export type ThingKind = 'fruit' | 'bomb' | 'party' | 'slowmo' | 'heart'

/** Something tossed up from the bottom. Pooled: `active` false means free. */
export interface Thing {
  active: boolean
  kind: ThingKind
  fruit: number      // index into FRUITS, for kind 'fruit'
  x: number
  y: number
  vx: number
  vy: number
  r: number          // hit and draw radius, px
  rot: number
  spin: number
  free: boolean      // dropping it never costs a life (party fruit, the first seconds)
}

/** One half of a cut fruit, flying away. */
export interface Half {
  active: boolean
  fruit: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  rot: number
  spin: number
  cut: number        // angle of the cut line in the fruit's own frame
  side: 1 | -1       // which side of the cut line this half keeps
  life: number       // 1 to 0
}

export interface Particle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  life: number
  decay: number
  gravity: number
}

/** Juice stain on the board. */
export interface Splat {
  active: boolean
  x: number
  y: number
  size: number
  rot: number
  fruit: number
  variant: number
  life: number
}

export interface Popup {
  active: boolean
  text: string
  x: number
  y: number
  life: number
  big: boolean
  bad: boolean      // bad news, e.g. why a heart was lost
}

/** Short ring flash, e.g. where a dropped fruit fell. */
export interface Flash {
  active: boolean
  x: number
  y: number
  life: number
  kind: 'miss' | 'boom' | 'power' | 'slash'
  angle: number      // direction of a slash
  size: number       // length of a slash, px
}

export const TRAIL_POINTS = 24

/** One hand used as a blade. */
export interface Blade {
  visible: boolean
  tx: number         // latest pose position, px
  ty: number
  x: number          // smoothed position at display rate, px
  y: number
  px: number         // position one display frame ago
  py: number
  fast: boolean      // moving fast enough to cut
  cut: boolean       // px,py -> x,y is a cutting segment this frame
  snapped: boolean   // jumped to the target, so the last segment is not a swipe
  lastPoseAt: number
  swishAt: number
  // Ring buffer of recent positions for the glowing trail
  trailX: Float32Array
  trailY: Float32Array
  trailT: Float64Array
  trailHead: number
  trailCount: number
}

export type PowerKind = 'party' | 'slowmo'
