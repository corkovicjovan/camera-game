import type { MPMask } from '@mediapipe/tasks-vision'

/** Width of the low-res silhouette; upscaling it with smoothing gives a soft glow for free. */
const GLOW_WIDTH = 64

/** Masks are read at every 2nd, 3rd... pixel, keeping at least this width; the upscale smooths them again. */
const MASK_WIDTH = 256

/** Keep the last cut-out this long when no one is found, so a missed frame does not blink. */
const HOLD_MS = 200

/** Mask confidence ramp: below LOW is background, above LOW + 1/RAMP is fully the player. */
const LOW = 0.25
const RAMP = 2

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context for segmentation')
  return ctx
}

/**
 * Cuts the players out of the camera frame. The silhouettes come from the pose model
 * (one mask per person), so no second model has to run and the cut-out always matches
 * the pose points of the same frame.
 */
export class BodySegmenter {
  /** The players cut out of the camera frame (not mirrored, camera resolution). */
  readonly bodyCanvas = document.createElement('canvas')
  /** Small white silhouette of the players, for glow effects. */
  readonly glowCanvas = document.createElement('canvas')

  private readonly bodyCtx = context2d(this.bodyCanvas)
  private readonly glowCtx = context2d(this.glowCanvas)
  private readonly maskCanvas = document.createElement('canvas')
  private readonly maskCtx = context2d(this.maskCanvas)
  private maskImage: ImageData | null = null
  private maskPixels: Uint32Array | null = null
  private lastMaskAt = 0

  constructor() {
    // Empty until the first mask arrives, so nothing is drawn before then
    this.bodyCanvas.width = 0
    this.glowCanvas.width = 0
  }

  /**
   * Updates bodyCanvas and glowCanvas from this frame's masks (one per person). `image`
   * is the picture the model saw: the video, or the view cut out of it.
   */
  update(masks: readonly MPMask[], image: HTMLVideoElement | HTMLCanvasElement, timestamp: number): void {
    if (masks.length === 0) {
      if (timestamp - this.lastMaskAt > HOLD_MS) this.bodyCanvas.width = this.glowCanvas.width = 0
      return
    }
    this.lastMaskAt = timestamp
    this.writeMask(masks)
    this.compose(image)
  }

  /** Without the pose model there are no masks: show the whole view, with a full glow. */
  copy(image: HTMLVideoElement | HTMLCanvasElement): void {
    const { width, height } = this.fit(image)
    this.bodyCtx.globalCompositeOperation = 'copy'
    this.bodyCtx.drawImage(image, 0, 0, width, height)
    this.glowCtx.fillStyle = 'white'
    this.glowCtx.fillRect(0, 0, this.glowCanvas.width, this.glowCanvas.height)
  }

  /** Sizes the layers to the picture the model saw. */
  private fit(image: HTMLVideoElement | HTMLCanvasElement): { width: number; height: number } {
    const width = image instanceof HTMLVideoElement ? image.videoWidth : image.width
    const height = image instanceof HTMLVideoElement ? image.videoHeight : image.height
    if (this.bodyCanvas.width !== width || this.bodyCanvas.height !== height) {
      this.bodyCanvas.width = width
      this.bodyCanvas.height = height
      this.glowCanvas.width = GLOW_WIDTH
      this.glowCanvas.height = Math.round((GLOW_WIDTH * height) / width)
    }
    return { width, height }
  }

  /** Confidence -> white pixels with soft alpha; with several people the most opaque wins. */
  private writeMask(masks: readonly MPMask[]): void {
    const { width, height } = masks[0]
    const step = Math.max(1, Math.floor(width / MASK_WIDTH))
    const maskWidth = Math.ceil(width / step)
    const maskHeight = Math.ceil(height / step)
    if (!this.maskImage || this.maskImage.width !== maskWidth || this.maskImage.height !== maskHeight) {
      this.maskCanvas.width = maskWidth
      this.maskCanvas.height = maskHeight
      this.maskImage = this.maskCtx.createImageData(maskWidth, maskHeight)
      this.maskPixels = new Uint32Array(this.maskImage.data.buffer)
    }

    const pixels = this.maskPixels!
    const scale = 255 * RAMP
    for (let m = 0; m < masks.length; m++) {
      const confidence = masks[m].getAsFloat32Array()
      let i = 0
      for (let y = 0; y < height; y += step) {
        const row = y * width
        for (let x = 0; x < width; x += step, i++) {
          const a = (confidence[row + x] - LOW) * scale
          const alpha = a <= 0 ? 0 : a >= 255 ? 255 : a | 0
          // RGBA bytes on little-endian: alpha is the high byte, white in the rest
          if (m === 0 || alpha > pixels[i] >>> 24) pixels[i] = (alpha << 24) | 0xffffff
        }
      }
    }
    this.maskCtx.putImageData(this.maskImage!, 0, 0)
  }

  /** Cuts the players out of the video with the mask, all on the GPU via compositing. */
  private compose(image: HTMLVideoElement | HTMLCanvasElement): void {
    const { width, height } = this.fit(image)

    const body = this.bodyCtx
    body.globalCompositeOperation = 'copy'
    body.drawImage(this.maskCanvas, 0, 0, width, height)
    body.globalCompositeOperation = 'source-in'
    body.drawImage(image, 0, 0, width, height)

    this.glowCtx.globalCompositeOperation = 'copy'
    this.glowCtx.drawImage(this.maskCanvas, 0, 0, this.glowCanvas.width, this.glowCanvas.height)
  }
}
