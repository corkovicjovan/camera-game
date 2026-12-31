/**
 * The small silhouette picture from the pose masks: white pixels whose alpha is the mask
 * confidence, at most MASK_WIDTH wide. The main thread (segmentation/BodySegmenter) and the
 * worker (vision/vision.worker) both make it this way. No DOM, so it runs in both.
 */

/** Masks are read at every 2nd, 3rd... pixel, keeping at least this width; the upscale smooths them again. */
const MASK_WIDTH = 256

/** Mask confidence ramp: below LOW is background, above LOW + 1/RAMP is fully the player. */
const LOW = 0.25
const RAMP = 2

/** Every `step`-th pixel of a mask `width` x `height` gives a picture `width` x `height` of these. */
export function maskSize(width: number, height: number, count = 1): { step: number; width: number; height: number } {
  const step = Math.max(1, Math.floor(width / MASK_WIDTH))
  return { step, width: Math.ceil(width / step), height: Math.ceil(height / step) * (count === 2 ? 2 : 1) }
}

/** Keep two masks in separate rows of one small picture (one transfer from the worker).
 * Larger groups keep the original single silhouette, not one canvas per person. */
export function writeMasks(
  pixels: Uint32Array, masks: readonly { getAsFloat32Array(): Float32Array }[], width: number, height: number, step: number
): void {
  if (masks.length !== 2) {
    for (let m = 0; m < masks.length; m++) writeMaskPixels(pixels, m, masks[m].getAsFloat32Array(), width, height, step)
    return
  }
  // A pixel of one camera picture can only belong to one player. Compare before saturating alpha.
  const a = masks[0].getAsFloat32Array()
  const b = masks[1].getAsFloat32Array()
  const offset = pixels.length / 2
  let i = 0
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step, i++) {
      const j = y * width + x
      const first = a[j] >= b[j]
      const alpha = maskAlpha(first ? a[j] : b[j])
      pixels[i] = first ? (alpha << 24) | 0xffffff : 0
      pixels[i + offset] = first ? 0 : (alpha << 24) | 0xffffff
    }
  }
}

function maskAlpha(confidence: number): number {
  const a = (confidence - LOW) * (255 * RAMP)
  return a <= 0 ? 0 : a >= 255 ? 255 : a | 0
}

/**
 * Writes the confidence of mask number `m` (`width` x `height`) into `pixels`, RGBA as 32-bit
 * words on a little-endian device: white, with the confidence as alpha. With several people
 * the most opaque wins, so the first mask (m = 0) overwrites and the others only add.
 */
export function writeMaskPixels(
  pixels: Uint32Array, m: number, confidence: Float32Array, width: number, height: number, step: number
): void {
  let i = 0
  for (let y = 0; y < height; y += step) {
    const row = y * width
    for (let x = 0; x < width; x += step, i++) {
      const alpha = maskAlpha(confidence[row + x])
      if (m === 0 || alpha > pixels[i] >>> 24) pixels[i] = (alpha << 24) | 0xffffff
    }
  }
}
