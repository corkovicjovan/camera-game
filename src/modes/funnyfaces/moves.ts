import { PUFF, type FaceMove } from '../../pose/expressions'

/**
 * The faces of Funny Faces. Only moves that the blendshapes of the Face Landmarker can tell
 * (pose/expressions): the model has no score for a tongue, so "stick out your tongue" is not here.
 */
export type MoveId = 'mouth' | 'smile' | 'puff' | 'eyes' | 'brows' | 'surprise'

export const MOVES: Readonly<Record<MoveId, FaceMove>> = {
  mouth: [{ shapes: ['jawOpen'], join: 'mean' }],
  smile: [{ shapes: ['mouthSmileLeft', 'mouthSmileRight'], join: 'mean' }],
  puff: PUFF,
  eyes: [{ shapes: ['eyeBlinkLeft', 'eyeBlinkRight'], join: 'min' }],
  brows: [{ shapes: ['browInnerUp'], join: 'mean' }],
  // Mouth open and eyebrows up together: Hard only
  surprise: [{ shapes: ['jawOpen'], join: 'mean' }, { shapes: ['browInnerUp'], join: 'mean' }]
}

/** The faces of Easy and Normal; Hard adds the surprised face (levels.ts `surprise`). */
export const EASY_MOVES: readonly MoveId[] = ['mouth', 'smile', 'puff', 'eyes', 'brows']

/** What the voice says to ask for each face (scripts/voice/lines.tsv). */
export const ASK: Readonly<Record<MoveId, string>> = {
  mouth: 'Open your mouth wide!',
  smile: 'Show me a big smile!',
  puff: 'Puff up your cheeks!',
  eyes: 'Close your eyes!',
  brows: 'Raise your eyebrows!',
  surprise: 'Make a surprised face!'
}
