/**
 * The shapes cut into the walls, and the order of the walls in a round.
 *
 * A shape is a direction for each body part (see pose/poseMatch), as in Dance Party: screen
 * angles in radians, 0 points down, +PI/2 points to the right of the screen, PI points up. The
 * view is mirrored, so the player's left arm is on the left of the screen, like the hole.
 */

import { L_FORE, L_SHIN, L_THIGH, L_UPPER, PART_COUNT, R_FORE, R_SHIN, R_THIGH, R_UPPER, TORSO } from '../../pose/poseMatch'

export interface Shape {
  /** Card label, short. */
  name: string
  /** What the voice says when the wall shows up. */
  say: string
  /** Wall color. */
  color: string
  /** Screen angle of each part, see PART_COUNT. */
  angles: Float32Array
  /** How much each part counts for the fit; 0 = free. */
  weights: Float32Array
  /** True when the legs count; else the legs are free and the hole has standing legs. */
  legs: boolean
  /** 1 easy (arms only, both the same), 2 medium, 3 hard. */
  tier: 1 | 2 | 3
}

const DEG = Math.PI / 180
const ARM_WEIGHTS = [1, 0.7]
const LEG_WEIGHTS = [0.8, 0.5]
const TORSO_WEIGHT = 0.6
const STANDING: Legs = [8, 0, 8, 0]
const SQUAT: Legs = [55, -20, 55, -20]

/** Upper arm, forearm (left), upper arm, forearm (right): degrees away from hanging down, positive = outward. */
type Arms = [number, number, number, number]
/** Thigh, shin (left), thigh, shin (right): degrees away from straight down, positive = outward. */
type Legs = [number, number, number, number]

function shape(tier: 1 | 2 | 3, name: string, say: string, color: string, arms: Arms, legs?: Legs, lean?: number): Shape {
  const angles = new Float32Array(PART_COUNT)
  const weights = new Float32Array(PART_COUNT)
  const l = legs ?? STANDING
  // The left side is on the left of the screen: outward is the negative screen direction
  const out = [-arms[0], -arms[1], arms[2], arms[3], -l[0], -l[1], l[2], l[3]]
  for (let i = 0; i < 8; i++) angles[i] = out[i] * DEG
  angles[TORSO] = Math.PI - (lean ?? 0) * DEG
  weights[L_UPPER] = weights[R_UPPER] = ARM_WEIGHTS[0]
  weights[L_FORE] = weights[R_FORE] = ARM_WEIGHTS[1]
  if (legs) {
    weights[L_THIGH] = weights[R_THIGH] = LEG_WEIGHTS[0]
    weights[L_SHIN] = weights[R_SHIN] = LEG_WEIGHTS[1]
  }
  if (lean !== undefined) weights[TORSO] = TORSO_WEIGHT
  return { name, say, color, angles, weights, legs: legs !== undefined, tier }
}

/** The same shape flipped left to right. */
function mirrored(s: Shape): Shape {
  const angles = new Float32Array(PART_COUNT)
  const weights = new Float32Array(PART_COUNT)
  const swap: [number, number][] = [[L_UPPER, R_UPPER], [L_FORE, R_FORE], [L_THIGH, R_THIGH], [L_SHIN, R_SHIN]]
  for (const [a, b] of swap) {
    angles[a] = -s.angles[b]
    angles[b] = -s.angles[a]
    weights[a] = s.weights[b]
    weights[b] = s.weights[a]
  }
  angles[TORSO] = -s.angles[TORSO]
  weights[TORSO] = s.weights[TORSO]
  return { ...s, angles, weights }
}

/** Both sides of a shape that is not the same on the left and the right. */
function both(s: Shape): Shape[] {
  return [s, mirrored(s)]
}

/** Shapes by tier. Inside a tier, each entry is one shape; its sides are picked at random. */
export const SHAPES: readonly (readonly (readonly Shape[])[])[] = [
  // Tier 1: arms only, the same on both sides, for the smallest kids
  [
    [shape(1, 'Rocket', 'Rocket! Arms up high!', '#FF6B6B', [170, 175, 170, 175])],
    [shape(1, 'Airplane', 'Airplane! Arms out wide!', '#4FB6F0', [90, 90, 90, 90])],
    [shape(1, 'Hooray', 'Hooray! Arms up in a V!', '#FFB020', [135, 140, 135, 140])],
    both(shape(1, 'Hand up', 'Put one hand up!', '#3DCB8C', [170, 175, 12, 12]))
  ],
  // Tier 2: bent arms, a lean, the legs
  [
    [shape(2, 'Muscles', 'Show your muscles!', '#FF8A3D', [90, 175, 90, 175])],
    [shape(2, 'Bunny', 'Bunny ears! Hands on your head!', '#E26BD8', [140, -130, 140, -130])],
    [shape(2, 'Star', 'Star! Arms and legs out!', '#FFC93D', [135, 140, 135, 140], [25, 25, 25, 25])],
    both(shape(2, 'Teapot', 'I am a little teapot!', '#20C3B0', [45, -45, 105, 135])),
    both(shape(2, 'Plane turn', 'Airplane, turn! Lean over!', '#47B8E0', [70, 70, 110, 110], undefined, -20))
  ],
  // Tier 3: one leg up, a stretch, a squat
  [
    both(shape(3, 'Flamingo', 'Flamingo! One leg up!', '#FF7EB6', [90, 95, 90, 95], [60, 10, 8, 0])),
    both(shape(3, 'Superhero', 'Superhero! One fist up!', '#3D7BFF', [45, -45, 170, 175])),
    both(shape(3, 'Stretch', 'Big side stretch!', '#2EC4E8', [10, 10, 170, -150], undefined, -15)),
    [shape(3, 'Frog', 'Frog! Squat down low!', '#7BCB3D', [90, 90, 90, 90], SQUAT)]
  ]
]

/** Walls in a round, and the tier of each: easy first, harder at the end. */
export const ROUND_TIERS: readonly (1 | 2 | 3)[] = [1, 1, 1, 2, 2, 2, 3, 3]
export const WALLS = ROUND_TIERS.length

/** The shapes of one round: no shape twice, and the first wall is always Rocket or Airplane. */
export function planRound(random: () => number = Math.random): Shape[] {
  const left = SHAPES.map((tier) => [...tier])
  return ROUND_TIERS.map((tier, i) => {
    const pool = left[tier - 1]
    // Rocket and Airplane are the first two of tier 1
    const entry = pool.splice(Math.floor(random() * (i === 0 ? 2 : pool.length)), 1)[0]
    return entry[Math.floor(random() * entry.length)]
  })
}
