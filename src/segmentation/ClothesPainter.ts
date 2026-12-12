import type { TrackedPerson } from '../pose/PoseDetector'
import type { ShirtPattern } from '../game/settings'
import type { ShirtPaint } from './clothes'
import { FILL, ownerIds, ownerPaint, writePaint, type ClothesMap } from './clothesSplit'

/**
 * Paints the clothes of the players on the cut-out of Camera mode: "Paint my shirt" (a color
 * or a pattern) and "Team shirts" (each player in their color). The clothes come from the
 * clothes model a few times a second (segmentation/clothes); every frame paints the last of
 * them on the new cut-out, and only inside the body, so skin, face and hair keep the camera
 * picture. A chunk of its own: it loads only with the clothes model.
 */

/** How much of the paint covers the clothes; the rest of the camera picture keeps the folds and the light. */
const PAINT_ALPHA = 0.7
/** A clothes picture older than this is not painted (the model stopped, or the camera closed). */
const STALE_MS = 800
/** Pattern sizes, in heights of the picture: a star tile, a stripe, a rainbow band. */
const STAR_TILE = 1 / 9
const STRIPE = 1 / 28
const BAND = 1 / 40
const RAINBOW = ['#FF4D5E', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF']

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context for the clothes paint')
  return ctx
}

/** A five-pointed star around (x, y), `r` to its points, as a path. */
function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    const d = i % 2 === 0 ? r : r * 0.45
    ctx.lineTo(x + Math.cos(angle) * d, y + Math.sin(angle) * d)
  }
  ctx.closePath()
}

/** One tile of a pattern, for a picture `height` pixels tall. */
function patternTile(pattern: ShirtPattern, color: string, height: number): HTMLCanvasElement {
  const tile = document.createElement('canvas')
  const ctx = context2d(tile)
  if (pattern === 'stars') {
    const s = Math.max(8, Math.round(height * STAR_TILE))
    tile.width = tile.height = s
    ctx.fillStyle = color
    ctx.fillRect(0, 0, s, s)
    ctx.fillStyle = 'white'
    // Two stars per tile, in a staggered grid
    starPath(ctx, s * 0.27, s * 0.27, s * 0.2)
    ctx.fill()
    starPath(ctx, s * 0.77, s * 0.77, s * 0.2)
    ctx.fill()
  } else if (pattern === 'stripes') {
    const s = Math.max(2, Math.round(height * STRIPE))
    tile.width = 1
    tile.height = s * 2
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 1, s)
    ctx.fillStyle = 'white'
    ctx.fillRect(0, s, 1, s)
  } else {
    const s = Math.max(1, Math.round(height * BAND))
    tile.width = 1
    tile.height = s * RAINBOW.length
    RAINBOW.forEach((band, i) => {
      ctx.fillStyle = band
      ctx.fillRect(0, i * s, 1, s)
    })
  }
  return tile
}

/** A small canvas with a pixel buffer of the size of the clothes map. */
class MapCanvas {
  readonly canvas = document.createElement('canvas')
  private readonly ctx = context2d(this.canvas)
  private image: ImageData | null = null
  private words = new Uint32Array(0)

  /** The pixel buffer for a map of this size (the next `put` shows it). */
  fit(width: number, height: number): Uint32Array {
    if (!this.image || this.image.width !== width || this.image.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
      this.image = this.ctx.createImageData(width, height)
      this.words = new Uint32Array(this.image.data.buffer)
    }
    return this.words
  }

  put(): void {
    if (this.image) this.ctx.putImageData(this.image, 0, 0)
  }

  clear(): void {
    this.image = null
    this.words = new Uint32Array(0)
    this.canvas.width = 0
  }
}

export class ClothesPainter {
  /** What to paint; CameraVision sets it for each game. */
  style: ShirtPaint | null = null
  /** The clothes picture at the size of the cut-out: paint where the clothes are, clear elsewhere. */
  private readonly paint = document.createElement('canvas')
  private readonly paintCtx = context2d(this.paint)
  /** The clothes map as pixels: the clothes that get the fill (white), and the team shirts in their colors. */
  private readonly fillMask = new MapCanvas()
  private readonly teamMask = new MapCanvas()
  private fillPattern: { key: string; fill: CanvasPattern | string } | null = null
  /** Time of the frame of the last clothes map; -Infinity: nothing to paint. */
  private at = -Infinity

  /**
   * A new clothes map of the frame at `at` ms, with the people of the same frame. `width` x
   * `height` is the size of the cut-out.
   */
  update(map: ClothesMap, people: readonly TrackedPerson[], at: number, width: number, height: number): void {
    const style = this.style
    if (!style) return
    const kinds = ownerPaint(ownerIds(map, people), style)
    const fills = style.fill !== null && kinds.includes(FILL)
    const teams = kinds.some((kind) => kind !== 0 && kind !== FILL)
    if (!fills && !teams) {
      this.at = -Infinity
      return
    }
    writePaint(
      map.owner, kinds,
      fills ? this.fillMask.fit(map.width, map.height) : null,
      teams ? this.teamMask.fit(map.width, map.height) : null
    )

    if (this.paint.width !== width || this.paint.height !== height) {
      this.paint.width = width
      this.paint.height = height
      this.fillPattern = null
    }
    const ctx = this.paintCtx
    ctx.globalCompositeOperation = 'copy'
    if (fills && style.fill) {
      this.fillMask.put()
      // The upscale with smoothing softens the edge of the small map
      ctx.drawImage(this.fillMask.canvas, 0, 0, width, height)
      ctx.globalCompositeOperation = 'source-in'
      ctx.fillStyle = this.patternFill(style.fill.pattern, style.fill.color, height)
      ctx.fillRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'source-over'
    } else {
      ctx.clearRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'source-over'
    }
    if (teams) {
      this.teamMask.put()
      ctx.drawImage(this.teamMask.canvas, 0, 0, width, height)
    }
    this.at = at
  }

  /**
   * Paints the last clothes picture on the cut-out in `ctx` (`width` x `height`), only where
   * the cut-out has the player, so paint of a few frames ago never shows next to the body.
   */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, now: number): void {
    if (now - this.at > STALE_MS || this.paint.width === 0) return
    ctx.globalCompositeOperation = 'source-atop'
    ctx.globalAlpha = PAINT_ALPHA
    ctx.drawImage(this.paint, 0, 0, width, height)
    ctx.globalAlpha = 1
  }

  /** Forgets the clothes pictures: the camera closed or the paint turned off (PRIVACY.md). */
  clear(): void {
    this.at = -Infinity
    this.paint.width = 0
    this.fillMask.clear()
    this.teamMask.clear()
  }

  private patternFill(pattern: ShirtPattern, color: string, height: number): CanvasPattern | string {
    const key = `${pattern} ${color} ${height}`
    if (this.fillPattern?.key !== key) {
      const fill = pattern === 'plain' ? color : this.paintCtx.createPattern(patternTile(pattern, color, height), 'repeat') ?? color
      this.fillPattern = { key, fill }
    }
    return this.fillPattern.fill
  }
}
