import type { FaceLandmarker as FaceModel } from '@mediapipe/tasks-vision'
import { createTask, getVisionFileset, loadVisionTasks, type Delegate } from '../vision/fileset'
import { context2d, imageSize, makeCanvas, type Any2D, type VisionImage } from '../vision/image'
import { faceFromMesh, headCrop, type FaceFinder, type TrackedFace } from './faces'
import type { TrackedPerson } from './PoseDetector'

/**
 * The MediaPipe Face Landmarker, version 1, like the other models, so a new model release
 * cannot change the games. The game serves the model itself (public/models, scripts/models.mjs,
 * PRIVACY.md). Its face finder is BlazeFace short range, made for selfie distance, so the head
 * of each person is cut out of the picture first (faces.ts `headCrop`), as for pose/FaceDetector.
 */
const MODEL_FILE = 'models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
/** The head cut is drawn this many pixels wide; the face landmark model reads 256 px. */
const CROP_PX = 256
/**
 * The model runs on one head per camera frame, the people in turn: with two kids each face is
 * new every second frame, and a frame costs one run, not two. A face older than this is gone.
 */
const STALE_MS = 250
/**
 * MediaPipe FaceLandmarker with blendshapes: the face of each person the pose model found,
 * with 52 expression scores (`TrackedFace.blendshapes`, see pose/expressions). It loads only
 * when a game that reads expressions starts (`ModeInfo.faces: 'expressions'`). The faces stay
 * in memory, a few frames at most; nothing is saved or sent (PRIVACY.md).
 */
export class FaceLandmarker implements FaceFinder {
  private model: FaceModel | null = null
  private loading: Promise<void> | null = null
  private crop: Any2D | null = null
  /** The last face of each person, by TrackedPerson.id, and when the model found it. */
  private readonly last = new Map<number, { face: TrackedFace; at: number }>()
  /** Counts the runs, to pick whose head the model looks at. */
  private turn = 0
  delegate: Delegate | '-' = '-'

  /**
   * `forceCpu` (`?face=cpu` in the address) runs the model on the CPU, to compare. The
   * blendshapes can be slow on the GPU of some Android phones (mediapipe-samples issue 510).
   */
  constructor(private readonly forceCpu = false) {}

  load(): Promise<void> {
    this.loading ??= this.create().catch((error: unknown) => {
      this.loading = null
      throw error
    })
    return this.loading
  }

  private async create(): Promise<void> {
    const [{ FaceLandmarker: Model }, fileset] = await Promise.all([loadVisionTasks(), getVisionFileset()])
    const { task, delegate } = await createTask((delegate) => Model.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: import.meta.env.BASE_URL + MODEL_FILE, delegate },
      // One run per head cut, and the cut changes from person to person, so each run stands alone
      runningMode: 'IMAGE',
      numFaces: 1,
      outputFaceBlendshapes: true
    }), 'Face expressions', this.forceCpu) // i18n-ignore: a console text
    this.model = task
    this.delegate = delegate
    const canvas = makeCanvas(CROP_PX, CROP_PX)
    this.crop = context2d(canvas, { alpha: false })
    // One run on an empty picture, so the first real frame does not stall (see PoseDetector)
    this.model.detect(canvas)
  }

  /**
   * The faces of these people in the picture that the pose model got (the view cut out of the
   * video). The model looks at one head per call, the people in turn; the others keep their
   * face of an earlier call for up to STALE_MS.
   */
  detect(image: VisionImage, people: readonly TrackedPerson[]): TrackedFace[] {
    const faces: TrackedFace[] = []
    const { model, crop, last } = this
    if (!model || !crop) return faces
    const now = performance.now()
    const seen = people.filter((person) => person.id !== undefined)
    for (const id of last.keys()) {
      if (!seen.some((person) => person.id === id)) last.delete(id)
    }
    if (seen.length === 0) return faces
    const person = seen[this.turn++ % seen.length]
    const id = person.id!
    last.delete(id)
    const { width, height } = imageSize(image)
    // The points of this frame: the smoothed ones lag behind a moving head
    const head = headCrop(person.rawLandmarks ?? person.landmarks, width, height)
    if (head) {
      crop.drawImage(image, head.x, head.y, head.size, head.size, 0, 0, CROP_PX, CROP_PX)
      const result = model.detect(crop.canvas)
      const face = faceFromMesh(result.faceLandmarks[0], result.faceBlendshapes[0]?.categories, head, width, height, id)
      if (face) last.set(id, { face, at: now })
    }
    for (const { face, at } of last.values()) {
      if (now - at <= STALE_MS) faces.push(face)
    }
    return faces
  }

  destroy(): void {
    this.model?.close()
    this.model = null
    this.crop = null
    this.loading = null
    this.last.clear()
  }
}
