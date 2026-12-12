/**
 * Face expressions from the blendshape scores of the Face Landmarker (`TrackedFace.blendshapes`,
 * pose/FaceLandmarker): one table of how much each score must rise to count, the neutral face
 * of each kid, and the face moves that the games ask for. No browser API, so `node --test` can
 * test it (scripts/funnyfaces.test.mjs). The scores stay in memory (PRIVACY.md).
 */

/** The blendshapes that the games read, by their MediaPipe names. */
export type Blendshape =
  | 'jawOpen'
  | 'mouthSmileLeft'
  | 'mouthSmileRight'
  | 'cheekPuff'
  | 'mouthPucker'
  | 'eyeBlinkLeft'
  | 'eyeBlinkRight'
  | 'browInnerUp'

/**
 * How far each score must rise above the kid's neutral face to count, 0-1. The one table of
 * thresholds for all face games. `cheekPuff` is weak in the model (a full puff often scores
 * only 0.2 to 0.4), so it needs only a small rise.
 */
export const RISE: Readonly<Record<Blendshape, number>> = {
  jawOpen: 0.3,
  mouthSmileLeft: 0.35,
  mouthSmileRight: 0.35,
  cheekPuff: 0.12,
  mouthPucker: 0.35,
  eyeBlinkLeft: 0.35,
  eyeBlinkRight: 0.35,
  browInnerUp: 0.25
}

/** A score never needs more than this to count, also on a face with a high neutral score. */
export const MAX_ON = 0.9
/**
 * The neutral score of a blendshape is at most this. Glasses or hair over the eyes can make
 * `eyeBlink` high on a calm face; a kid who smiles all through the calm face still can smile.
 */
export const MAX_NEUTRAL = 0.5
/** The calm face counts with at least this many faces, about half a second of frames. */
export const MIN_NEUTRAL_SAMPLES = 10
/**
 * The neutral score is this low part of the scores of the calm face (0.25: a quarter of the
 * frames score lower), so a blink or a giggle during the calm face does not count.
 */
const NEUTRAL_QUANTILE = 0.25

/**
 * One part of a face move: some blendshapes, each one 0 at the neutral face and 1 at its
 * threshold, joined by 'mean' (a smile: both sides together), 'min' (closed eyes: both eyes)
 * or 'max' (a puff: the cheeks, or the lips that blow).
 */
export interface FacePart {
  readonly shapes: readonly Blendshape[]
  readonly join: 'mean' | 'min' | 'max'
}

/** A face move: it counts when each of its parts reaches 1. */
export type FaceMove = readonly FacePart[]

/**
 * Puff the cheeks: the cheeks, or the lips pushed out to blow. Kids often blow with round lips,
 * and the model scores the lips more surely than the cheeks. Funny Faces and Space Flap: Puff.
 */
export const PUFF: FaceMove = [{ shapes: ['cheekPuff', 'mouthPucker'], join: 'max' }]

const SHAPES = Object.keys(RISE) as Blendshape[]

/**
 * The neutral face of one kid: the calm face at the start of a game, so a kid with glasses,
 * hair over the face or a face that the model reads a little off still plays. Before the calm
 * face (or with too few frames of it), each neutral score is 0 and the thresholds are the table.
 */
export class NeutralFace {
  /** The neutral score of each blendshape. */
  readonly base = {} as Record<Blendshape, number>
  private readonly samples = {} as Record<Blendshape, number[]>
  private count = 0

  constructor() {
    for (const name of SHAPES) this.samples[name] = []
    this.reset()
  }

  /** Forgets the calm face: back to the table. */
  reset(): void {
    for (const name of SHAPES) {
      this.base[name] = 0
      this.samples[name].length = 0
    }
    this.count = 0
  }

  /** One frame of the calm face. */
  add(scores: Readonly<Record<string, number>>): void {
    for (const name of SHAPES) this.samples[name].push(scores[name] ?? 0)
    this.count++
  }

  /** Ends the calm face: false (and the table stays) when it had too few frames. */
  finish(): boolean {
    if (this.count < MIN_NEUTRAL_SAMPLES) {
      this.reset()
      return false
    }
    for (const name of SHAPES) {
      const sorted = this.samples[name].sort((a, b) => a - b)
      this.base[name] = Math.min(MAX_NEUTRAL, sorted[Math.floor((sorted.length - 1) * NEUTRAL_QUANTILE)])
      this.samples[name].length = 0
    }
    this.count = 0
    return true
  }

  /** The score at which a blendshape counts for this kid. */
  threshold(name: Blendshape): number {
    return Math.min(MAX_ON, this.base[name] + RISE[name])
  }

  /** How far one blendshape goes from the neutral face (0) to its threshold (1); more is past it. */
  level(name: Blendshape, scores: Readonly<Record<string, number>>): number {
    const base = this.base[name]
    return ((scores[name] ?? 0) - base) / (this.threshold(name) - base)
  }

  /** How far the face goes toward the move: the lowest of its parts; it counts at 1. */
  moveLevel(move: FaceMove, scores: Readonly<Record<string, number>>): number {
    let lowest = Infinity
    for (const part of move) {
      const levels = part.shapes.map((name) => this.level(name, scores))
      const value = part.join === 'min' ? Math.min(...levels)
        : part.join === 'max' ? Math.max(...levels)
          : levels.reduce((sum, v) => sum + v, 0) / levels.length
      lowest = Math.min(lowest, value)
    }
    return lowest
  }
}
