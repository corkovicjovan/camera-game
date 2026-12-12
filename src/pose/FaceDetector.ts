import type { FaceDetector as FaceModel } from '@mediapipe/tasks-vision'
import { getVisionFileset, loadVisionTasks } from '../vision/fileset'
import { faceInCrop, headCrop, type FaceFinder, type TrackedFace } from './faces'
import type { TrackedPerson } from './PoseDetector'

/**
 * BlazeFace short range, version 1, like the other models, so a new model release cannot
 * change the games. The game serves the model itself (public/models, scripts/models.mjs,
 * PRIVACY.md). It is made for faces near a selfie camera, so the detector cuts each head out
 * of the picture first (faces.ts `headCrop`): then a kid 1 to 2 m away has a big face too.
 */
const MODEL_FILE = 'models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'
/** The head cut is drawn this many pixels wide; the model scales it to its 128 px input. */
const CROP_PX = 192
/** The model's default (0.5): a face partly behind the fingers often scores lower and does not count. */
const MIN_SCORE = 0.5

/**
 * MediaPipe FaceDetector: where the face of each person is. It looks only in the head of each
 * person the pose model found, so a face always belongs to a person, and a person who walks
 * out has no face. It loads only when a game that needs faces starts (ModeInfo.faces), so the
 * other games do not download or run it. The faces stay in memory for one frame; nothing is
 * saved or sent (PRIVACY.md).
 */
export class FaceDetector implements FaceFinder {
  private model: FaceModel | null = null
  private loading: Promise<void> | null = null
  private crop: CanvasRenderingContext2D | null = null
  /** 'GPU', 'CPU' when the GPU could not start, '-' before the model loads. */
  delegate: 'GPU' | 'CPU' | '-' = '-'

  /** Loads the model once; later calls wait for the same load. A failed load can be tried again. */
  load(): Promise<void> {
    this.loading ??= this.create().catch((error: unknown) => {
      this.loading = null
      throw error
    })
    return this.loading
  }

  private async create(): Promise<void> {
    const [{ FaceDetector: Model }, fileset] = await Promise.all([loadVisionTasks(), getVisionFileset()])
    const create = (delegate: 'GPU' | 'CPU') => Model.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: import.meta.env.BASE_URL + MODEL_FILE, delegate },
      // One run per head cut, several per camera frame, so each run stands alone
      runningMode: 'IMAGE',
      minDetectionConfidence: MIN_SCORE
    })
    try {
      this.model = await create('GPU')
      this.delegate = 'GPU'
    } catch (error) {
      console.warn('Faces on GPU failed, using CPU', error)
      this.model = await create('CPU')
      this.delegate = 'CPU'
    }
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = CROP_PX
    this.crop = canvas.getContext('2d', { alpha: false })
    // One run on an empty picture, so the first real frame does not stall (see PoseDetector)
    this.model.detect(canvas)
  }

  /**
   * The faces of these people in the picture that the pose model got (the view cut out of
   * the video): one face at most per person, none before the model loads.
   */
  detect(image: HTMLVideoElement | HTMLCanvasElement, people: readonly TrackedPerson[]): TrackedFace[] {
    const faces: TrackedFace[] = []
    const { model, crop } = this
    if (!model || !crop) return faces
    const width = image instanceof HTMLVideoElement ? image.videoWidth : image.width
    const height = image instanceof HTMLVideoElement ? image.videoHeight : image.height
    for (const person of people) {
      if (person.id === undefined) continue
      // The points of this frame: the smoothed ones lag behind a moving head
      const head = headCrop(person.rawLandmarks ?? person.landmarks, width, height)
      if (!head) continue
      crop.drawImage(image, head.x, head.y, head.size, head.size, 0, 0, CROP_PX, CROP_PX)
      const face = faceInCrop(model.detect(crop.canvas).detections, head, CROP_PX, width, height, person.id)
      if (face) faces.push(face)
    }
    return faces
  }

  destroy(): void {
    this.model?.close()
    this.model = null
    this.crop = null
    this.loading = null
  }
}
