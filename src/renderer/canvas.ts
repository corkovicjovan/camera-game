import { FRAME_MS } from '../game/types'

/** Above 2x the extra pixels cost fill rate but are not visible at arm's length from the screen. */
const MAX_DPR = 2

export interface Viewport {
  width: number   // CSS pixels
  height: number  // CSS pixels
  dpr: number
}

/** Opaque context: the game always paints the full frame, so the browser can skip blending with the page. */
export function getGameContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('Could not get 2D context')
  return ctx
}

/** Sizes the canvas backing store to its CSS size and sets the CSS-pixel transform. */
export function fitCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): Viewport {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
  const rect = canvas.getBoundingClientRect()
  canvas.width = Math.round(rect.width * dpr)
  canvas.height = Math.round(rect.height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { width: rect.width, height: rect.height, dpr }
}

/** Paints static scenery once into an offscreen layer that is blitted every frame. */
export function createLayer(
  view: Viewport,
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void
): HTMLCanvasElement {
  const layer = document.createElement('canvas')
  layer.width = Math.max(1, Math.round(view.width * view.dpr))
  layer.height = Math.max(1, Math.round(view.height * view.dpr))
  const ctx = layer.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context')
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0)
  paint(ctx, view.width, view.height)
  return layer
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

/** Screen shake that decays linearly over its duration. */
export class Shake {
  x = 0
  y = 0
  private intensity = 0
  private duration = 0
  private startTime = 0

  trigger(intensity: number, duration: number): void {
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
