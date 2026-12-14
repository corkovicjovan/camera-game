import { MadeCache, splitAlpha, type Made } from './tint'

/** Output of the body segmenter: the cut-out player and a small white silhouette for glow. */
export interface BodyLayers {
  readonly bodyCanvas: HTMLCanvasElement
  readonly glowCanvas: HTMLCanvasElement
  /**
   * Counts every write to bodyCanvas and glowCanvas (and every clear). A picture made from the
   * layers stays valid while it is the same: the screen draws twice per camera frame.
   */
  readonly revision: number
}

/** The halos made from the layers (tintGlow). */
const halos = new MadeCache()
/** Halo and body together at the body's own size, so the screen gets one stretched draw. */
const composites = new MadeCache()

/** Free pixels of the halo canvas on each side of the small silhouette, room for the halo. */
const HALO_MARGIN = 3
/**
 * The halo is the small silhouette drawn again, shifted around each ring: [distance in
 * silhouette pixels, alpha of each copy]. The outer ring is fainter, so the halo fades out.
 */
const HALO_RINGS: readonly (readonly [number, number])[] = [[1, 0.2], [2, 0.1]]
const HALO_STEPS = 12

/**
 * The small silhouette grown by about two of its pixels and faded at the edge, in one opaque
 * color (`rgb`, see splitAlpha; draw it with the alpha of the glow color): the halo. The
 * shifted copies also soften the steps of the low-res silhouette, which an upscale alone
 * shows as blocks on a big screen. The canvas has HALO_MARGIN more pixels on each side than
 * the silhouette; draw it `haloPad` past each side of the picture. It is made again only when
 * the layers or the color changed; draw it before the layers change.
 */
export function tintGlow(layers: BodyLayers, rgb: string): HTMLCanvasElement {
  const { glowCanvas } = layers
  const halo = halos.take(glowCanvas, layers.revision, rgb)
  if (!halo.stale) return halo.canvas
  const { canvas, ctx } = halo
  const width = glowCanvas.width + HALO_MARGIN * 2
  const height = glowCanvas.height + HALO_MARGIN * 2
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  } else {
    ctx.clearRect(0, 0, width, height)
  }
  ctx.globalCompositeOperation = 'source-over'
  for (const [distance, alpha] of HALO_RINGS) {
    ctx.globalAlpha = alpha
    for (let k = 0; k < HALO_STEPS; k++) {
      const angle = (k / HALO_STEPS) * Math.PI * 2
      ctx.drawImage(glowCanvas, HALO_MARGIN + Math.cos(angle) * distance, HALO_MARGIN + Math.sin(angle) * distance)
    }
  }
  ctx.globalAlpha = 1
  ctx.drawImage(glowCanvas, HALO_MARGIN, HALO_MARGIN)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = rgb
  ctx.fillRect(0, 0, width, height)
  return canvas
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
 * upscaled with smoothing, so it costs a few tiny draws instead of a blur filter. The halo
 * and the composite are made once per camera frame (BodyLayers.revision), not per screen frame.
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
  const glow = splitAlpha(glowColor)

  const width = (bodyCanvas.width / bodyCanvas.height) * height
  const pad = haloPad(glowCanvas, height)

  ctx.save()
  // Mirror so that moving right moves the player right on screen
  ctx.translate(centerX, 0)
  ctx.scale(-1, 1)
  const m = ctx.getTransform()
  if (height * Math.hypot(m.c, m.d) < bodyCanvas.height) {
    // Shrinking the body: two draws at screen size cost less than a composite at body size
    const alpha = ctx.globalAlpha
    ctx.globalAlpha = alpha * glow.alpha
    ctx.drawImage(tintGlow(layers, glow.rgb), -width / 2 - pad, top - pad, width + pad * 2, height + pad * 2)
    ctx.globalAlpha = alpha
    ctx.drawImage(bodyCanvas, -width / 2, top, width, height)
  } else {
    // Growing the body: put halo and body together at body size, then stretch once.
    // A stretched full-screen draw is the most expensive thing in a frame.
    const bodyPad = Math.round(haloPad(glowCanvas, bodyCanvas.height))
    const composite = composites.take(bodyCanvas, layers.revision, glow.rgb, glow.alpha, ctx.globalAlpha)
    if (composite.stale) compose(composite, layers, glow.rgb, glow.alpha * ctx.globalAlpha, ctx.globalAlpha, bodyPad)
    const { canvas } = composite
    const scale = height / bodyCanvas.height
    ctx.globalAlpha = 1
    ctx.drawImage(canvas, -width / 2 - bodyPad * scale, top - bodyPad * scale, canvas.width * scale, canvas.height * scale)
  }
  ctx.restore()
}

/**
 * Halo and body at body size. Each part gets its alpha (the context alpha, and the glow alpha
 * for the halo), as two separate draws would, then the result is copied at full alpha: a
 * see-through player looks the same as with two draws.
 */
function compose(made: Made, layers: BodyLayers, rgb: string, haloAlpha: number, bodyAlpha: number, bodyPad: number): void {
  const { bodyCanvas } = layers
  const { canvas, ctx } = made
  const w = bodyCanvas.width + bodyPad * 2
  const h = bodyCanvas.height + bodyPad * 2
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  ctx.globalAlpha = haloAlpha
  ctx.globalCompositeOperation = 'copy'
  ctx.drawImage(tintGlow(layers, rgb), 0, 0, w, h)
  ctx.globalAlpha = bodyAlpha
  ctx.globalCompositeOperation = 'source-over'
  ctx.drawImage(bodyCanvas, bodyPad, bodyPad)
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
