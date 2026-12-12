import type { ImageSegmenter } from '@mediapipe/tasks-vision'
import { createTask, getVisionFileset, loadVisionTasks, type Delegate } from '../vision/fileset'
import type { VisionImage } from '../vision/image'
import { CLOTHES_MODEL } from './clothes'
import type { CategoryMask } from './clothesSplit'

/**
 * MediaPipe ImageSegmenter with the Selfie Multiclass model (CLOTHES_MODEL), for "Paint my
 * shirt" and "Team shirts" (segmentation/clothes): per pixel one of background, hair, body
 * skin, face skin, clothes and others (SELFIE_CLASSES). It is
 * slow (about 70 ms on the GPU of a Pixel 6, 220 ms on a CPU), so the vision loop runs it
 * rarely (ClothesRate). It loads only when a game needs it (VisionNeeds.clothes). The mask
 * stays in memory; nothing is saved or sent (PRIVACY.md).
 */
export class ClothesSegmenter {
  private model: ImageSegmenter | null = null
  private loading: Promise<void> | null = null
  /** The copy of the last category mask; the next run writes over it. */
  private values = new Uint8Array(0)
  /** 'GPU' or 'CPU' once loaded, '-' before. */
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
    const [{ ImageSegmenter: Model }, fileset] = await Promise.all([loadVisionTasks(), getVisionFileset()])
    const { task, delegate } = await createTask((delegate) => Model.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: import.meta.env.BASE_URL + CLOTHES_MODEL, delegate },
      runningMode: 'IMAGE',
      outputConfidenceMasks: false,
      outputCategoryMask: true
    }), 'Clothes') // i18n-ignore: the model name in the console
    this.model = task
    this.delegate = delegate
  }

  /**
   * The classes of this picture, or null before the model loaded. The values are valid until
   * the next call.
   */
  segment(image: VisionImage): CategoryMask | null {
    if (!this.model) return null
    // The returning form, as for the pose model: on the GPU delegate it reads the mask back
    const result = this.model.segment(image)
    try {
      const mask = result.categoryMask
      if (!mask) return null
      const { width, height } = mask
      if (this.values.length !== width * height) this.values = new Uint8Array(width * height)
      this.values.set(mask.getAsUint8Array())
      return { width, height, values: this.values }
    } finally {
      result.close()
    }
  }

  /** Forgets the copy of the last mask, when the camera closes (PRIVACY.md). */
  forget(): void {
    this.values = new Uint8Array(0)
  }

  destroy(): void {
    this.model?.close()
    this.model = null
    this.loading = null
  }
}
