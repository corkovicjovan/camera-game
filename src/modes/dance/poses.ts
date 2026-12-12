/**
 * The dance moves and the song routines.
 *
 * A pose is a direction for each body part (see pose/poseMatch). Directions are screen angles
 * in radians: 0 points down, +PI/2 points to the right of the screen, PI points up. The view is
 * mirrored, so the player's left arm is on the left of the screen, just like the dancer.
 */

import { L_FORE, L_SHIN, L_THIGH, L_UPPER, PART_COUNT, R_FORE, R_SHIN, R_THIGH, R_UPPER, TORSO } from '../../pose/poseMatch'
import { atLevel, type Level } from '../../game/level'
import { LEVELS, type Tuning } from './levels'
import type { PoseKey } from './text'

export interface DancePose {
  id: string
  /** Key of the move name in text.ts. */
  label: PoseKey
  color: string
  /** Screen angle of each part, see PART_COUNT. */
  angles: Float32Array
  /** How much each segment counts for the match; 0 = free. */
  weights: Float32Array
  /** True when the legs count; else the legs are free and drawn standing. */
  legs: boolean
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

function pose(id: string, label: PoseKey, color: string, arms: Arms, legs?: Legs, lean?: number): DancePose {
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
  return { id, label, color, angles, weights, legs: legs !== undefined }
}

/**
 * The weights for a kid who plays sitting down: the arms only. The legs are free, and so is the
 * lean of the torso, since it is measured from the hips, which a chair or a table may hide.
 */
export const SEATED_WEIGHTS = new Float32Array(PART_COUNT)
SEATED_WEIGHTS[L_UPPER] = SEATED_WEIGHTS[R_UPPER] = ARM_WEIGHTS[0]
SEATED_WEIGHTS[L_FORE] = SEATED_WEIGHTS[R_FORE] = ARM_WEIGHTS[1]

/** The dancer between moves. Not scored. */
export const REST = pose('rest', 'pose.rest', '#8E7CFF', [18, 22, 18, 22])

export const POSES: Record<string, DancePose> = {}
for (const p of [
  pose('hands-up', 'pose.handsUp', '#FF5D8F', [170, 175, 170, 175]),
  pose('t-pose', 'pose.tPose', '#4FA3FF', [90, 90, 90, 90]),
  pose('star', 'pose.star', '#FFB020', [135, 140, 135, 140], [25, 25, 25, 25]),
  pose('reach-l', 'pose.reachUp', '#3DCB8C', [170, 175, 15, 15]),
  pose('reach-r', 'pose.reachUp', '#3DCB8C', [15, 15, 170, 175]),
  pose('airplane-l', 'pose.airplane', '#47B8E0', [70, 70, 110, 110], undefined, -20),
  pose('airplane-r', 'pose.airplane', '#47B8E0', [110, 110, 70, 70], undefined, 20),
  pose('flamingo-l', 'pose.flamingo', '#FF7EB6', [90, 95, 90, 95], [60, 10, 8, 0]),
  pose('flamingo-r', 'pose.flamingo', '#FF7EB6', [90, 95, 90, 95], [8, 0, 60, 10]),
  pose('robot', 'pose.robot', '#7C8CA8', [20, 95, 20, 95]),
  pose('muscles', 'pose.muscles', '#FF8A3D', [90, 175, 90, 175]),
  pose('disco-l', 'pose.disco', '#B57BFF', [150, 155, -25, -30]),
  pose('disco-r', 'pose.disco', '#B57BFF', [-25, -30, 150, 155]),
  pose('squat', 'pose.squat', '#20C3B0', [90, 90, 90, 90], SQUAT),
  pose('rocket', 'pose.rocket', '#FF5A5F', [170, 175, 170, 175], SQUAT),
  pose('head', 'pose.head', '#E26BD8', [140, -130, 140, -130]),
  pose('hips', 'pose.hips', '#F2A93B', [45, -45, 45, -45]),
  pose('hero', 'pose.hero', '#3D7BFF', [45, -45, 170, 175]),
  pose('stretch-l', 'pose.stretch', '#2EC4E8', [10, 10, 170, -150], undefined, -15),
  pose('stretch-r', 'pose.stretch', '#2EC4E8', [170, -150, 10, 10], undefined, 15)
]) POSES[p.id] = p

/** One move in the song. Times are in beats from the first beat of the music. */
export interface Note {
  pose: DancePose
  beat: number
  /** Beats to keep the pose after the hit; 0 = just hit it. */
  hold: number
}

/** [pose id, beats from the end of the move before, hold beats]. */
type Step = [string, number, number]

const FIRST_BEAT = 8
/** Beats of music after the last move before the round ends. */
export const OUTRO_BEATS = 4

/** Gets faster: one move every 4 beats, then holds, then every 2 beats, then a mixed finale. */
const CLASSIC: Step[] = [
  // Warm up: arms only, every 4 beats
  ['hands-up', 0, 0], ['t-pose', 4, 0], ['reach-l', 4, 0], ['reach-r', 4, 0],
  ['muscles', 4, 0], ['hips', 4, 0], ['hands-up', 4, 0], ['star', 4, 0],
  // Hold it: legs and balance, 2 beat holds
  ['squat', 4, 2], ['airplane-l', 2, 2], ['airplane-r', 2, 2],
  ['flamingo-l', 2, 2], ['flamingo-r', 2, 2], ['rocket', 2, 2],
  // Faster: every 2 beats
  ['disco-r', 2, 0], ['disco-l', 2, 0], ['disco-r', 2, 0], ['disco-l', 2, 0],
  ['robot', 2, 0], ['t-pose', 2, 0], ['robot', 2, 0], ['hands-up', 2, 0],
  ['head', 2, 0], ['hips', 2, 0], ['head', 2, 0], ['hero', 2, 0],
  ['stretch-l', 2, 0], ['stretch-r', 2, 0], ['star', 2, 0], ['t-pose', 2, 0],
  // Finale: mixed speeds and holds
  ['squat', 2, 1], ['hands-up', 2, 0], ['airplane-l', 2, 1], ['airplane-r', 2, 1],
  ['flamingo-l', 2, 1], ['flamingo-r', 2, 1], ['muscles', 2, 0], ['disco-r', 2, 0],
  ['disco-l', 2, 0], ['star', 2, 4]
]

/** Arm moves for the warm-up and the fast part: no legs, so a quick change is easy. */
const ARM_MOVES = ['hands-up', 't-pose', 'reach-l', 'reach-r', 'muscles', 'hips', 'robot', 'head', 'hero',
  'disco-l', 'disco-r', 'stretch-l', 'stretch-r']
/** Balance and leg moves to hold. */
const HOLD_MOVES = ['squat', 'airplane-l', 'airplane-r', 'flamingo-l', 'flamingo-r', 'rocket']
/** Moves that are fast enough to hit every 2 beats. */
const FAST_MOVES = [...ARM_MOVES, 'star']
/** Sitting down: arm moves to hold in place of the balance moves, and no star jump. */
const SEATED_HOLD_MOVES = ['airplane-l', 'airplane-r', 't-pose', 'hands-up', 'muscles', 'hero']
const SEATED_FAST_MOVES = ARM_MOVES

/**
 * A new routine in the same four parts as the classic one, so the curve stays the same:
 * a warm-up with arm moves every 4 beats, 2-beat holds of balance moves, arm moves every
 * 2 beats, and a finale that mixes both. A left move is often followed by its right twin.
 * The age preset sets the moves per part: Little has only the arm warm-up.
 */
function randomSteps(random: () => number, tuning: Tuning, seated: boolean): Step[] {
  const holdMoves = seated ? SEATED_HOLD_MOVES : HOLD_MOVES
  const fastMoves = seated ? SEATED_FAST_MOVES : FAST_MOVES
  const steps: Step[] = []
  const pick = (pool: readonly string[]): string => {
    const last = steps[steps.length - 1]?.[0]
    const before = steps[steps.length - 2]?.[0]
    // Twin moves (reach-l, reach-r) make a nice pair on the beat, but only one pair, not a chain
    if (last && /-[lr]$/.test(last) && random() < 0.5) {
      const twin = last.slice(0, -1) + (last.endsWith('l') ? 'r' : 'l')
      if (twin !== before && pool.includes(twin)) return twin
    }
    // Else none of the last two moves again
    let id: string
    do id = pool[Math.floor(random() * pool.length)]
    while (id === last || id === before)
    return id
  }
  const part = (count: number, pool: readonly string[], firstGap: number, gap: number, hold: (id: string) => number) => {
    for (let i = 0; i < count; i++) {
      const id = pick(pool)
      steps.push([id, i === 0 ? firstGap : gap, hold(id)])
    }
  }
  part(tuning.warmUpMoves, ARM_MOVES, 0, 4, () => 0)
  part(tuning.holdMoves, holdMoves, 4, 2, () => tuning.holdBeats)
  part(tuning.fastMoves, fastMoves, 2, 2, () => 0)
  // A move in both pools (t-pose when seated) is a quick one here
  part(tuning.finaleMoves, [...new Set([...fastMoves, ...holdMoves])], 2, 2, (id) => (holdMoves.includes(id) && !fastMoves.includes(id) ? 1 : 0))
  // End on a long hold, as the classic routine does
  steps[steps.length - 1][2] = 4
  return steps
}

/** The moves of one round, and a key that tells two routines apart. */
export interface Routine {
  /** 'classic' for the fixed routine; 'mix' for a new random one. */
  name: 'classic' | 'mix'
  notes: Note[]
  /** The move ids in order. */
  key: string
}

/**
 * The moves of one round at the age preset `level`, in order: the classic routine now and
 * then (see classicChance in levels.ts), else a new mix. The classic one never plays twice in
 * a row, so each round is different from the one before. `seated` (the kid plays sitting
 * down): always a mix, of moves that need no legs.
 */
export function buildRoutine(previous: Routine | undefined, level: Level, seated = false, random: () => number = Math.random): Routine {
  const tuning = atLevel(LEVELS, level)
  const classic = !seated && previous?.name !== 'classic' && random() < tuning.classicChance
  const notes: Note[] = []
  let beat = FIRST_BEAT
  for (const [id, gap, hold] of classic ? CLASSIC : randomSteps(random, tuning, seated)) {
    if (notes.length > 0) beat += gap
    notes.push({ pose: POSES[id], beat, hold })
    beat += hold
  }
  return { name: classic ? 'classic' : 'mix', notes, key: notes.map((n) => n.pose.id).join(' ') }
}
