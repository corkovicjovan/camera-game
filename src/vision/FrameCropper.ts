import type { Crop } from './Framing'

/** Widest picture the models get; bigger cameras are scaled down to this. */
const MAX_WIDTH = 640

/**
 * Cuts the view out of the camera frame before the pose model runs, so far-away players
 * look bigger to the model. One reused canvas of fixed size, so a moving zoom does not
 * reallocate anything; the copy happens on the GPU.
 */
export class FrameCropper {
  readonly canvas = document.createElement('canvas')
  private readonly ctx: CanvasRenderingContext2D

  constructor() {
    const ctx = this.canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Could not get 2D context for the camera crop')
    this.ctx = ctx
  }

  /**
   * The picture for the models: the video itself when the view is the whole frame and
   * small enough, otherwise the view drawn into the canvas. `cameraZoom` is the zoom the
   * camera already applied (around the center of its widest picture). `keep` always draws
   * into the canvas: the worker path cuts the players out of this picture when the result
   * comes back, and by then the video shows a newer frame.
   */
  frame(video: HTMLVideoElement, crop: Crop, cameraZoom: number, keep = false): HTMLVideoElement | HTMLCanvasElement {
    const vw = video.videoWidth
    const vh = video.videoHeight
    // The view inside the (maybe zoomed) camera picture, still mirrored
    const w = Math.min(1, crop.w * cameraZoom)
    const x = 0.5 + (crop.x - 0.5) * cameraZoom
    const y = 0.5 + (crop.y - 0.5) * cameraZoom
    if (w > 0.999 && vw <= MAX_WIDTH && !keep) return video

    const width = Math.min(MAX_WIDTH, vw)
    const height = Math.round((width * vh) / vw)
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
      // A big camera picture is scaled down here; plain scaling turns small players into
      // noise that the pose model misses. (Resizing a canvas resets this setting.)
      this.ctx.imageSmoothingQuality = 'high'
    }
    // The video is not mirrored, so the mirrored left edge x is 1 - x - w in the video
    this.ctx.drawImage(video, (1 - x - w) * vw, y * vh, w * vw, w * vh, 0, 0, width, height)
    return this.canvas
  }
}
