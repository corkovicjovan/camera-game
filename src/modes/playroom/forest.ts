import type { HitPoint } from '../../game/hitPoints'
import type { World } from './PlayroomState'
import type { Scene, SceneEvents } from './scene'
import { newBits, stickBits, type Bit } from './sticky'

const LEAVES = 80
const FALLING = 34
/** Most leaves lying on the floor; more fall through. */
const MAX_RESTING = 40
const LEAF_COLORS = ['#FF8A3D', '#FFC93C', '#E8553F', '#9BCB4A', '#FF6F91']
const BUTTERFLY_COLORS = [['#B57BFF', '#FFC93C'], ['#5EC8F2', '#FF5D8F'], ['#FF7A59', '#3DDC97']]
/** A hand this slow (share of the unit per frame) for STILL_MS is a perch for a butterfly. */
const STILL_SPEED = 0.004
const STILL_MS = 700
/** A perch this fast sends its butterfly away. */
const FLY_OFF_SPEED = 0.014
/** A hand faster than this blows the leaves near it. */
const WIND_SPEED = 0.006
const WIND_REACH = 0.13

interface Butterfly {
  x: number
  y: number
  tx: number
  ty: number
  /** Next new wander target, ms. */
  retargetAt: number
  /** The hand it flies to or sits on. */
  perch: HitPoint | null
  sitting: boolean
  colors: readonly string[]
  phase: number
}

/** Leaves drift down, the hands blow them, feet kick them up, and butterflies sit on still hands. */
export class ForestScene implements Scene {
  readonly art = 'scenes/playroom-forest.webp'
  private readonly bits: Bit[] = newBits(LEAVES)
  private readonly leaves = LEAF_COLORS.map(makeLeaf)
  private readonly butterflies: Butterfly[] = BUTTERFLY_COLORS.map((colors, i) => ({
    x: 0, y: 0, tx: 0, ty: 0, retargetAt: 0, perch: null, sitting: false, colors, phase: i * 2.1
  }))
  /** Since when each hand point is still. */
  private readonly stillSince = new Map<HitPoint, number>()

  constructor(private readonly events: SceneEvents) {}

  paintStandIn(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const sky = ctx.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, '#BFEAFB')
    sky.addColorStop(0.6, '#E8F7E0')
    sky.addColorStop(1, '#7FCB6A')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, height)
  }

  reset(world: World): void {
    for (const b of this.bits) b.active = false
    for (let i = 0; i < FALLING; i++) this.spawn(world, Math.random() * world.height * 0.7)
    this.butterflies.forEach((bf, i) => {
      bf.x = bf.tx = world.width * (0.2 + 0.3 * i)
      bf.y = bf.ty = world.height * (0.25 + 0.1 * i)
      bf.perch = null
      bf.sitting = false
      bf.retargetAt = 0
    })
    this.stillSince.clear()
  }

  update(world: World, f: number, now: number): void {
    const u = world.unit / 700
    let falling = 0
    let resting = 0
    for (const b of this.bits) {
      if (!b.active) continue
      if (b.resting) resting++
      else if (!b.anchor) falling++
    }
    for (let i = falling; i < FALLING; i++) if (!this.spawn(world, -20)) break

    const floor = world.height * 0.97
    const wind = WIND_SPEED * world.unit
    const reach = WIND_REACH * world.unit
    let kicked = false
    for (const b of this.bits) {
      if (!b.active || b.anchor) continue
      // Hands blow the leaves, and any fast body part kicks up a leaf on the floor
      for (let k = 0; k < world.points.length; k++) {
        const pt = world.points[k]
        const speed = Math.hypot(pt.vx, pt.vy)
        if (speed < wind || (world.parts[k] !== 'hand' && !b.resting)) continue
        const d = Math.hypot(pt.x - b.x, pt.y - b.y)
        if (d > reach) continue
        const push = (1 - d / reach) * 0.25 * f
        b.vx += pt.vx * push
        b.vy += pt.vy * push
        b.spin += (Math.random() - 0.5) * 0.1
        if (b.resting) {
          b.resting = false
          b.vy = Math.min(b.vy, -speed * 0.7 - 4 * u)
          resting--
          kicked = true
        }
      }
      if (b.resting) continue
      // A leaf flutters: it sways side to side and falls slowly
      b.vy += (0.9 * u * (0.7 + b.phase / 10) - b.vy) * 0.04 * f
      b.vx += (Math.sin(now / 650 + b.phase) * 1.4 * u - b.vx) * 0.03 * f
      b.x += b.vx * f
      b.y += b.vy * f
      b.rot += (b.spin + Math.sin(now / 500 + b.phase) * 0.03) * f
      b.spin *= Math.pow(0.97, f)
      if (b.y >= floor - b.size * 0.3 && b.vy > 0) {
        if (resting < MAX_RESTING) {
          b.resting = true
          b.y = floor - b.size * 0.3 - Math.random() * b.size * 0.6
          b.vx = b.vy = 0
          resting++
        } else {
          b.active = false
        }
      } else if (b.x < -40 || b.x > world.width + 40 || b.y < -world.height * 0.5) {
        b.active = false
      }
    }
    if (kicked) this.events.kick()
    const shaken = stickBits(this.bits, world, now, { shake: 0.016, maxStuck: 40, pile: 0.7 })
    if (shaken >= 2) this.events.shake(shaken)
    this.updateButterflies(world, f, now)
  }

  private updateButterflies(world: World, f: number, now: number): void {
    const still = STILL_SPEED * world.unit
    const flyOff = FLY_OFF_SPEED * world.unit
    // Hands that stay still are perches
    for (let k = 0; k < world.points.length; k++) {
      if (world.parts[k] !== 'hand') continue
      const pt = world.points[k]
      if (Math.hypot(pt.vx, pt.vy) > still) this.stillSince.delete(pt)
      else if (!this.stillSince.has(pt)) this.stillSince.set(pt, now)
    }
    for (const [pt, since] of this.stillSince) {
      if (!pt.visible) {
        this.stillSince.delete(pt)
        continue
      }
      if (now - since < STILL_MS || this.butterflies.some((bf) => bf.perch === pt)) continue
      let nearest: Butterfly | null = null
      let best = Infinity
      for (const bf of this.butterflies) {
        if (bf.perch) continue
        const d = Math.hypot(bf.x - pt.x, bf.y - pt.y)
        if (d < best) {
          best = d
          nearest = bf
        }
      }
      if (nearest) nearest.perch = pt
    }

    for (const bf of this.butterflies) {
      const pt = bf.perch
      if (pt && (!pt.visible || Math.hypot(pt.vx, pt.vy) > flyOff)) {
        // Shooed away: up and off
        bf.perch = null
        bf.sitting = false
        bf.tx = bf.x + (Math.random() - 0.5) * world.width * 0.5
        bf.ty = world.height * (0.1 + Math.random() * 0.2)
        bf.retargetAt = now + 2500
      }
      if (bf.perch) {
        bf.tx = bf.perch.x
        bf.ty = bf.perch.y - bf.perch.radius * 0.9
      } else if (now > bf.retargetAt) {
        bf.tx = world.width * (0.08 + Math.random() * 0.84)
        bf.ty = world.height * (0.12 + Math.random() * 0.55)
        bf.retargetAt = now + 2000 + Math.random() * 2500
      }
      const k = 1 - Math.pow(bf.perch ? 0.9 : 0.975, f)
      bf.x += (bf.tx - bf.x) * k
      bf.y += (bf.ty - bf.y) * k + Math.sin(now / 180 + bf.phase) * (bf.sitting ? 0 : 0.8) * f
      const arrived = bf.perch !== null && Math.hypot(bf.tx - bf.x, bf.ty - bf.y) < 8
      if (arrived && !bf.sitting) this.events.land()
      bf.sitting = arrived || (bf.sitting && bf.perch !== null)
    }
  }

  draw(ctx: CanvasRenderingContext2D, world: World, now: number): void {
    for (const b of this.bits) {
      if (!b.active) continue
      const leaf = this.leaves[b.look]
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.rotate(b.rot)
      ctx.drawImage(leaf, -b.size, -b.size, b.size * 2, b.size * 2)
      ctx.restore()
    }
    const size = world.unit * 0.045
    for (const bf of this.butterflies) drawButterfly(ctx, bf, size, now)
  }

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
    b.phase = Math.random() * 10
    b.rot = Math.random() * Math.PI * 2
    b.spin = (Math.random() - 0.5) * 0.04
    b.look = Math.floor(Math.random() * LEAF_COLORS.length)
    b.size = (12 + Math.random() * 8) * u
    b.freeAt = 0
    return true
  }
}

/** Two pairs of round wings that flap fast in the air and slowly on a hand. */
function drawButterfly(ctx: CanvasRenderingContext2D, bf: Butterfly, size: number, now: number): void {
  const flap = bf.sitting ? 0.55 + 0.45 * Math.abs(Math.sin(now / 420 + bf.phase)) : 0.25 + 0.75 * Math.abs(Math.sin(now / 70 + bf.phase))
  ctx.save()
  ctx.translate(bf.x, bf.y)
  ctx.rotate(Math.sin(now / 300 + bf.phase) * 0.15)
  for (const side of [-1, 1]) {
    ctx.fillStyle = bf.colors[0]
    ctx.strokeStyle = '#2B2D5B'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(side * size * 0.55 * flap, -size * 0.25, size * 0.6 * flap, size * 0.5, side * 0.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = bf.colors[1]
    ctx.beginPath()
    ctx.ellipse(side * size * 0.4 * flap, size * 0.3, size * 0.4 * flap, size * 0.35, -side * 0.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.fillStyle = '#2B2D5B'
  ctx.beginPath()
  ctx.ellipse(0, 0, size * 0.12, size * 0.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#2B2D5B'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, -size * 0.45)
  ctx.quadraticCurveTo(-size * 0.2, -size * 0.8, -size * 0.3, -size * 0.85)
  ctx.moveTo(0, -size * 0.45)
  ctx.quadraticCurveTo(size * 0.2, -size * 0.8, size * 0.3, -size * 0.85)
  ctx.stroke()
  ctx.restore()
}

/** A plump toy leaf with a vein, pointing up. */
function makeLeaf(color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.translate(32, 32)
  ctx.fillStyle = color
  ctx.strokeStyle = 'rgba(43, 45, 91, 0.45)'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(0, -28)
  ctx.bezierCurveTo(22, -16, 22, 14, 0, 26)
  ctx.bezierCurveTo(-22, 14, -22, -16, 0, -28)
  ctx.fill()
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'
  ctx.beginPath()
  ctx.moveTo(0, -20)
  ctx.lineTo(0, 30)
  ctx.stroke()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.beginPath()
  ctx.ellipse(-7, -8, 4, 9, 0.3, 0, Math.PI * 2)
  ctx.fill()
  return canvas
}
