import { playClock } from '../game/playClock'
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
 * A frame missed a screen refresh when it took this much longer than the fastest frame of its
 * window (the screen's own pace: 16.7 ms at 60 Hz, 33 ms on a screen held at 30 Hz)...
 */
const MISSED = 1.5
/** ...and longer than this (under 40 frames a second), so a 120 Hz screen at 60 fps does not count. */
const MISSED_MS = 25
/**
 * Judder: this share of the frames of a window missed a refresh (24 fps on a 60 Hz screen, 33 ms
 * and 50 ms in turn, misses half; the slow rule above sees no frame over 40 ms in most of it)...
 */
const JUDDER_SHARE = 1 / 3
/** ...in this many windows in a row (3 s), so a game start or one busy moment does not count. */
const JUDDER_WINDOWS = 2
/** After this many smooth windows in a row (15 s), the resolution goes one step up again... */
const SMOOTH_WINDOWS = 10
/** ...a window is smooth when at most this share of its frames missed a refresh... */
const SMOOTH_SHARE = 0.05
/** ...but never to a step that it had to leave this many times: no back and forth. */
const MAX_LOWERS = 2

/** The sharpest canvas resolution for this screen: its own pixel ratio, at most MAX_DPR. */
export function screenDpr(): number {
  return Math.min(window.devicePixelRatio || 1, MAX_DPR)
}

/**
 * Lowers the canvas resolution one step (0.5) at a time while the frames are slow: most of a
 * window over 40 ms, or judder (many missed screen refreshes) for 3 s. On a cheap tablet the
 * canvas fill is the cost: 1.5x draws about half the pixels of 2x, 1x a quarter. A steady 30 fps
 * screen is not slow. After 15 s of smooth frames it tries one step up again; a step that it
 * had to leave twice stays off, so the picture does not flip between sharp and soft.
 */
export class ResolutionGovernor {
  maxDpr = MAX_DPR
  private last = 0
  private elapsed = 0
  private frames = 0
  private slow = 0
  /** The frame times of the window, for the missed refreshes; a window of 60 fps fits. */
  private readonly deltas = new Float32Array(256)
  private judderWindows = 0
  private smoothWindows = 0
  /** How often each step (dpr) was left because it was slow. */
  private readonly lowered = new Map<number, number>()

  /**
   * Call once per frame during play. `dpr` is the canvas resolution now, `top` the sharpest one
   * (screenDpr). True when the canvas should be fitted again with the new `maxDpr`.
   */
  tick(now: number, dpr: number, top: number = MAX_DPR): boolean {
    const delta = now - this.last
    this.last = now
    if (delta > PAUSE_MS) return false
    if (this.frames < this.deltas.length) this.deltas[this.frames] = delta
    this.elapsed += delta
    this.frames++
    if (delta > SLOW_FRAME_MS) this.slow++
    if (this.elapsed < WINDOW_MS) return false
    const slow = this.slow * 3 >= this.frames * 2
    const missed = this.missedShare()
    this.elapsed = 0
    this.frames = 0
    this.slow = 0
    this.judderWindows = missed >= JUDDER_SHARE ? this.judderWindows + 1 : 0
    this.smoothWindows = !slow && missed <= SMOOTH_SHARE ? this.smoothWindows + 1 : 0
    if ((slow || this.judderWindows >= JUDDER_WINDOWS) && dpr > 1) {
      this.lowered.set(dpr, (this.lowered.get(dpr) ?? 0) + 1)
      return this.set(Math.max(1, dpr - 0.5))
    }
    const up = Math.min(top, dpr + 0.5)
    if (this.smoothWindows >= SMOOTH_WINDOWS && up > dpr && (this.lowered.get(up) ?? 0) < MAX_LOWERS) return this.set(up)
    return false
  }

  /** Share of the frames of the window that missed a screen refresh. */
  private missedShare(): number {
    const n = Math.min(this.frames, this.deltas.length)
    let fastest = Infinity
    for (let i = 0; i < n; i++) fastest = Math.min(fastest, this.deltas[i])
    const limit = Math.max(MISSED_MS, fastest * MISSED)
    let missed = 0
    for (let i = 0; i < n; i++) if (this.deltas[i] > limit) missed++
    return n > 0 ? missed / n : 0
  }

  private set(maxDpr: number): boolean {
    this.maxDpr = maxDpr
    this.judderWindows = 0
    this.smoothWindows = 0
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
 * The layers made since the last `releaseLayers`. Weak: a layer that its game replaced (a
 * resize) goes as soon as nothing draws it. Browsers without WeakRef (Safari before 14.1)
 * keep the layers with their game, as before.
 */
const liveLayers: Set<WeakRef<HTMLCanvasElement>> | null = typeof WeakRef === 'function' ? new Set() : null

/**
 * Paints static scenery once into an offscreen layer that `drawLayer` copies every frame.
 * The paint fills the view size; with a margin it is stretched to cover the margin too.
 *
 * A layer belongs to the game on screen and lives until its next `resize`: the shell empties
 * every layer when the game leaves (`releaseLayers`) and resizes the game at its next start.
 * So make layers in `resize` (or from what it resets), never once for good in a constructor.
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
  liveLayers?.add(new WeakRef(layer))
  return layer
}

/**
 * Frees the pixels of every layer (a full-screen layer is about 4 MP at 2x): the game left
 * the screen, and its layers would stay in memory with its instance until it comes back. Its
 * next start resizes it, which makes them again. Gives the number of layers emptied.
 */
export function releaseLayers(): number {
  if (!liveLayers) return 0
  let emptied = 0
  for (const ref of liveLayers) {
    const layer = ref.deref()
    if (layer && layer.width > 0) {
      layer.width = layer.height = 0
      emptied++
    }
  }
  liveLayers.clear()
  return emptied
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
    this.startTime = playClock.now()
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
  private last = playClock.now()

  tick(now: number): number {
    const f = Math.min(now - this.last, 50) / FRAME_MS
    this.last = now
    return f
  }
}
