/*
 * The dirt on the window: a small canvas, drawn stretched over the screen. Wiping erases it
 * along the path of a hand or an arm. The small size keeps the measuring cheap, and the
 * stretch gives the wiped edges a soft, steamy look.
 */

export type Dirt = 'fog' | 'mud'

/** Width of the fog canvas in px; the height follows the screen. */
const FOG_WIDTH = 200
/** A fog pixel with less alpha than this counts as clean. */
const CLEAN_ALPHA = 110

export class Fog {
  readonly canvas = document.createElement('canvas')
  private readonly ctx: CanvasRenderingContext2D
  /** Fog px per screen px. */
  private scale = 1

  constructor() {
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Could not get 2D context')
    this.ctx = ctx
    this.canvas.width = this.canvas.height = 0
  }

  get empty(): boolean {
    return this.canvas.width === 0
  }

  /** Fits the fog to a new screen size and keeps what was wiped, stretched. */
  resize(width: number, height: number): void {
    const w = FOG_WIDTH
    const h = Math.max(1, Math.round((FOG_WIDTH * height) / Math.max(1, width)))
    this.scale = w / Math.max(1, width)
    if (this.canvas.width === w && this.canvas.height === h) return
    if (this.empty) {
      this.canvas.width = w
      this.canvas.height = h
      return
    }
    const old = document.createElement('canvas')
    old.width = this.canvas.width
    old.height = this.canvas.height
    old.getContext('2d')!.drawImage(this.canvas, 0, 0)
    this.canvas.width = w
    this.canvas.height = h
    this.ctx.drawImage(old, 0, 0, w, h)
  }

  /** Covers the whole window again. */
  fill(dirt: Dirt): void {
    const ctx = this.ctx
    const { width, height } = this.canvas
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, width, height)
    const base = ctx.createLinearGradient(0, 0, 0, height)
    if (dirt === 'fog') {
      base.addColorStop(0, '#F4F8FC')
      base.addColorStop(1, '#DCE8F3')
    } else {
      base.addColorStop(0, '#8A5A30')
      base.addColorStop(1, '#6B4322')
    }
    ctx.fillStyle = base
    ctx.fillRect(0, 0, width, height)
    // Clouds of steam or mud splats
    const blotches = dirt === 'fog'
      ? ['rgba(255, 255, 255, 0.7)', 'rgba(200, 216, 232, 0.6)']
      : ['rgba(70, 40, 15, 0.6)', 'rgba(160, 110, 60, 0.6)']
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = blotches[i % 2]
      ctx.beginPath()
      ctx.arc(Math.random() * width, Math.random() * height, 4 + Math.random() * 14, 0, Math.PI * 2)
      ctx.fill()
    }
    // Drops: water on the fog, little lumps in the mud
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * width
      const y = Math.random() * height
      const r = 1 + Math.random() * 2.2
      ctx.fillStyle = dirt === 'fog' ? 'rgba(150, 180, 210, 0.7)' : 'rgba(50, 28, 10, 0.7)'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
      ctx.beginPath()
      ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.35, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  /** Erases a stroke from (x1, y1) to (x2, y2), screen px, `radius` wide on each side. */
  wipe(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    const ctx = this.ctx
    const s = this.scale
    ctx.globalCompositeOperation = 'destination-out'
    ctx.strokeStyle = 'black'
    ctx.lineCap = 'round'
    ctx.lineWidth = radius * 2 * s
    ctx.beginPath()
    ctx.moveTo(x1 * s, y1 * s)
    // A zero-length line still draws its round cap in all browsers only with a tiny step
    ctx.lineTo(x2 * s + 0.01, y2 * s)
    ctx.stroke()
  }

  /** Share of the window that is clean, 0 to 1. */
  cleanShare(): number {
    const { width, height } = this.canvas
    if (width === 0) return 0
    const data = this.ctx.getImageData(0, 0, width, height).data
    let clean = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] < CLEAN_ALPHA) clean++
    return clean / (width * height)
  }
}
