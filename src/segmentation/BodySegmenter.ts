import { ImageSegmenter } from '@mediapipe/tasks-vision'
import { getVisionFileset } from '../vision/fileset'

/** Width of the low-res silhouette; upscaling it with smoothing gives a soft glow for free. */
const GLOW_WIDTH = 64

/** Mask confidence ramp: below LOW is background, above LOW + 1/RAMP is fully the player. */
const LOW = 0.25
const RAMP = 2

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context for segmentation')
  return ctx
}

export class BodySegmenter {
  /** The player cut out of the camera frame (not mirrored, camera resolution). */
  readonly bodyCanvas = document.createElement('canvas')
  /** Small white silhouette of the player, for glow effects. */
  readonly glowCanvas = document.createElement('canvas')

  private segmenter: ImageSegmenter | null = null
  private readonly bodyCtx = context2d(this.bodyCanvas)
  private readonly glowCtx = context2d(this.glowCanvas)
  private readonly maskCanvas = document.createElement('canvas')
  private readonly maskCtx = context2d(this.maskCanvas)
  private maskImage: ImageData | null = null
  private maskPixels: Uint32Array | null = null

  constructor() {
    // Empty until the first mask arrives, so nothing is drawn before then
    this.bodyCanvas.width = 0
    this.glowCanvas.width = 0
  }

  async init(): Promise<void> {
    this.segmenter = await ImageSegmenter.createFromOptions(await getVisionFileset(), {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
        delegate: 'GPU'
      },
      runningMode: 'VIDEO',
      outputCategoryMask: false,
      outputConfidenceMasks: true
    })
  }

  /** Segments the current video frame and updates bodyCanvas and glowCanvas. */
  segment(video: HTMLVideoElement, timestamp: number): void {
    if (!this.segmenter) return

    const masks = this.segmenter.segmentForVideo(video, timestamp).confidenceMasks
    if (!masks || masks.length === 0) return

    // Two-class models put the person last; one-class models only have the person
    const person = masks[masks.length - 1]
    this.writeMask(person.getAsFloat32Array(), person.width, person.height)
    for (const mask of masks) mask.close()

    this.compose(video)
  }

  /** Confidence -> white pixels with soft alpha. No pixel readback from the GPU. */
  private writeMask(confidence: Float32Array, width: number, height: number): void {
    if (!this.maskImage || this.maskImage.width !== width || this.maskImage.height !== height) {
      this.maskCanvas.width = width
      this.maskCanvas.height = height
      this.maskImage = this.maskCtx.createImageData(width, height)
      this.maskPixels = new Uint32Array(this.maskImage.data.buffer)
    }

    const pixels = this.maskPixels!
    const scale = 255 * RAMP
    for (let i = 0; i < confidence.length; i++) {
      const alpha = (confidence[i] - LOW) * scale
      // RGBA bytes on little-endian: alpha is the high byte, white in the rest
      pixels[i] = ((alpha <= 0 ? 0 : alpha >= 255 ? 255 : alpha) << 24) | 0xffffff
    }
    this.maskCtx.putImageData(this.maskImage!, 0, 0)
  }

  /** Cuts the player out of the video with the mask, all on the GPU via compositing. */
  private compose(video: HTMLVideoElement): void {
    const width = video.videoWidth
    const height = video.videoHeight
    if (this.bodyCanvas.width !== width || this.bodyCanvas.height !== height) {
      this.bodyCanvas.width = width
      this.bodyCanvas.height = height
      this.glowCanvas.width = GLOW_WIDTH
      this.glowCanvas.height = Math.round((GLOW_WIDTH * height) / width)
    }

    const body = this.bodyCtx
    body.globalCompositeOperation = 'copy'
    body.drawImage(this.maskCanvas, 0, 0, width, height)
    body.globalCompositeOperation = 'source-in'
    body.drawImage(video, 0, 0, width, height)

    this.glowCtx.globalCompositeOperation = 'copy'
    this.glowCtx.drawImage(this.maskCanvas, 0, 0, this.glowCanvas.width, this.glowCanvas.height)
  }

  destroy(): void {
    this.segmenter?.close()
    this.segmenter = null
  }
}
