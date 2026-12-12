import type { Detection } from '@mediapipe/tasks-vision'
import { LM, type Landmark } from './PoseDetector'

/**
 * The parts of the face model (pose/FaceDetector) that need no browser, so `node --test` can
 * test them: where to cut the head out of the picture, and which face in the cut is the
 * person's own. A later face model (for example the MediaPipe Face Landmarker) can use the
 * same head cut.
 */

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
    points: best.keypoints.map((p) => ({
      x: 1 - (crop.x + p.x * crop.size) / width,
      y: (crop.y + p.y * crop.size) / height
    }))
  }
}
