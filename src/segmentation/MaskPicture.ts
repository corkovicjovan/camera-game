import type { MPMask } from '@mediapipe/tasks-vision'
import { context2d, makeCanvas, type AnyCanvas } from '../vision/image'
import { maskSize, writeMasks } from './maskPixels'

/** Shared by the main thread and worker. Loads with the models, not the menu. The picture
 * survives the model call, until the next frame or a transferToImageBitmap in the worker. */
export class MaskPicture {
  private readonly canvas = makeCanvas(1, 1)
  private readonly ctx = context2d(this.canvas)
  private image: ImageData | null = null
  private pixels = new Uint32Array(0)

  draw(masks: readonly MPMask[]): AnyCanvas | null {
    if (!this.ctx || !masks.length) return null
    const { width, height } = masks[0]
    const size = maskSize(width, height, masks.length)
    if (!this.image || this.image.width !== size.width || this.image.height !== size.height) {
      this.canvas.width = size.width
      this.canvas.height = size.height
      this.image = this.ctx.createImageData(size.width, size.height)
      this.pixels = new Uint32Array(this.image.data.buffer)
    }
    writeMasks(this.pixels, masks, width, height, size.step)
    this.ctx.putImageData(this.image, 0, 0)
    return this.canvas
  }
}
