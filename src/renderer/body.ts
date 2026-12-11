/** Output of the body segmenter: the cut-out player and a small white silhouette for glow. */
export interface BodyLayers {
  readonly bodyCanvas: HTMLCanvasElement
  readonly glowCanvas: HTMLCanvasElement
}

const tint = document.createElement('canvas')
const tintCtx = tint.getContext('2d')!
/** Halo and body together at the body's own size, so the screen gets one stretched draw. */
const composite = document.createElement('canvas')
const compositeCtx = composite.getContext('2d')!

/** The small silhouette in one color, for a halo. The canvas is shared: draw it before the next call. */
export function tintGlow(glowCanvas: HTMLCanvasElement, color: string): HTMLCanvasElement {
  if (tint.width !== glowCanvas.width || tint.height !== glowCanvas.height) {
    tint.width = glowCanvas.width
    tint.height = glowCanvas.height
  }
  tintCtx.globalCompositeOperation = 'copy'
  tintCtx.drawImage(glowCanvas, 0, 0)
  tintCtx.globalCompositeOperation = 'source-in'
  tintCtx.fillStyle = color
  tintCtx.fillRect(0, 0, tint.width, tint.height)
  return tint
}

/**
 * Draws the mirrored player cut out of the camera picture, with a soft colored halo: the
 * Camera display mode. Games call `drawPlayer` (renderer/player), which picks the mode.
 * The halo is the 64 px silhouette upscaled with smoothing, so it costs one tiny fill
 * instead of a blur filter.
 */
export function drawBody(
  ctx: CanvasRenderingContext2D,
  layers: BodyLayers,
  centerX: number,
  top: number,
  height: number,
  glowColor: string
): void {
  const { bodyCanvas, glowCanvas } = layers
  if (bodyCanvas.width === 0 || glowCanvas.width === 0) return
  tintGlow(glowCanvas, glowColor)

  const width = (bodyCanvas.width / bodyCanvas.height) * height
  const pad = height * 0.05

  ctx.save()
  // Mirror so that moving right moves the player right on screen
  ctx.translate(centerX, 0)
  ctx.scale(-1, 1)
  const m = ctx.getTransform()
  if (height * Math.hypot(m.c, m.d) < bodyCanvas.height) {
    // Shrinking the body: two draws at screen size cost less than a composite at body size
    ctx.drawImage(tint, -width / 2 - pad, top - pad, width + pad * 2, height + pad * 2)
    ctx.drawImage(bodyCanvas, -width / 2, top, width, height)
  } else {
    // Growing the body: put halo and body together at body size, then stretch once.
    // A stretched full-screen draw is the most expensive thing in a frame.
    const bodyPad = Math.round(bodyCanvas.height * 0.05)
    const w = bodyCanvas.width + bodyPad * 2
    const h = bodyCanvas.height + bodyPad * 2
    if (composite.width !== w || composite.height !== h) {
      composite.width = w
      composite.height = h
    }
    // Apply the context alpha to each part, as two separate draws would, then copy the
    // result at full alpha: a see-through player looks the same as with two draws.
    compositeCtx.globalAlpha = ctx.globalAlpha
    compositeCtx.globalCompositeOperation = 'copy'
    compositeCtx.drawImage(tint, 0, 0, w, h)
    compositeCtx.globalCompositeOperation = 'source-over'
    compositeCtx.drawImage(bodyCanvas, bodyPad, bodyPad)
    const scale = height / bodyCanvas.height
    ctx.globalAlpha = 1
    ctx.drawImage(composite, -width / 2 - bodyPad * scale, top - bodyPad * scale, w * scale, h * scale)
  }
  ctx.restore()
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Screen rectangle of the whole camera frame when it covers a width x height view.
 * A landmark (x, y) is at (rect.x + x * rect.width, rect.y + y * rect.height), and
 * `drawPlayer(ctx, layers, rect.x + rect.width / 2, rect.y, rect.height, glow)` draws the
 * players exactly there. Games that show the whole camera frame use this.
 */
export function coverRect(width: number, height: number, aspect: number): Rect {
  const scale = Math.max(width / aspect, height)
  return {
    x: (width - aspect * scale) / 2,
    y: (height - scale) / 2,
    width: aspect * scale,
    height: scale
  }
}
