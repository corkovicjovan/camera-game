/**
 * The shapes cut into the walls, and the order of the walls in a round.
 *
 * A shape is a direction for each body part (see pose/poseMatch), as in Dance Party: screen
 * angles in radians, 0 points down, +PI/2 points to the right of the screen, PI points up. The
 * view is mirrored, so the player's left arm is on the left of the screen, like the hole.
 */

import { L_FORE, L_SHIN, L_THIGH, L_UPPER, PART_COUNT, R_FORE, R_SHIN, R_THIGH, R_UPPER, TORSO } from '../../pose/poseMatch'
import type { ShapeKey } from './text'

/** Upper arm, forearm (left), upper arm, forearm (right): degrees away from hanging down, positive = outward. */
type Arms = [number, number, number, number]
/** Thigh, shin (left), thigh, shin (right): degrees away from straight down, positive = outward. */
type Legs = [number, number, number, number]

/** A shape as written below. */
export interface ShapeSpec {
  /** 1 easy (arms only, both sides the same), 2 medium, 3 hard. */
  tier: 1 | 2 | 3
  /** Card label, short: its key in text.ts. */
  name: ShapeKey
  /** What the voice says when the wall shows up. */
  say: string
  /** Wall and card color. */
  color: string
  arms: Arms
  /** The legs count only when given; else they are free and the hole has standing legs. */
  legs?: Legs
  /** Torso lean in degrees, positive to the right of the screen; it counts only when given. */
  lean?: number
  /** Not the same on the left and the right: walls also come mirrored. */
  sided?: boolean
}

export interface Shape {
  readonly spec: ShapeSpec
  /** Screen angle of each part, see PART_COUNT. */
  readonly angles: Float32Array
  /** How much each part counts for the fit; 0 = free. */
  readonly weights: Float32Array
}

const DEG = Math.PI / 180
const ARM_WEIGHTS = [1, 0.7]
const LEG_WEIGHTS = [0.8, 0.5]
const TORSO_WEIGHT = 0.6
const STANDING: Legs = [8, 0, 8, 0]
const SQUAT: Legs = [55, -20, 55, -20]

const SPECS: readonly ShapeSpec[] = [
  // Tier 1: arms only, the same on both sides, for the smallest kids
  { tier: 1, name: 'shape.rocket', say: 'Rocket! Arms up high!', color: '#FF6B6B', arms: [170, 175, 170, 175] },
  { tier: 1, name: 'shape.airplane', say: 'Airplane! Arms out wide!', color: '#4FB6F0', arms: [90, 90, 90, 90] },
  { tier: 1, name: 'shape.hooray', say: 'Hooray! Arms up in a V!', color: '#FFB020', arms: [135, 140, 135, 140] },
  { tier: 1, name: 'shape.handUp', say: 'Put one hand up!', color: '#3DCB8C', arms: [170, 175, 12, 12], sided: true },
  // Tier 2: bent arms, a lean, the legs
  { tier: 2, name: 'shape.muscles', say: 'Show your muscles!', color: '#FF8A3D', arms: [90, 175, 90, 175] },
  { tier: 2, name: 'shape.bunny', say: 'Bunny ears! Hands on your head!', color: '#E26BD8', arms: [140, -130, 140, -130] },
  { tier: 2, name: 'shape.star', say: 'Star! Arms and legs out!', color: '#FFC93D', arms: [135, 140, 135, 140], legs: [25, 25, 25, 25] },
  { tier: 2, name: 'shape.teapot', say: 'I am a little teapot!', color: '#20C3B0', arms: [45, -45, 105, 135], sided: true },
  { tier: 2, name: 'shape.planeTurn', say: 'Airplane, turn! Lean over!', color: '#47B8E0', arms: [70, 70, 110, 110], lean: -20, sided: true },
  // Tier 3: one leg up, a stretch, a squat
  { tier: 3, name: 'shape.flamingo', say: 'Flamingo! One leg up!', color: '#FF7EB6', arms: [90, 95, 90, 95], legs: [60, 10, 8, 0], sided: true },
  { tier: 3, name: 'shape.superhero', say: 'Superhero! One fist up!', color: '#3D7BFF', arms: [45, -45, 170, 175], sided: true },
  { tier: 3, name: 'shape.stretch', say: 'Big side stretch!', color: '#2EC4E8', arms: [10, 10, 170, -150], lean: -15, sided: true },
  { tier: 3, name: 'shape.frog', say: 'Frog! Squat down low!', color: '#7BCB3D', arms: [90, 90, 90, 90], legs: SQUAT }
]

/**
 * The angles and weights of a spec, flipped left to right when `mirror` is set. `seated`: only
 * the arms count; the lean of the torso is free too, since it is measured from the hips, which
 * a chair or a table may hide.
 */
function build(spec: ShapeSpec, mirror: boolean, seated: boolean): Shape {
  const angles = new Float32Array(PART_COUNT)
  const weights = new Float32Array(PART_COUNT)
  const { arms } = spec
  const l = spec.legs ?? STANDING
  // The left side is on the left of the screen: outward is the negative screen direction
  const out = [-arms[0], -arms[1], arms[2], arms[3], -l[0], -l[1], l[2], l[3]]
  for (let i = 0; i < 8; i++) angles[i] = out[i] * DEG
  angles[TORSO] = Math.PI - (spec.lean ?? 0) * DEG
  weights[L_UPPER] = weights[R_UPPER] = ARM_WEIGHTS[0]
  weights[L_FORE] = weights[R_FORE] = ARM_WEIGHTS[1]
  if (spec.legs && !seated) {
    weights[L_THIGH] = weights[R_THIGH] = LEG_WEIGHTS[0]
    weights[L_SHIN] = weights[R_SHIN] = LEG_WEIGHTS[1]
  }
  if (spec.lean !== undefined && !seated) weights[TORSO] = TORSO_WEIGHT
  if (mirror) {
    for (const [a, b] of [[L_UPPER, R_UPPER], [L_FORE, R_FORE], [L_THIGH, R_THIGH], [L_SHIN, R_SHIN]]) {
      const angle = angles[a]
      angles[a] = -angles[b]
      angles[b] = -angle
      const weight = weights[a]
      weights[a] = weights[b]
      weights[b] = weight
    }
    angles[TORSO] = -angles[TORSO]
  }
  return { spec, angles, weights }
}

/**
 * The shapes of one round, with `counts` walls of tier 1, 2 and 3: easy first, harder at the end.
 * No shape twice, and the first wall is always Rocket or Airplane (the first two specs).
 * `seated` (the kids play sitting down): no shapes with the legs, and only the arms count. Tier 3
 * then has only two shapes, so a tier that runs out takes the shapes of the highest tier left.
 */
export function planRound(counts: readonly [number, number, number], seated = false, random: () => number = Math.random): Shape[] {
  const tiers = counts.flatMap((n, t) => Array<number>(n).fill(t + 1))
  const left = seated ? SPECS.filter((s) => !s.legs) : SPECS.slice()
  return tiers.map((tier, i) => {
    let pool = left.filter((s) => s.tier === tier)
    if (pool.length === 0) {
      const highest = Math.max(...left.map((s) => s.tier))
      pool = left.filter((s) => s.tier === highest)
    }
    const spec = pool[Math.floor(random() * (i === 0 ? 2 : pool.length))]
    left.splice(left.indexOf(spec), 1)
    return build(spec, spec.sided === true && random() < 0.5, seated)
  })
}
