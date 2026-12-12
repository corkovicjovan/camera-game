import type { Detection } from '@mediapipe/tasks-vision'
import type { Delegate } from '../vision/fileset'
import type { VisionImage } from '../vision/image'
import { LM, type Landmark, type TrackedPerson } from './PoseDetector'

/**
 * The parts of the face models (pose/FaceDetector, pose/FaceLandmarker) that need no browser,
 * so `node --test` can test them: where to cut the head out of the picture, and which face in
 * the cut is the person's own. Both models use the same head cut.
 */

/**
 * A face model that the vision loop runs on the heads of the people the pose model found:
 * pose/FaceDetector (where the face is) or pose/FaceLandmarker (also the expression). Each
 * loads with its code, only for the games that need it (ModeInfo.faces).
 */
export interface FaceFinder {
  /** 'GPU', 'CPU' when the GPU could not start, '-' before the model loads. */
  readonly delegate: Delegate | '-'
  /** Loads the model once; later calls wait for the same load. */
  load(): Promise<void>
  /** The faces of these people in the picture that the pose model got, one at most per person. */
  detect(image: VisionImage, people: readonly TrackedPerson[]): TrackedFace[]
  destroy(): void
}

/** The face models: 'boxes' is pose/FaceDetector, 'expressions' is pose/FaceLandmarker. */
export type FaceKind = 'boxes' | 'expressions'

/**
 * The 6 face points of BlazeFace, in its order. "right" is the person's own right side, as in
 * LM; because the view is mirrored, it is on the right of the screen when the person faces it.
 */
export const FACE_POINT = {
  rightEye: 0,
  leftEye: 1,
  nose: 2,
  mouth: 3,
  rightEar: 4,
  leftEar: 5
} as const

/**
 * The face of one person, in the same mirrored, normalized view coordinates as the body
 * landmarks. It lives for one frame and stays in memory only (PRIVACY.md).
 */
export interface TrackedFace {
  /** TrackedPerson.id of the person whose head the face is on. */
  personId: number
  /** The box around the face: left and top edge, width and height, 0-1 of the view. */
  box: { x: number; y: number; width: number; height: number }
  /** 0-1, how sure the model is that this is a face. */
  score: number
  /** The face points, see FACE_POINT. */
  points: readonly { x: number; y: number }[]
  /**
   * The expression scores of the Face Landmarker, 0-1 each, by blendshape name (for example
   * `jawOpen`, `cheekPuff`, `eyeBlinkLeft`; see pose/expressions). Only in games that read
   * expressions (`ModeInfo.faces: 'expressions'`). Memory only, like the rest of the face.
   */
  blendshapes?: Readonly<Record<string, number>>
}

/** A square part of the picture, in pixels of the picture, not mirrored. */
export interface HeadCrop {
  x: number
  y: number
  size: number
}

/** The head is about this part of the shoulder width; used when the ears are hard to see. */
const HEAD_PER_SHOULDER = 0.5
/**
 * The side of the cut, in head widths. BlazeFace short range is made for faces that fill a
 * good part of a selfie; with 3 head widths the face fills about a third of the cut, and the
 * hands in front of the face still fit in.
 */
const CROP_HEADS = 3
/** The smallest cut, in pixels of the picture: a very small cut is only noise to the model. */
const MIN_CROP_PX = 48

/**
 * The square around the head of a person, from the body landmarks (mirrored, 0-1 of the
 * picture): around the nose, as big as CROP_HEADS head widths, inside the picture. Null when
 * the nose is out of the picture, so a person who walks out has no face to look for.
 */
export function headCrop(landmarks: readonly Landmark[], width: number, height: number): HeadCrop | null {
  const nose = landmarks[LM.nose]
  if (!(nose.x >= 0 && nose.x <= 1 && nose.y >= 0 && nose.y <= 1)) return null
  const span = (a: Landmark, b: Landmark) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height)
  const ears = span(landmarks[LM.leftEar], landmarks[LM.rightEar])
  const shoulders = span(landmarks[LM.leftShoulder], landmarks[LM.rightShoulder])
  const head = Math.max(ears, shoulders * HEAD_PER_SHOULDER)
  const size = Math.min(width, height, Math.max(MIN_CROP_PX, head * CROP_HEADS))
  // The landmarks are mirrored; the picture is not
  const cx = (1 - nose.x) * width
  const cy = nose.y * height
  return {
    x: Math.min(width - size, Math.max(0, cx - size / 2)),
    y: Math.min(height - size, Math.max(0, cy - size / 2)),
    size
  }
}

/**
 * The face of the person whose head is in the cut: of the faces the model found in the cut
 * (drawn `cropPx` pixels wide), the one nearest to the middle of the cut, so the face of a
 * kid close by does not count. Its box and points go back to mirrored view coordinates of
 * the whole picture. Null when the model found no face.
 */
export function faceInCrop(
  detections: readonly Detection[],
  crop: HeadCrop,
  cropPx: number,
  width: number,
  height: number,
  personId: number
): TrackedFace | null {
  let best: Detection | null = null
  let bestDistance = Infinity
  for (const detection of detections) {
    const box = detection.boundingBox
    if (!box) continue
    const distance = Math.hypot(box.originX + box.width / 2 - cropPx / 2, box.originY + box.height / 2 - cropPx / 2)
    if (distance < bestDistance) {
      best = detection
      bestDistance = distance
    }
  }
  const box = best?.boundingBox
  if (!best || !box) return null
  const scale = crop.size / cropPx
  const left = crop.x + box.originX * scale
  return {
    personId,
    box: {
      x: 1 - (left + box.width * scale) / width,
      y: (crop.y + box.originY * scale) / height,
      width: (box.width * scale) / width,
      height: (box.height * scale) / height
    },
    score: best.categories[0]?.score ?? 0,
    // The points are 0-1 of the cut
    points: best.keypoints.map((p) => cropToView(p, crop, width, height))
  }
}

/** A point 0-1 of the head cut, in mirrored 0-1 view coordinates of the whole picture. */
function cropToView(p: { x: number; y: number }, crop: HeadCrop, width: number, height: number): { x: number; y: number } {
  return { x: 1 - (crop.x + p.x * crop.size) / width, y: (crop.y + p.y * crop.size) / height }
}

/**
 * The face mesh points of the Face Landmarker that stand for the 6 points of FACE_POINT, in
 * its order: the middle of the right and the left iris, the nose tip, the middle of the lips,
 * and the right and left edge of the face by the ears.
 */
const MESH_POINTS = [468, 473, 1, 13, 234, 454] as const
/** Points of the face mesh, with the irises. */
const MESH_COUNT = 478
/** The nose tip of the face mesh. */
const MESH_NOSE = 1
/**
 * The nose tip of the person's own face is at most this far (0-1 of the cut) from the middle of
 * the head cut; a face further out is the face of a kid close by.
 */
export const MAX_OFF_CENTER = 0.25

/**
 * The face of the person whose head is in the cut, from the Face Landmarker: `mesh` is the
 * face mesh (478 points, 0-1 of the cut), `shapes` the blendshape scores. The box is around all
 * mesh points. Null when the model found no face, or the face is not in the middle of the cut.
 */
export function faceFromMesh(
  mesh: readonly { x: number; y: number }[] | undefined,
  shapes: readonly { categoryName: string; score: number }[] | undefined,
  crop: HeadCrop,
  width: number,
  height: number,
  personId: number
): TrackedFace | null {
  if (!mesh || mesh.length < MESH_COUNT) return null
  const nose = mesh[MESH_NOSE]
  if (Math.hypot(nose.x - 0.5, nose.y - 0.5) > MAX_OFF_CENTER) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of mesh) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const blendshapes: Record<string, number> = {}
  for (const shape of shapes ?? []) blendshapes[shape.categoryName] = shape.score
  const scale = crop.size
  return {
    personId,
    box: {
      x: 1 - (crop.x + maxX * scale) / width,
      y: (crop.y + minY * scale) / height,
      width: ((maxX - minX) * scale) / width,
      height: ((maxY - minY) * scale) / height
    },
    // The Face Landmarker gives no face score: a face it found counts as sure
    score: 1,
    points: MESH_POINTS.map((k) => cropToView(mesh[k], crop, width, height)),
    blendshapes
  }
}
