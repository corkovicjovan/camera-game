import type { ObjectDetector as ObjectModel } from '@mediapipe/tasks-vision'
import { createTask, getVisionFileset, loadVisionTasks, type Delegate } from '../vision/fileset'
import { imageSize, makeCanvas, type VisionImage } from '../vision/image'
import { OBJECT_LABELS, objectsFromDetections, type SeenObject } from './objects'

/**
 * EfficientDet-Lite0, int8, version 1, like the other models, so a new model release cannot
 * change the games. The game serves the model itself (public/models, scripts/models.mjs,
 * PRIVACY.md). It knows the 80 COCO labels; the game asks it for OBJECT_LABELS only.
 */
const MODEL_FILE = 'models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite'
/**
 * The model drops things under this score. The games set their own, higher cut per level; this
 * one only keeps the list short. A hand around a cup lowers its score.
 */
const MIN_SCORE = 0.25
/** At most this many things per frame. */
const MAX_RESULTS = 5

/**
 * MediaPipe ObjectDetector: which everyday things are in the picture, and where. It loads only
 * when a game that needs it starts (ModeInfo.objects), so the other games do not download or
 * run it. The vision loop runs it on every OBJECT_EVERY-th camera frame (vision/VisionLoop),
 * because a kid who holds a thing up holds it still for a while. The boxes stay in memory for
 * one frame; nothing is saved or sent (PRIVACY.md).
 */
export class ObjectDetector {
  private model: ObjectModel | null = null
  private loading: Promise<void> | null = null
  /** 'GPU', 'CPU' when the GPU could not start, '-' before the model loads. */
  delegate: Delegate | '-' = '-'

  /** Loads the model once; later calls wait for the same load. A failed load can be tried again. */
  load(): Promise<void> {
    this.loading ??= this.create().catch((error: unknown) => {
      this.loading = null
      throw error
    })
    return this.loading
  }

  private async create(): Promise<void> {
    const [{ ObjectDetector: Model }, fileset] = await Promise.all([loadVisionTasks(), getVisionFileset()])
    const { task, delegate } = await createTask((delegate) => Model.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: import.meta.env.BASE_URL + MODEL_FILE, delegate },
      // Not every frame runs it, so each run stands alone
      runningMode: 'IMAGE',
      scoreThreshold: MIN_SCORE,
      maxResults: MAX_RESULTS,
      categoryAllowlist: [...OBJECT_LABELS]
    }), 'Objects') // i18n-ignore: a name for the console
    this.model = task
    this.delegate = delegate
    // One run on an empty picture, so the first real frame does not stall (see PoseDetector)
    this.model.detect(makeCanvas(64, 64))
  }

  /** The things in the picture (the view cut out of the video); none before the model loads. */
  detect(image: VisionImage): SeenObject[] {
    if (!this.model) return []
    const { width, height } = imageSize(image)
    return objectsFromDetections(this.model.detect(image).detections, width, height)
  }

  destroy(): void {
    this.model?.close()
    this.model = null
    this.loading = null
  }
}
