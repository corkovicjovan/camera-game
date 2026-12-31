import { LM, MIN_VISIBILITY, type Landmark, type PoseFrame, type TrackedPerson } from '../pose/PoseDetector'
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
  /** Game.handlePose adds the numbered players to this frame before the game draws it. */
  readonly frame?: PoseFrame & { players?: readonly (TrackedPerson | null)[] }
  readonly maskAtlas?: HTMLCanvasElement | OffscreenCanvas | null
  /** Select this half of the atlas when painting the body. Never copy a full-size player layer. */
  readonly maskRow?: number
}

const silhouettes = new MadeCache()

/** Only the five games that separate the kids make these pictures. Match by tracker id, not
 * detection order or left/right position. Null keeps the game's old clip without both masks. */
export function playerLayers(layers: BodyLayers, slot: number): BodyLayers | null {
  const { frame, maskAtlas, bodyCanvas, glowCanvas, revision } = layers
  if (!maskAtlas || frame?.maskIds?.length !== 2) return null
  const players = frame.players ?? frame.people
  const id = players[slot]?.id
  const other = players[1 - slot]?.id
  if (id === undefined || other === undefined || id === other || !frame.maskIds.includes(other)) return null
  const index = frame.maskIds.indexOf(id)
  if (index < 0) return null
  const glow = silhouettes.take(glowCanvas, revision, '', index)
  const own = { bodyCanvas, glowCanvas: glow.canvas, revision, frame, maskAtlas, maskRow: index }
  if (glow.stale) {
    if (glow.canvas.width !== glowCanvas.width || glow.canvas.height !== glowCanvas.height) {
      glow.canvas.width = glowCanvas.width
      glow.canvas.height = glowCanvas.height
    }
    drawSilhouette(glow.ctx, own)
  }
  return own
}

/** Write the selected alpha into the existing composite (or the small Shadow picture). */
export function drawSilhouette(ctx: CanvasRenderingContext2D, layers: BodyLayers, pad = 0): void {
  const { maskAtlas, maskRow, bodyCanvas } = layers
  const w = ctx.canvas.width - 2 * pad, h = ctx.canvas.height - 2 * pad
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'copy'
  if (maskAtlas && maskRow !== undefined) {
    const rowHeight = maskAtlas.height / 2
    ctx.drawImage(maskAtlas, 0, maskRow * rowHeight, maskAtlas.width, rowHeight, pad, pad, w, h)
  } else ctx.drawImage(bodyCanvas, pad, pad, w, h)
}

export interface SceneLight {
  /** Sky or stage light, as #RRGGBB. The player color still owns the rim. */
  light: string
  /** Ground in the same coordinates as the drawing. Omit for insets and scenes without a floor. */
  floor?: number
  /** One numbered player, for scenes that draw the camera once per player. */
  slot?: number
}

function inFrame(p: Landmark): boolean {
  return p.visibility >= MIN_VISIBILITY && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
}

/** The current pose, never a game's last known pose or a held track with no mask. */
export function groundedPose(layers: BodyLayers, slot: number): readonly Landmark[] | null {
  const { frame } = layers
  const p = (frame?.players ?? frame?.people)?.[slot]
  if (!p || (frame?.maskIds && !frame.maskIds.includes(p.id ?? -1))) return null
  const lm = p.rawLandmarks ?? p.landmarks
  return inFrame(lm[LM.leftAnkle]) && inFrame(lm[LM.rightAnkle]) ? lm : null
}

/** A feathered oval, on the floor even during a jump. No blur filter or camera-sized surface. */
export function contactShadow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, strength: number): void {
  if (strength <= 0 || radius <= 0) return
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(radius, radius * 0.18)
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  shade.addColorStop(0, 'rgba(27, 20, 57, 0.42)')
  shade.addColorStop(0.55, 'rgba(27, 20, 57, 0.26)')
  shade.addColorStop(1, 'rgba(27, 20, 57, 0)')
  ctx.globalAlpha *= strength
  ctx.fillStyle = shade
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

export function floorShadows(
  ctx: CanvasRenderingContext2D, layers: BodyLayers, centerX: number, top: number, height: number, scene: SceneLight,
  aspect = layers.bodyCanvas.width / layers.bodyCanvas.height
): void {
  const { frame } = layers
  if (!frame || scene.floor === undefined || !(aspect > 0)) return
  const width = height * aspect
  // Cover-fit can crop feet even when they are inside the camera picture.
  const m = ctx.getTransform()
  const visible = (point: Landmark): boolean => {
    const x = centerX + (point.x - 0.5) * width, y = top + point.y * height
    const u = m.a * x + m.c * y + m.e, v = m.b * x + m.d * y + m.f
    return u >= 0 && u <= ctx.canvas.width && v >= 0 && v <= ctx.canvas.height
  }
  const count = (frame.players ?? frame.people).length
  for (let i = 0; i < count; i++) {
    if (scene.slot !== undefined && scene.slot !== i) continue
    const lm = groundedPose(layers, i)
    if (!lm) continue
    const a = lm[LM.leftAnkle], b = lm[LM.rightAnkle]
    if (!visible(a) || !visible(b)) continue
    const x = centerX + ((a.x + b.x) / 2 - 0.5) * width
    const sole = top + (Math.max(a.y, b.y) + 0.02) * height
    const air = Math.min(1, Math.max(0, (scene.floor - sole) / (height * 0.26)))
    const radius = Math.min(height * 0.27, Math.abs(a.x - b.x) * width * 0.5 + height * 0.11)
    contactShadow(ctx, x, Math.max(sole, scene.floor), radius * (1 - 0.45 * air), 1 - 0.8 * air)
  }
}

/** The halos made from the layers (tintGlow). */
const halos = new MadeCache()
/** Halo and body together, so the screen gets one stretched draw. */
const composites = new MadeCache()

/** Free pixels of the halo canvas on each side of the small silhouette, room for the halo. */
const HALO_MARGIN = 1
const HALO_STEPS = 6
const HALO_RADIUS = 0.55

/**
 * The small silhouette grown by half a pixel and faded at the edge, in one opaque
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
  ctx.globalAlpha = 0.2
  for (let k = 0; k < HALO_STEPS; k++) {
    const angle = (k / HALO_STEPS) * Math.PI * 2
    ctx.drawImage(glowCanvas, HALO_MARGIN + Math.cos(angle) * HALO_RADIUS, HALO_MARGIN + Math.sin(angle) * HALO_RADIUS)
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
  glowColor: string,
  light?: string
): void {
  const { bodyCanvas, glowCanvas } = layers
  if (bodyCanvas.width === 0 || glowCanvas.width === 0) return
  const glow = splitAlpha(glowColor)
  const neutral = glow.rgb === 'white' || glow.rgb === '#FFFFFF' || glow.rgb === 'rgb(255, 255, 255)'
  const rim = light && neutral ? light : glow.rgb

  const width = (bodyCanvas.width / bodyCanvas.height) * height
  const pad = haloPad(glowCanvas, height)

  ctx.save()
  // Mirror so that moving right moves the player right on screen
  ctx.translate(centerX, 0)
  ctx.scale(-1, 1)
  const m = ctx.getTransform()
  const screenHeight = height * Math.hypot(m.c, m.d)
  if (!light && layers.maskRow === undefined && screenHeight < bodyCanvas.height) {
    // Shrinking the body: two draws at screen size cost less than a composite at body size
    const alpha = ctx.globalAlpha
    ctx.globalAlpha = alpha * glow.alpha
    ctx.drawImage(tintGlow(layers, glow.rgb), -width / 2 - pad, top - pad, width + pad * 2, height + pad * 2)
    ctx.globalAlpha = alpha
    ctx.drawImage(bodyCanvas, -width / 2, top, width, height)
  } else {
    // One final screen draw. Each player has a different glowCanvas even when the
    // camera picture is shared; it keys the composite as well as the halo.
    // Small lanes and insets: a half-size composite still has at least one pixel per
    // screen pixel. Two fixed sizes avoid reallocating canvases during a moving shot.
    const small = screenHeight <= bodyCanvas.height / 2
    const h = small ? Math.ceil(bodyCanvas.height / 2) : bodyCanvas.height
    const bodyPad = Math.round(haloPad(glowCanvas, h))
    const key = rim + (light ?? '') + (small ? '/2' : '')
    const composite = composites.take(glowCanvas, layers.revision, key, glow.alpha, ctx.globalAlpha)
    if (composite.stale) compose(composite, layers, rim, glow.alpha, ctx.globalAlpha, bodyPad, h, light)
    const { canvas } = composite
    const scale = height / h
    ctx.globalAlpha = 1
    ctx.drawImage(canvas, -width / 2 - bodyPad * scale, top - bodyPad * scale, canvas.width * scale, canvas.height * scale)
  }
  ctx.restore()
}

/**
 * Halo and body together. Each part gets its alpha (the context alpha, and the glow alpha
 * for the halo), as two separate draws would, then the result is copied at full alpha: a
 * see-through player looks the same as with two draws.
 */
function compose(
  made: Made, layers: BodyLayers, rgb: string, glowAlpha: number, bodyAlpha: number, bodyPad: number, height: number, light?: string
): void {
  const { bodyCanvas } = layers
  const { canvas, ctx } = made
  const width = Math.round(bodyCanvas.width * height / bodyCanvas.height)
  const w = width + bodyPad * 2
  const h = height + bodyPad * 2
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const separate = layers.maskRow !== undefined
  if (separate) drawSilhouette(ctx, layers, bodyPad)
  // The same cut and shirt-painted camera frame, not a second read of the live video.
  ctx.globalAlpha = bodyAlpha
  ctx.globalCompositeOperation = separate ? 'source-in' : 'copy'
  ctx.drawImage(bodyCanvas, bodyPad, bodyPad, width, height)
  if (light) lightFromAbove(ctx, light, w, h)
  ctx.globalAlpha = glowAlpha * bodyAlpha
  ctx.globalCompositeOperation = 'destination-over'
  ctx.drawImage(tintGlow(layers, rgb), 0, 0, w, h)
}

/** Tint only existing pixels. At most 15% at the top, fading to nothing at the feet. */
export function lightFromAbove(ctx: CanvasRenderingContext2D, light: string, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, light + '26')
  sky.addColorStop(1, light + '00')
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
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
