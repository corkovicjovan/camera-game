import type { InteractiveSegmenter } from '@mediapipe/tasks-vision'
import { createTask, getVisionFileset, loadVisionTasks, type Delegate } from '../vision/fileset'
import type { VisionImage } from '../vision/image'

/**
 * MagicTouch, version 1: the model of the MediaPipe Interactive Segmenter that works with the
 * 0.10.x API (1.x removed that API, so the pinned version stays). The game serves the model
 * itself (public/models, scripts/models.mjs, PRIVACY.md).
 */
const MODEL_FILE = 'models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite'

/** The cut of one toy: per pixel of the picture, row by row, how sure the model is that it is the toy, 0-1. */
export interface ToyMask {
  width: number
  height: number
  confidence: Float32Array
}

/**
 * MediaPipe InteractiveSegmenter for Toy Hero (src/modes/toyhero): it cuts out the thing at
 * one point of the picture. It runs once per toy on one camera picture, not on every frame,
 * so it takes 0.2 to 0.6 s behind a "Hold still" count. It loads only when Toy Hero starts
 * (ModeInfo.toy). The mask stays in memory; nothing is saved or sent (PRIVACY.md).
 */
export class ToySegmenter {
  private model: InteractiveSegmenter | null = null
  private loading: Promise<void> | null = null
  /** 'CPU' once loaded, '-' before. */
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
    const [{ InteractiveSegmenter: Model }, fileset] = await Promise.all([loadVisionTasks(), getVisionFileset()])
    // The CPU: Google measures 208 ms on the CPU and 581 ms on the GPU of a Pixel 10 for one
    // cut, and the mask comes back without a GPU read
    const { task, delegate } = await createTask((delegate) => Model.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: import.meta.env.BASE_URL + MODEL_FILE, delegate },
      outputConfidenceMasks: true,
      outputCategoryMask: false
    }), 'Toy', true)
    this.model = task
    this.delegate = delegate
  }

  /**
   * The mask of the thing at (x, y) of the picture (normalized, not mirrored). Of the masks
   * the model gives, the one that is surest at the point: the point is on the toy. Null when
   * no mask is sure there.
   */
  async cut(image: VisionImage, x: number, y: number): Promise<ToyMask | null> {
    await this.load()
    let found: ToyMask | null = null
    let best = 0.5
    this.model?.segment(image, { keypoint: { x, y } }, (result) => {
      // The masks are valid only during this call: copy the one that is kept
      for (const mask of result.confidenceMasks ?? []) {
        const values = mask.getAsFloat32Array()
        const at = values[Math.min(mask.height - 1, Math.floor(y * mask.height)) * mask.width + Math.min(mask.width - 1, Math.floor(x * mask.width))]
        if (at <= best) continue
        best = at
        found = { width: mask.width, height: mask.height, confidence: values.slice() }
      }
    })
    return found
  }

  destroy(): void {
    this.model?.close()
    this.model = null
    this.loading = null
  }
}
