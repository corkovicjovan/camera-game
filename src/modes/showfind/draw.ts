import { particles } from '../../game/access'
import type { SeenObject } from '../../pose/objects'
import type { Rect } from '../../renderer/body'
import { FONT_FAMILY, INK } from '../../renderer/canvas'
import { drawSprite } from '../../renderer/sprites'
import type { Thing } from './things'

/*
 * Drawing that Show and Find and Feed the Monster share: the frame around a thing that a kid
 * holds up, the sticker of a thing, and confetti.
 */

const CONFETTI = ['#FF5D8F', '#FFC93C', '#3DDC97', '#5EC8F2', '#B57BFF', '#FF7A59']
const MAX_PARTICLES = 140

/** The box of a seen thing on the screen; `rect` is the view on the screen (coverRect). */
export function boxOnScreen(object: SeenObject, rect: Rect): Rect {
  return {
    x: rect.x + object.box.x * rect.width,
    y: rect.y + object.box.y * rect.height,
    width: object.box.width * rect.width,
    height: object.box.height * rect.height
  }
}

/**
 * A soft frame with round corners around a thing that a kid holds up, so the kid sees that the
 * game sees it. `progress` 0-1 fills the frame as the hold goes on.
 */
export function drawThingFrame(ctx: CanvasRenderingContext2D, box: Rect, color: string, progress: number, now: number): void {
  const pad = Math.min(box.width, box.height) * 0.08
  const x = box.x - pad
  const y = box.y - pad
  const w = box.width + pad * 2
  const h = box.height + pad * 2
  const r = Math.min(w, h) * 0.18
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(4, Math.min(w, h) * 0.05)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
  ctx.setLineDash([ctx.lineWidth * 2, ctx.lineWidth * 1.5])
  ctx.lineDashOffset = -now / 40
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.stroke()
  if (progress > 0) {
    ctx.setLineDash([])
    ctx.strokeStyle = color
    ctx.lineWidth *= 1.4
    const length = 2 * (w + h)
    ctx.setLineDash([length * progress, length])
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.stroke()
  }
  ctx.restore()
}

/** The sticker of a thing: a white disc with the picture of the thing, `size` wide, centered on x, y. */
export function drawSticker(ctx: CanvasRenderingContext2D, thing: Thing, x: number, y: number, size: number, rot = 0): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.fillStyle = 'white'
  ctx.strokeStyle = INK
  ctx.lineWidth = Math.max(2, size * 0.05)
  ctx.beginPath()
  ctx.arc(0, 0, size / 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  if (thing.sprite) {
    drawSprite(ctx, thing.sprite, 0, 0, size * 0.78)
  } else {
    ctx.font = `${Math.round(size * 0.55)}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(thing.icon, 0, size * 0.04)
  }
  ctx.restore()
}

interface Particle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  spin: number
  color: string
  life: number
}

/** Confetti that bursts from a point and falls. Fewer pieces with "Calm effects" (game/access). */
export class Confetti {
  private readonly pieces: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, rot: 0, spin: 0, color: '', life: 0
  }))

  clear(): void {
    for (const p of this.pieces) p.active = false
  }

  /** A burst at x, y; `unit` is the short side of the screen. */
  burst(x: number, y: number, unit: number, count = 50): void {
    for (let i = 0, n = particles(count); i < n; i++) {
      const p = this.pieces.find((q) => !q.active)
      if (!p) return
      const a = Math.random() * Math.PI * 2
      const speed = unit * (0.006 + Math.random() * 0.012)
      Object.assign(p, {
        active: true, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - unit * 0.01,
        size: unit * (0.012 + Math.random() * 0.012), rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.25, color: CONFETTI[i % CONFETTI.length], life: 1
      })
    }
  }

  /** Moves and draws the pieces; `f` is the frame-time factor (FrameClock), `height` the screen height. */
  draw(ctx: CanvasRenderingContext2D, f: number, height: number): void {
    const gravity = height * 0.0004
    for (const p of this.pieces) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += gravity * f
      p.vx *= 0.99
      p.rot += p.spin * f
      p.life -= 0.01 * f
      if (p.life <= 0 || p.y > height + p.size) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 2)
      ctx.fillStyle = p.color
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }
}

/** A point of the view (mirrored 0-1) on the screen. */
export function toScreen(p: { x: number; y: number }, rect: Rect): { x: number; y: number } {
  return { x: rect.x + p.x * rect.width, y: rect.y + p.y * rect.height }
}
