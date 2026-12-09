/** Output of the body segmenter: the cut-out player and a small white silhouette for glow. */
export interface BodyLayers {
  readonly bodyCanvas: HTMLCanvasElement
  readonly glowCanvas: HTMLCanvasElement
}

const tint = document.createElement('canvas')
const tintCtx = tint.getContext('2d')!

/**
 * Draws the mirrored player with a soft colored halo. The halo is the 64 px silhouette
 * upscaled with smoothing, so it costs one tiny fill instead of a blur filter.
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

  if (tint.width !== glowCanvas.width || tint.height !== glowCanvas.height) {
    tint.width = glowCanvas.width
    tint.height = glowCanvas.height
  }
  tintCtx.globalCompositeOperation = 'copy'
  tintCtx.drawImage(glowCanvas, 0, 0)
  tintCtx.globalCompositeOperation = 'source-in'
  tintCtx.fillStyle = glowColor
  tintCtx.fillRect(0, 0, tint.width, tint.height)

  const width = (bodyCanvas.width / bodyCanvas.height) * height
  const pad = height * 0.05

  ctx.save()
  // Mirror so that moving right moves the player right on screen
  ctx.translate(centerX, 0)
  ctx.scale(-1, 1)
  ctx.drawImage(tint, -width / 2 - pad, top - pad, width + pad * 2, height + pad * 2)
  ctx.drawImage(bodyCanvas, -width / 2, top, width, height)
  ctx.restore()
}
