import { maskAlpha, maskBox, toySized, trimHand, wristLine, type ToyAim } from '../../segmentation/toyMask'
import type { ToyShot } from '../../vision/VisionSource'

/** The longer side of the toy picture, px at most: enough for a game sprite, little memory. */
const MAX_SIDE = 320
/** The white sticker edge, as a part of the longer side. */
const EDGE = 0.05
/** Steps around the toy for the sticker edge. */
const EDGE_STEPS = 16

function canvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  const ctx = element.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context for the toy')
  return { canvas: element, ctx }
}

/**
 * The toy picture from one cut: the toy alone, mirrored like the screen, with a white sticker
 * edge, at most MAX_SIDE px. The hand and the arm below the wrist line are trimmed off when
 * that leaves enough of the toy. Null when the cut is too small or too big to be a toy held
 * up. The picture stays in memory only (game/toyBox, PRIVACY.md).
 */
export function makeToy({ picture, mask }: ToyShot, aim: ToyAim, aspect: number): HTMLCanvasElement | null {
  const { width, height } = mask
  const alpha = maskAlpha(mask.confidence)
  const line = wristLine(aim, width, height, aspect)
  if (line) trimHand(alpha, width, height, line)
  const box = maskBox(alpha, width, height)
  if (!box || !toySized(box.area, width, height)) return null

  // The mask in the box as a white picture with the alpha of the toy
  const shape = canvas(box.width, box.height)
  const image = shape.ctx.createImageData(box.width, box.height)
  for (let y = 0, o = 0; y < box.height; y++) {
    const row = (box.y + y) * width + box.x
    for (let x = 0; x < box.width; x++, o += 4) {
      image.data[o] = image.data[o + 1] = image.data[o + 2] = 255
      image.data[o + 3] = alpha[row + x]
    }
  }
  shape.ctx.putImageData(image, 0, 0)

  // The picture in the box, mirrored like the screen, then only where the toy is
  const sx = picture.width / width
  const sy = picture.height / height
  const scale = Math.min(1, MAX_SIDE / Math.max(box.width * sx, box.height * sy))
  const w = Math.max(1, Math.round(box.width * sx * scale))
  const h = Math.max(1, Math.round(box.height * sy * scale))
  const cut = canvas(w, h)
  cut.ctx.translate(w, 0)
  cut.ctx.scale(-1, 1)
  cut.ctx.drawImage(picture, box.x * sx, box.y * sy, box.width * sx, box.height * sy, 0, 0, w, h)
  cut.ctx.globalCompositeOperation = 'destination-in'
  cut.ctx.drawImage(shape.canvas, 0, 0, w, h)

  // A white edge: the white shape of the toy, a little out to all sides, under the toy
  const white = canvas(w, h)
  white.ctx.drawImage(cut.canvas, 0, 0)
  white.ctx.globalCompositeOperation = 'source-in'
  white.ctx.fillStyle = 'white'
  white.ctx.fillRect(0, 0, w, h)
  const pad = Math.max(2, Math.round(Math.max(w, h) * EDGE))
  const toy = canvas(w + pad * 2, h + pad * 2)
  for (let i = 0; i < EDGE_STEPS; i++) {
    const a = (i / EDGE_STEPS) * Math.PI * 2
    toy.ctx.drawImage(white.canvas, pad + Math.cos(a) * pad, pad + Math.sin(a) * pad)
  }
  toy.ctx.drawImage(cut.canvas, pad, pad)
  // The steps between hold camera pixels: free them now
  for (const step of [shape, cut, white]) step.canvas.width = step.canvas.height = 0
  return toy.canvas
}

/**
 * Draws the toy centered at (x, y), its longer side `size` px, turned by `angle`. A forgotten
 * toy (game/toyBox clears it to size 0, also when the page goes away) draws nothing.
 */
export function drawToy(ctx: CanvasRenderingContext2D, toy: HTMLCanvasElement, x: number, y: number, size: number, angle = 0): void {
  if (toy.width === 0 || toy.height === 0) return
  const scale = size / Math.max(toy.width, toy.height)
  const w = toy.width * scale
  const h = toy.height * scale
  ctx.save()
  ctx.translate(x, y)
  if (angle) ctx.rotate(angle)
  ctx.drawImage(toy, -w / 2, -h / 2, w, h)
  ctx.restore()
}
