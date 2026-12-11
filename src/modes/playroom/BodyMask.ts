import type { BodyLayers, Rect } from '../../renderer/body'

/** The silhouette counts as solid from this alpha (0-255). */
const SOLID_ALPHA = 110

/**
 * Where the players are on screen, as a small grid read from the 64 px silhouette of the body
 * segmenter (BodyLayers.glowCanvas). Snow and leaves land where it is solid. Read once per pose
 * frame: the grid is tiny, so the read is cheap.
 */
export class BodyMask {
  private readonly canvas = document.createElement('canvas')
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true })!
  private alpha: Uint8ClampedArray | null = null
  private w = 0
  private h = 0
  private rect: Rect = { x: 0, y: 0, width: 1, height: 1 }

  /** Reads the silhouette; `rect` is the camera frame on screen (coverRect). */
  read(layers: BodyLayers, rect: Rect): void {
    this.rect = rect
    const glow = layers.glowCanvas
    if (glow.width === 0 || glow.height === 0) {
      this.alpha = null
      return
    }
    if (this.canvas.width !== glow.width || this.canvas.height !== glow.height) {
      this.canvas.width = glow.width
      this.canvas.height = glow.height
    }
    this.ctx.globalCompositeOperation = 'copy'
    this.ctx.drawImage(glow, 0, 0)
    this.w = glow.width
    this.h = glow.height
    this.alpha = this.ctx.getImageData(0, 0, this.w, this.h).data
  }

  /** True where a player is at screen point (x, y). */
  solid(x: number, y: number): boolean {
    const alpha = this.alpha
    if (!alpha) return false
    const fx = (x - this.rect.x) / this.rect.width
    const fy = (y - this.rect.y) / this.rect.height
    if (fx < 0 || fx >= 1 || fy < 0 || fy >= 1) return false
    // The silhouette is in camera orientation; the screen shows it mirrored
    const u = Math.min(this.w - 1, Math.floor((1 - fx) * this.w))
    const v = Math.floor(fy * this.h)
    return alpha[(v * this.w + u) * 4 + 3] >= SOLID_ALPHA
  }
}
