import { playClock } from '../../game/playClock'
import { drawSprite } from '../../renderer/sprites'
import type { World } from './PlayroomState'
import type { Scene, SceneEvents } from './scene'
import { newBits, stickBits, type Bit } from './sticky'

const FLAKES = 200
/** Flakes in the air at once grow to this many over the first seconds. */
const FALLING = 120
const COLUMNS = 64
/** The snow on the floor grows up to this share of the screen height. */
const MAX_GROUND = 0.09
/** A clump of this many flakes shaken off at once makes a sound. */
const SHAKE_SOUND = 3

/** Snow falls and piles up on heads, shoulders and arms. A shake throws it off. */
export class SnowScene implements Scene {
  readonly art = 'scenes/playroom-snow.webp'
  private readonly bits: Bit[] = newBits(FLAKES)
  private readonly ground = new Float32Array(COLUMNS)
  private readonly flake = makeFlake()
  private started = 0

  constructor(private readonly events: SceneEvents) {}

  paintStandIn(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const sky = ctx.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, '#9FD8F5')
    sky.addColorStop(1, '#F2FAFF')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, height)
  }

  reset(world: World): void {
    for (const b of this.bits) b.active = false
    this.ground.fill(0)
    this.started = playClock.now()
    // A first sprinkle across the screen, so the scene is snowy at once
    for (let i = 0; i < 40; i++) this.spawn(world, Math.random() * world.height * 0.8)
  }

  update(world: World, f: number, now: number): void {
    const u = world.unit / 700
    const want = Math.min(FALLING, 40 + ((now - this.started) / 1000) * 12)
    let falling = 0
    for (const b of this.bits) {
      if (!b.active) continue
      if (!b.anchor) falling++
    }
    for (let i = falling; i < want; i++) if (!this.spawn(world, -10)) break

    const colW = world.width / COLUMNS
    for (const b of this.bits) {
      if (!b.active || b.anchor) continue
      b.vy += (1.1 * u * (0.6 + b.phase / 8) - b.vy) * 0.05 * f
      b.vx *= Math.pow(0.95, f)
      b.x += (b.vx + Math.sin(now / 900 + b.phase) * 0.5 * u) * f
      b.y += b.vy * f
      const col = Math.max(0, Math.min(COLUMNS - 1, Math.floor(b.x / colW)))
      if (b.y >= world.height - this.ground[col]) {
        // On the floor: the snow there grows a little
        for (let c = col - 1; c <= col + 1; c++) {
          if (c < 0 || c >= COLUMNS) continue
          this.ground[c] = Math.min(world.height * MAX_GROUND, this.ground[c] + b.size * (c === col ? 0.35 : 0.15))
        }
        b.active = false
      } else if (b.x < -20 || b.x > world.width + 20) {
        b.active = false
      }
    }
    const shaken = stickBits(this.bits, world, now, { shake: 0.016, maxStuck: 110, pile: 0.85 })
    if (shaken >= SHAKE_SOUND) this.events.shake(shaken)
    // The floor snow melts slowly, so it never fills the screen
    for (let c = 0; c < COLUMNS; c++) this.ground[c] = Math.max(0, this.ground[c] - 0.01 * u * f)
  }

  draw(ctx: CanvasRenderingContext2D, world: World): void {
    // Snow on the floor: a soft white bank
    const colW = world.width / COLUMNS
    ctx.fillStyle = 'white'
    ctx.strokeStyle = 'rgba(150, 200, 235, 0.9)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, world.height)
    for (let c = 0; c < COLUMNS; c++) ctx.lineTo((c + 0.5) * colW, world.height - this.ground[c])
    ctx.lineTo(world.width, world.height)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    for (const b of this.bits) {
      if (!b.active) continue
      if (b.look === 1 && !b.anchor) {
        drawSprite(ctx, 'snowflake', b.x, b.y, b.size * 2.6, b.phase + b.y / 200)
      } else {
        const s = b.size * (b.anchor ? 1.25 : 1)
        ctx.drawImage(this.flake, b.x - s, b.y - s, s * 2, s * 2)
      }
    }
  }

  /** A new flake at height y, from a free slot; false when all are in use. */
  private spawn(world: World, y: number): boolean {
    const b = this.bits.find((b) => !b.active)
    if (!b) return false
    const u = world.unit / 700
    b.active = true
    b.anchor = null
    b.resting = false
    b.x = Math.random() * world.width
    b.y = y
    b.vx = 0
    b.vy = u
    b.phase = Math.random() * 8
    b.look = Math.random() < 0.15 ? 1 : 0
    b.size = (5 + Math.random() * 6) * u * (b.look === 1 ? 1.4 : 1)
    b.freeAt = 0
    return true
  }
}

/** A soft round snowball, white with a light blue rim. */
function makeFlake(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(13, 12, 2, 16, 16, 15)
  g.addColorStop(0, 'white')
  g.addColorStop(0.75, '#F4FBFF')
  g.addColorStop(1, 'rgba(170, 215, 245, 0.9)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(16, 16, 15, 0, Math.PI * 2)
  ctx.fill()
  return canvas
}
