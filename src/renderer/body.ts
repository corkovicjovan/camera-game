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

/** Free pixels of the halo canvas on each side of the small silhouette, room for the halo. */
const HALO_MARGIN = 3
/**
 * The halo is the small silhouette drawn again, shifted around each ring: [distance in
 * silhouette pixels, alpha of each copy]. The outer ring is fainter, so the halo fades out.
 */
const HALO_RINGS: readonly (readonly [number, number])[] = [[1, 0.2], [2, 0.1]]
const HALO_STEPS = 12

/**
 * The small silhouette grown by about two of its pixels and faded at the edge, in one color:
 * the halo. The shifted copies also soften the steps of the low-res silhouette, which an
 * upscale alone shows as blocks on a big screen. The canvas has HALO_MARGIN more pixels on
 * each side than the silhouette; draw it `haloPad` past each side of the picture. The canvas
 * is shared: draw it before the next call.
 */
export function tintGlow(glowCanvas: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const width = glowCanvas.width + HALO_MARGIN * 2
  const height = glowCanvas.height + HALO_MARGIN * 2
  if (tint.width !== width || tint.height !== height) {
    tint.width = width
    tint.height = height
  } else {
    tintCtx.clearRect(0, 0, width, height)
  }
  tintCtx.globalCompositeOperation = 'source-over'
  for (const [distance, alpha] of HALO_RINGS) {
    tintCtx.globalAlpha = alpha
    for (let k = 0; k < HALO_STEPS; k++) {
      const angle = (k / HALO_STEPS) * Math.PI * 2
      tintCtx.drawImage(glowCanvas, HALO_MARGIN + Math.cos(angle) * distance, HALO_MARGIN + Math.sin(angle) * distance)
    }
  }
  tintCtx.globalAlpha = 1
  tintCtx.drawImage(glowCanvas, HALO_MARGIN, HALO_MARGIN)
  tintCtx.globalCompositeOperation = 'source-in'
  tintCtx.fillStyle = color
  tintCtx.fillRect(0, 0, width, height)
  return tint
}

/**
 * How far the halo of `tintGlow` reaches past each side of the picture, for a picture drawn
 * `height` tall: the halo lies exactly around the body, also off the middle of the view.
 */
export function haloPad(glowCanvas: HTMLCanvasElement, height: number): number {
  return (HALO_MARGIN * height) / glowCanvas.height
}

/**
 * Draws the mirrored player cut out of the camera picture, with a soft colored halo: the
 * Camera display mode. Games call `drawPlayer` (renderer/player), which picks the mode.
 * The halo is the 64 px silhouette grown and softened at that size (`tintGlow`), then
 * upscaled with smoothing, so it costs a few tiny draws instead of a blur filter.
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
  const pad = haloPad(glowCanvas, height)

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
    const bodyPad = Math.round(haloPad(glowCanvas, bodyCanvas.height))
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
