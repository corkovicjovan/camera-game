import type { MPMask } from '@mediapipe/tasks-vision'
import type { Landmark } from './PoseDetector'

/*
 * The color cue of the tracker (pose/tracking): the mean color of each person's shirt, read in
 * the middle of the torso, between the shoulders and the hips. With masks on, only the pixels of
 * that person's pose mask count, so a kid in front does not color the kid behind. In the Lite
 * profile (no masks) the torso area of the camera picture counts as it is.
 *
 * A signature is three numbers: the red and green share of the color (r / (r + g + b) and
 * g / (r + g + b), the same in a dim and a bright room) and the brightness against the whole
 * picture (a log ratio, so camera exposure changes cancel out), which tells a white shirt from
 * a black one.
 *
 * Privacy (PRIVACY.md): the signatures and the small copy of the picture they are read from
 * stay in memory. They are never saved or sent, and `FrameColors.clear` drops them when the
 * camera closes.
 */

/** Numbers in a signature. */
export const SIGNATURE_SIZE = 3

// Landmark indices (same as LM in PoseDetector; repeated here to keep this file free of
// runtime imports from it)
const L_SHOULDER = 11
const R_SHOULDER = 12
const L_HIP = 23
const R_HIP = 24

/** Samples across and down the torso: GRID x GRID points. */
const GRID = 5
/** Part of the shoulder (and hip) width that is sampled, around the middle: no arms, no edges. */
const ACROSS = 0.6
/** The sampled band, from the shoulders (0) to the hips (1): no neck, no belt. */
const DOWN_FROM = 0.2
const DOWN_TO = 0.85
/** Mask confidence from which a pixel belongs to the person. */
const MASK_IN = 0.5
/** Fewest samples (of GRID²) that make a signature. */
const MIN_SAMPLES = 8
/** Weight of the brightness against the two color shares in `colorDistance`. */
const BRIGHTNESS_WEIGHT = 0.1
/** Width of the small copy of the camera picture that the colors are read from. */
const FRAME_WIDTH = 64

/** An RGBA picture (not mirrored, like the camera) and its mean r + g + b. */
export interface ColorFrame {
  pixels: Uint8ClampedArray
  width: number
  height: number
  brightness: number
}

/** One person's pose mask: confidence 0-1 per pixel, at the size of the picture the model saw. */
export interface MaskData {
  data: Float32Array
  width: number
  height: number
}

/**
 * Reads the signature of detection `index` of the current frame (`points`, mirrored) into `out`.
 * False when it cannot: too little of the torso is in view, or no picture.
 */
export type ColorReader = (points: readonly Landmark[], index: number, out: Float32Array) => boolean

/** A picture for `torsoColor`, with its mean brightness. */
export function colorFrame(pixels: Uint8ClampedArray, width: number, height: number): ColorFrame {
  let sum = 0
  for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2]
  return { pixels, width, height, brightness: sum / (width * height) }
}

/** The signature of the torso of `points` in `frame`; with `mask`, only the pixels in it. */
export function torsoColor(points: readonly Landmark[], frame: ColorFrame, mask: MaskData | null, out: Float32Array): boolean {
  const ls = points[L_SHOULDER]
  const rs = points[R_SHOULDER]
  const lh = points[L_HIP]
  const rh = points[R_HIP]
  const { pixels, width, height } = frame
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  for (let i = 0; i < GRID; i++) {
    const across = 0.5 + ((i + 0.5) / GRID - 0.5) * ACROSS
    const topX = ls.x + (rs.x - ls.x) * across
    const topY = ls.y + (rs.y - ls.y) * across
    const bottomX = lh.x + (rh.x - lh.x) * across
    const bottomY = lh.y + (rh.y - lh.y) * across
    for (let j = 0; j < GRID; j++) {
      const down = DOWN_FROM + ((j + 0.5) / GRID) * (DOWN_TO - DOWN_FROM)
      // The points are mirrored, the pictures are not
      const x = 1 - (topX + (bottomX - topX) * down)
      const y = topY + (bottomY - topY) * down
      if (!(x >= 0 && x < 1 && y >= 0 && y < 1)) continue
      if (mask && mask.data[Math.floor(y * mask.height) * mask.width + Math.floor(x * mask.width)] < MASK_IN) continue
      const at = (Math.floor(y * height) * width + Math.floor(x * width)) * 4
      r += pixels[at]
      g += pixels[at + 1]
      b += pixels[at + 2]
      n++
    }
  }
  if (n < MIN_SAMPLES) return false
  const sum = r + g + b
  out[0] = sum > 0 ? r / sum : 1 / 3
  out[1] = sum > 0 ? g / sum : 1 / 3
  out[2] = Math.log((sum / n + 1) / (frame.brightness + 1))
  return true
}

/** How different two signatures are: about 0.02 for one shirt seen twice, 0.1 and more for two colors. */
export function colorDistance(a: Float32Array, b: Float32Array): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * BRIGHTNESS_WEIGHT)
}

/**
 * The ColorReader of the camera: between `start` and `stop` it reads the colors from the
 * picture the pose model saw and from its masks (one per person, in the order of the people).
 * The picture is copied, small, only when the tracker first asks for a color in a frame.
 */
export class FrameColors {
  private ctx: CanvasRenderingContext2D | null = null
  private image: HTMLVideoElement | HTMLCanvasElement | null = null
  private masks: readonly MPMask[] = []
  private frame: ColorFrame | null = null
  private readonly mask: MaskData = { data: new Float32Array(0), width: 0, height: 0 }

  start(image: HTMLVideoElement | HTMLCanvasElement, masks: readonly MPMask[]): void {
    this.image = image
    this.masks = masks
    this.frame = null
  }

  /** Masks are only valid during the model call, so the reader lets go of them (and the picture) here. */
  stop(): void {
    this.image = null
    this.masks = []
    this.frame = null
  }

  readonly read: ColorReader = (points, index, out) => {
    const frame = this.frame ??= this.grab()
    if (!frame) return false
    const m = this.masks[index]
    if (!m) return torsoColor(points, frame, null, out)
    this.mask.data = m.getAsFloat32Array()
    this.mask.width = m.width
    this.mask.height = m.height
    return torsoColor(points, frame, this.mask, out)
  }

  /** Drops the small copy of the picture. */
  clear(): void {
    this.stop()
    if (this.ctx) this.ctx.canvas.width = 0
    this.ctx = null
    this.mask.data = new Float32Array(0)
  }

  private grab(): ColorFrame | null {
    const image = this.image
    if (!image) return null
    const w = image instanceof HTMLVideoElement ? image.videoWidth : image.width
    const h = image instanceof HTMLVideoElement ? image.videoHeight : image.height
    if (!w || !h) return null
    this.ctx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const ctx = this.ctx
    if (!ctx) return null
    const width = FRAME_WIDTH
    const height = Math.max(1, Math.round((width * h) / w))
    if (ctx.canvas.width !== width || ctx.canvas.height !== height) {
      ctx.canvas.width = width
      ctx.canvas.height = height
    }
    ctx.drawImage(image, 0, 0, width, height)
    return colorFrame(ctx.getImageData(0, 0, width, height).data, width, height)
  }
}
