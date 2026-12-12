import { particles } from '../../game/access'
import type { World } from './PlayroomState'
import type { Scene, SceneEvents } from './scene'

const BUBBLES = 20
const SPARKS = 200
/** A hand faster than this (share of the unit per frame) leaves a trail of stars. */
const TRAIL_SPEED = 0.005
const SPARK_COLORS = ['#FFE27A', '#FFFFFF', '#B9A5FF', '#7FE3FF', '#FF9CCB']
const BUBBLE_TINTS = ['#9FE7FF', '#D6B8FF', '#FFC1E0', '#B8FFD9']

interface Bubble {
  active: boolean
  x: number
  y: number
  r: number
  vy: number
  phase: number
  tint: number
  /** Grows in after it appears, 0-1. */
  grow: number
}

interface Spark {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  life: number
  spin: number
}

/** Bubbles float up through space and sing when a body part pops them; moving hands leave stars. */
export class SpaceScene implements Scene {
  readonly art = 'scenes/playroom-space.webp'
  private readonly bubbles: Bubble[] = Array.from({ length: BUBBLES }, () => ({ active: false, x: 0, y: 0, r: 0, vy: 0, phase: 0, tint: 0, grow: 0 }))
  private readonly sparks: Spark[] = Array.from({ length: SPARKS }, () => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, color: '', life: 0, spin: 0 }))
  private readonly sprites = BUBBLE_TINTS.map(makeBubble)
  private nextBubbleAt = 0

  constructor(private readonly events: SceneEvents) {}

  paintStandIn(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const sky = ctx.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, '#1B1446')
    sky.addColorStop(1, '#4B3A8F')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, height)
  }

  reset(world: World): void {
    for (const s of this.sparks) s.active = false
    for (const b of this.bubbles) b.active = false
    for (let i = 0; i < 6; i++) this.spawn(world, world.height * (0.3 + Math.random() * 0.6))
    this.nextBubbleAt = 0
  }

  update(world: World, f: number, now: number): void {
    const u = world.unit / 700
    if (now >= this.nextBubbleAt) {
      this.spawn(world, world.height + world.unit * 0.08)
      this.nextBubbleAt = now + 450 + Math.random() * 450
    }
    for (const b of this.bubbles) {
      if (!b.active) continue
      b.grow = Math.min(1, b.grow + 0.05 * f)
      b.y += b.vy * u * f
      b.x += Math.sin(now / 700 + b.phase) * 0.6 * u * f
      if (b.y < -b.r * 2) {
        b.active = false
        continue
      }
      for (const pt of world.points) {
        const reach = b.r + pt.radius * 0.8
        if ((pt.x - b.x) ** 2 + (pt.y - b.y) ** 2 > reach * reach) continue
        this.pop(b, world)
        break
      }
    }
    // Star trails behind moving hands
    const trail = TRAIL_SPEED * world.unit
    for (let k = 0; k < world.points.length; k++) {
      if (world.parts[k] !== 'hand') continue
      const pt = world.points[k]
      if (Math.hypot(pt.vx, pt.vy) < trail) continue
      this.spark(pt.x + (Math.random() - 0.5) * pt.radius, pt.y + (Math.random() - 0.5) * pt.radius,
        -pt.vx * 0.1 + (Math.random() - 0.5), -pt.vy * 0.1 + (Math.random() - 0.5), 0.8)
    }
    for (const s of this.sparks) {
      if (!s.active) continue
      s.x += s.vx * f
      s.y += s.vy * f
      s.vx *= Math.pow(0.97, f)
      s.vy *= Math.pow(0.97, f)
      s.life -= 0.02 * f
      if (s.life <= 0) s.active = false
    }
  }

  draw(ctx: CanvasRenderingContext2D, _world: World, now: number): void {
    for (const b of this.bubbles) {
      if (!b.active) continue
      const r = b.r * (0.3 + 0.7 * b.grow) * (1 + Math.sin(now / 350 + b.phase) * 0.04)
      ctx.drawImage(this.sprites[b.tint], b.x - r, b.y - r, r * 2, r * 2)
    }
    for (const s of this.sparks) {
      if (!s.active) continue
      ctx.globalAlpha = Math.min(1, s.life * 1.5)
      drawStar(ctx, s.x, s.y, s.size * (0.5 + s.life * 0.5), s.color, now / 300 * s.spin)
    }
    ctx.globalAlpha = 1
  }

  private pop(b: Bubble, world: World): void {
    b.active = false
    const note = Math.max(0, Math.min(7, Math.floor((b.x / world.width) * 8)))
    this.events.pop(note)
    for (let i = 0, n = particles(14); i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const speed = 2 + Math.random() * 3
      this.spark(b.x + Math.cos(a) * b.r * 0.7, b.y + Math.sin(a) * b.r * 0.7, Math.cos(a) * speed, Math.sin(a) * speed, 1.6)
    }
  }

  private spark(x: number, y: number, vx: number, vy: number, scale: number): void {
    const s = this.sparks.find((s) => !s.active)
    if (!s) return
    s.active = true
    s.x = x
    s.y = y
    s.vx = vx
    s.vy = vy
    s.size = (4 + Math.random() * 5) * scale
    s.color = SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)]
    s.life = 1
    s.spin = Math.random() < 0.5 ? -1 : 1
  }

  private spawn(world: World, y: number): void {
    const b = this.bubbles.find((b) => !b.active)
    if (!b) return
    b.active = true
    b.r = world.unit * (0.04 + Math.random() * 0.035)
    b.x = b.r + Math.random() * (world.width - b.r * 2)
    b.y = y
    b.vy = -(0.9 + Math.random() * 0.8)
    b.phase = Math.random() * 10
    b.tint = Math.floor(Math.random() * BUBBLE_TINTS.length)
    b.grow = y > world.height ? 1 : 0
  }
}

/** A small four-point twinkle. */
function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, rot: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.fillStyle = color
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const d = i % 2 === 0 ? r : r * 0.35
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** A see-through bubble with a tinted rim and a shine. */
function makeBubble(tint: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(54, 50, 10, 64, 64, 62)
  g.addColorStop(0, 'rgba(255, 255, 255, 0.25)')
  g.addColorStop(0.6, 'rgba(255, 255, 255, 0.35)')
  g.addColorStop(1, tint)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(64, 64, 60, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.beginPath()
  ctx.ellipse(42, 38, 14, 7, -0.7, 0, Math.PI * 2)
  ctx.fill()
  return canvas
}
