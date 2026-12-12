import { calm, textScale } from '../game/access'
import { FRAME_MS } from '../game/types'

/** Above 2x the extra pixels cost fill rate but are not visible at arm's length from the screen. */
const MAX_DPR = 2

/** Edges in CSS pixels. */
export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface Viewport {
  width: number   // CSS pixels
  height: number  // CSS pixels
  dpr: number
  /** The notch, the round corners and the home bar of a phone cover these edges. */
  safe: Insets
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 }

/**
 * The Back button (styles.css `.back-button`: 12 px below the safe top, 52 px high) ends this
 * many CSS pixels below the safe top. A HUD part in the top left corner starts below it.
 */
export const BACK_BOTTOM = 64

/**
 * The Back button ends before this many CSS pixels from the safe left edge, in every language
 * (the Serbian "Nazad" is the widest). A HUD part at the top edge starts right of it.
 */
export const BACK_RIGHT = 150

let insetProbe: HTMLDivElement | null = null

/** The safe-area insets of the screen (`env(safe-area-inset-*)`), read from a hidden element. */
export function safeInsets(): Insets {
  if (!insetProbe) {
    insetProbe = document.createElement('div')
    insetProbe.style.cssText = 'position: fixed; visibility: hidden; pointer-events: none; ' +
      'padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
    document.body.appendChild(insetProbe)
  }
  const style = getComputedStyle(insetProbe)
  return {
    top: parseFloat(style.paddingTop) || 0,
    right: parseFloat(style.paddingRight) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0
  }
}

/** A view whose short side is under this many CSS pixels is a phone. */
const PHONE_SHORT = 500
/**
 * The HUD on a phone is this much bigger than on a laptop. The phone stands 2 m away and one
 * CSS pixel is about 0.16 mm, so the HUD needs every pixel it can get without covering the game.
 */
const PHONE_HUD = 1.2
/** A HUD narrower than this (in HUD units) puts its parts in a compact layout. */
const COMPACT_HUD = 600

/**
 * HUD size factor: 1 on a laptop, bigger on a phone (seen from 2 m) and on a big TV, and
 * bigger again with "Bigger text" (game/access).
 */
export function hudScale(view: Viewport): number {
  const short = Math.min(view.width, view.height)
  const base = short < PHONE_SHORT ? PHONE_HUD : Math.min(2.5, Math.max(1, short / 800))
  return base * textScale()
}

/** The space a HUD draws in, in HUD units: CSS pixels divided by `scale`. */
export interface HudBox {
  width: number
  height: number
  scale: number
  /** Narrow (a phone in portrait): fewer parts side by side. */
  compact: boolean
}

/**
 * Starts drawing a HUD: moves the context inside the safe area and scales it by `hudScale`,
 * so HUD code draws at laptop sizes in a box of `width` x `height` units. Call
 * `ctx.restore()` when the HUD is drawn.
 */
export function beginHud(ctx: CanvasRenderingContext2D, view: Viewport): HudBox {
  const scale = hudScale(view)
  const { safe } = view
  ctx.save()
  ctx.translate(safe.left, safe.top)
  ctx.scale(scale, scale)
  const width = (view.width - safe.left - safe.right) / scale
  return { width, height: (view.height - safe.top - safe.bottom) / scale, scale, compact: width < COMPACT_HUD }
}

/** Opaque context: the game always paints the full frame, so the browser can skip blending with the page. */
export function getGameContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('Could not get 2D context')
  return ctx
}

/** Sizes the canvas backing store to its CSS size and sets the CSS-pixel transform. */
export function fitCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, maxDpr: number = MAX_DPR): Viewport {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
  const rect = canvas.getBoundingClientRect()
  canvas.width = Math.round(rect.width * dpr)
  canvas.height = Math.round(rect.height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { width: rect.width, height: rect.height, dpr, safe: safeInsets() }
}

/**
 * Frames slower than this count as slow (under 25 frames a second). It is above 33 ms, so a
 * laptop on battery saver, which shows only 30 frames a second, keeps its sharp picture.
 */
const SLOW_FRAME_MS = 40
/** Time looked at before deciding; two thirds of its frames must be slow to lower the resolution. */
const WINDOW_MS = 1500
/** Gaps longer than this are pauses (tab hidden, a dialog), not slow drawing. */
const PAUSE_MS = 250

/**
 * Lowers the canvas resolution, one step at a time, while most frames are slow. On a cheap
 * tablet the canvas fill is the cost: 1.5x draws about half the pixels of 2x, 1x a quarter.
 * It never goes back up, so the picture does not flip between sharp and soft.
 */
export class ResolutionGovernor {
  maxDpr = MAX_DPR
  private last = 0
  private elapsed = 0
  private frames = 0
  private slow = 0

  /** Call once per frame. True when the canvas should be fitted again with the lower `maxDpr`. */
  tick(now: number, dpr: number): boolean {
    const delta = now - this.last
    this.last = now
    if (delta > PAUSE_MS || dpr <= 1) return false
    this.elapsed += delta
    this.frames++
    if (delta > SLOW_FRAME_MS) this.slow++
    if (this.elapsed < WINDOW_MS) return false
    const lower = this.slow * 3 >= this.frames * 2
    this.elapsed = 0
    this.frames = 0
    this.slow = 0
    if (!lower) return false
    this.maxDpr = Math.max(1, dpr - 0.5)
    return true
  }
}

export interface LayerOptions {
  /** Extra CSS pixels on every side, so screen shake never shows an edge. */
  margin?: number
  /** The paint covers every pixel: the layer has no alpha channel and copies faster. */
  opaque?: boolean
}

/**
 * Paints static scenery once into an offscreen layer that `drawLayer` copies every frame.
 * The paint fills the view size; with a margin it is stretched to cover the margin too.
 */
export function createLayer(
  view: Pick<Viewport, 'width' | 'height' | 'dpr'>,
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  { margin = 0, opaque = false }: LayerOptions = {}
): HTMLCanvasElement {
  const width = view.width + margin * 2
  const height = view.height + margin * 2
  const layer = document.createElement('canvas')
  layer.width = Math.max(1, Math.round(width * view.dpr))
  layer.height = Math.max(1, Math.round(height * view.dpr))
  const ctx = layer.getContext('2d', { alpha: !opaque })
  if (!ctx) throw new Error('Could not get 2D context')
  const sx = view.width > 0 ? (width / view.width) * view.dpr : view.dpr
  const sy = view.height > 0 ? (height / view.height) * view.dpr : view.dpr
  ctx.setTransform(sx, 0, 0, sy, 0, 0)
  paint(ctx, view.width, view.height)
  return layer
}

/**
 * Draws a layer pixel for pixel with its top left at (x, y), snapped to a whole device pixel.
 * When the browser paints the canvas in software, an unscaled copy is many times cheaper
 * than a stretched one. The context transform must be a plain scale and move (no rotation).
 */
export function drawLayer(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement, x: number, y: number): void {
  const m = ctx.getTransform()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(layer, Math.round(m.a * x + m.e), Math.round(m.d * y + m.f))
  ctx.setTransform(m)
}

/** Soft round glow (color to transparent), drawn once and reused as a sprite. */
export function createGlow(color: string, size: number = 128): HTMLCanvasElement {
  const glow = document.createElement('canvas')
  glow.width = glow.height = size
  const ctx = glow.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context')
  const r = size / 2
  const gradient = ctx.createRadialGradient(r, r, 0, r, r, r)
  gradient.addColorStop(0, color)
  gradient.addColorStop(1, 'transparent')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return glow
}

/** Rounded, chunky type for the whole game. */
// i18n-ignore: font names
export const FONT_FAMILY = '"SF Pro Rounded", ui-rounded, "Arial Rounded MT Bold", "Nunito", system-ui, sans-serif'
export const INK = '#2B2D5B'

/** Big HUD text: white fill with a dark outline, readable over sky and camera image alike. */
export function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string = 'white',
  outline: number = 6
): void {
  ctx.lineJoin = 'round'
  ctx.lineWidth = outline
  ctx.strokeStyle = INK
  ctx.strokeText(text, x, y)
  ctx.fillStyle = fill
  ctx.fillText(text, x, y)
}

/** Screen shake that decays linearly over its duration. With calm effects (game/access) the screen stays still. */
export class Shake {
  x = 0
  y = 0
  private intensity = 0
  private duration = 0
  private startTime = 0

  trigger(intensity: number, duration: number): void {
    if (calm()) return
    this.intensity = intensity
    this.duration = duration
    this.startTime = performance.now()
  }

  update(now: number): void {
    const elapsed = now - this.startTime
    if (this.intensity <= 0 || elapsed >= this.duration) {
      this.intensity = 0
      this.x = 0
      this.y = 0
      return
    }
    const current = this.intensity * (1 - elapsed / this.duration)
    this.x = (Math.random() - 0.5) * 2 * current
    this.y = (Math.random() - 0.5) * 2 * current
  }
}

/** Frame-time factor (1 at 60 Hz) for renderer-side animation, capped after long pauses. */
export class FrameClock {
  private last = performance.now()

  tick(now: number): number {
    const f = Math.min(now - this.last, 50) / FRAME_MS
    this.last = now
    return f
  }
}
