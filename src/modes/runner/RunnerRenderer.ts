import { BODY_TORSOS, type PoseInput } from './PoseInput'
import type { RunnerWorld } from './RunnerState'
import {
  BAR_HEIGHT, DRAW_DISTANCE, FADE_DISTANCE, LANE_X, POWER_SECONDS, POWER_SPRITES, RAMP_LENGTH,
  RUNNER_HEIGHT, TRAIN_HEIGHT, TRAIN_WIDTH, type Particle, type PowerKind, type WorldObject
} from './types'
import { drawBody, type BodyLayers } from '../../renderer/body'
import { createLayer, drawOutlinedText, FONT_FAMILY, INK, Shake, type Viewport } from '../../renderer/canvas'
import { drawSprite, getSprite } from '../../renderer/sprites'
import { FRAME_MS } from '../../game/types'

// Camera: behind and above the runner, pitched slightly down.
const CAM_BACK = 4.6
const CAM_HEIGHT = 2.7
const FOV_Y = (65 * Math.PI) / 180
const HORIZON = 0.32          // horizon line, fraction of the screen height from the top
const CENTER = 0.42           // optical center, fraction of the screen height
const NEAR = 0.4              // m in front of the camera
const GROUND_NEAR_Z = -2.4    // nearest ground row that can be on screen

const FOG = '#DCEEFF'
const SKY_TOP = '#58B9F0'
const GRASS = '#86D68C'
const BED = '#B8A9D4'
const LANE_BED = '#A193C2'
const SLEEPER = '#E9A36F'
const RAIL = '#F6F7FB'
const RAIL_SHADE = '#7E74A0'
const FENCE = '#FFFFFF'

const SLEEPER_STEP = 1.5
const BUILDING_STEP = 13
const BUILDING_LENGTH = 10.5
const BUILDING_INNER = 8.5
const BUILDING_OUTER = 20
const LAMP_STEP = 12
const FENCE_X = 4.7
const POST_STEP = 2.5

const BUILDINGS: { face: string; side: string; window: string }[] = [
  { face: '#FF9EBB', side: '#E77E9E', window: '#FFE3EC' },
  { face: '#FFD166', side: '#E8B443', window: '#FFF4CF' },
  { face: '#8FD3FE', side: '#6CB7E6', window: '#E3F5FF' },
  { face: '#B8F2A6', side: '#93D982', window: '#EEFFE8' },
  { face: '#C8A2FF', side: '#A981E8', window: '#F1E7FF' },
  { face: '#FFB38A', side: '#E8946A', window: '#FFEBDD' }
]

const TRAINS = [
  { sprite: 'rr-train-a', side: '#1A9FB0', roof: '#7FDDE8', stripe: '#FFD23F', window: '#26336B' },
  { sprite: 'rr-train-b', side: '#E2722C', roof: '#FFC59A', stripe: '#FFFFFF', window: '#26336B' }
]

const POWER_GLOW: Record<PowerKind, string> = {
  magnet: 'rgba(255, 90, 90, 0.95)',
  double: 'rgba(255, 196, 40, 0.95)',
  sneakers: 'rgba(47, 227, 210, 0.95)',
  shield: 'rgba(74, 155, 255, 0.95)'
}
const POWER_ORDER: PowerKind[] = ['shield', 'magnet', 'double', 'sneakers']

const SCORE_FONT = `800 46px ${FONT_FAMILY}`
const COIN_FONT = `800 30px ${FONT_FAMILY}`
const SMALL_FONT = `800 18px ${FONT_FAMILY}`
const BADGE_FONT = `900 24px ${FONT_FAMILY}`
const HINT_FONT = `900 64px ${FONT_FAMILY}`

const MAX_PARTICLES = 90
const SPEED_LINES = 18

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/** Building look from its index: same building every time it comes into view. */
function hash(k: number, side: number): number {
  const v = Math.sin(k * 12.9898 + side * 78.233) * 43758.5453
  return v - Math.floor(v)
}

interface SpeedLine {
  angle: number
  r: number
  speed: number
}

/** Draws the runner world with a perspective camera, plus the HUD. */
export class RunnerRenderer {
  private width = 0
  private height = 0
  private focal = 1
  private cx = 0
  private cy = 0
  private cosP = 1
  private sinP = 0
  private horizonY = 0
  private background: HTMLCanvasElement | null = null
  private readonly fogStrip: HTMLCanvasElement
  private readonly shake = new Shake()
  private readonly drawList: WorldObject[] = []
  private readonly particles: Particle[] = []
  private readonly lines: SpeedLine[] = []

  // Camera, smoothed every frame
  private camX = 0
  private camY = CAM_HEIGHT
  private camZ = -CAM_BACK
  private roll = 0
  private chaser = 0
  private lastNow = performance.now()

  // Result of project()
  private px = 0
  private py = 0
  private ps = 0

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, size: 0, color: '#fff', active: false })
    }
    for (let i = 0; i < SPEED_LINES; i++) {
      this.lines.push({ angle: Math.random() * Math.PI * 2, r: Math.random(), speed: 0.6 + Math.random() * 0.8 })
    }
    // Fog fade for the far ground: fog color at the top, clear at the bottom
    this.fogStrip = document.createElement('canvas')
    this.fogStrip.width = 1
    this.fogStrip.height = 64
    const fctx = this.fogStrip.getContext('2d')!
    const gradient = fctx.createLinearGradient(0, 0, 0, 64)
    gradient.addColorStop(0, FOG)
    gradient.addColorStop(1, 'rgba(220, 238, 255, 0)')
    fctx.fillStyle = gradient
    fctx.fillRect(0, 0, 1, 64)
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    // 65° vertical field of view, narrowed on tall screens so the side lanes stay visible
    this.focal = Math.min(view.height / 2 / Math.tan(FOV_Y / 2), view.width * 0.5)
    this.cx = view.width / 2
    this.cy = view.height * CENTER
    const pitch = Math.atan((CENTER - HORIZON) * view.height / this.focal)
    this.cosP = Math.cos(pitch)
    this.sinP = Math.sin(pitch)
    this.horizonY = view.height * HORIZON

    const horizon = this.horizonY + 40   // the layer is drawn 40 px above its origin, for roll room
    this.background = createLayer({ ...view, width: view.width + 80, height: view.height + 80 }, (ctx, width, height) => {
      const sky = ctx.createLinearGradient(0, 0, 0, horizon)
      sky.addColorStop(0, SKY_TOP)
      sky.addColorStop(1, FOG)
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, width, horizon + 1)
      ctx.fillStyle = FOG
      ctx.fillRect(0, horizon, width, height - horizon)

      // Puffy clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
      for (let i = 0; i < 6; i++) {
        const x = ((i * 0.37 + 0.1) % 1) * width
        const y = horizon * (0.2 + ((i * 0.53) % 0.5))
        const r = 22 + (i % 3) * 10
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.arc(x + r * 0.9, y + 6, r * 0.8, 0, Math.PI * 2)
        ctx.arc(x - r * 0.9, y + 8, r * 0.7, 0, Math.PI * 2)
        ctx.fill()
      }

      // Far city in the haze
      ctx.fillStyle = 'rgba(168, 190, 230, 0.55)'
      let x = 0
      let i = 0
      while (x < width) {
        const w = 24 + hash(i, 3) * 40
        const h = 18 + hash(i, 5) * 60
        ctx.fillRect(x, horizon - h, w, h + 1)
        x += w + 4
        i++
      }
    })
  }

  triggerShake(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  /** Bursts at runner-space points (flat x, y, z triples). */
  burst(points: number[], colors: readonly string[], count: number, size: number): void {
    for (let i = 0; i < points.length; i += 3) {
      if (!this.project(points[i], points[i + 1], points[i + 2])) continue
      for (let j = 0; j < count; j++) {
        const p = this.particles.find(q => !q.active)
        if (!p) return
        const angle = (Math.PI * 2 * j) / count + Math.random() * 0.4
        const speed = 3 + Math.random() * 4
        p.x = this.px
        p.y = this.py
        p.vx = Math.cos(angle) * speed
        p.vy = Math.sin(angle) * speed - 3
        p.life = 1
        p.size = size * (0.6 + Math.random() * 0.6)
        p.color = colors[j % colors.length]
        p.active = true
      }
    }
  }

  /** World point (runner space) to screen. False when behind the near plane. */
  private project(x: number, y: number, z: number): boolean {
    const dx = x - this.camX
    const dy = y - this.camY
    const dz = z - this.camZ
    const zc = dz * this.cosP - dy * this.sinP
    if (zc < NEAR) return false
    const yc = dy * this.cosP + dz * this.sinP
    const s = this.focal / zc
    this.px = this.cx + dx * s
    this.py = this.cy - yc * s
    this.ps = s
    return true
  }

  /** Adds a world quad to the current path (all four corners must be in front of the camera). */
  private quad(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
               x2: number, y2: number, z2: number, x3: number, y3: number, z3: number): void {
    const ctx = this.ctx
    if (!this.project(x0, y0, z0)) return
    const ax = this.px, ay = this.py
    if (!this.project(x1, y1, z1)) return
    const bx = this.px, by = this.py
    if (!this.project(x2, y2, z2)) return
    const cx = this.px, cy = this.py
    if (!this.project(x3, y3, z3)) return
    ctx.moveTo(ax, ay)
    ctx.lineTo(bx, by)
    ctx.lineTo(cx, cy)
    ctx.lineTo(this.px, this.py)
    ctx.closePath()
  }

  /** Flat ground rectangle from x0..x1, z0..z1 at height y. */
  private groundRect(x0: number, x1: number, z0: number, z1: number, y = 0): void {
    this.quad(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1)
  }

  private fade(z: number): number {
    return clamp01((DRAW_DISTANCE - z) / FADE_DISTANCE)
  }

  render(world: RunnerWorld, input: PoseInput, now: number, best: number, debug: boolean): void {
    const ctx = this.ctx
    const dt = Math.min(now - this.lastNow, 50)
    this.lastNow = now
    const f = dt / FRAME_MS
    this.updateCamera(world, f)

    ctx.save()
    if (this.background) ctx.drawImage(this.background, -40, -40, this.width + 80, this.height + 80)

    this.shake.update(now)
    // Roll around the runner's feet
    const pivotY = this.height * 0.75
    ctx.translate(this.cx + this.shake.x, pivotY + this.shake.y)
    ctx.rotate(this.roll)
    ctx.translate(-this.cx, -pivotY)

    this.drawGround(world.distance)
    this.drawScenery(world.distance)
    this.drawObjects(world, input, now)
    this.drawSpeedLines(world.speed, f)
    this.drawParticles(f)
    ctx.restore()

    this.drawHUD(world, best, now)
    if (debug) this.drawDebug(world, input)
  }

  private updateCamera(world: RunnerWorld, f: number): void {
    const k = 1 - Math.pow(0.88, f)
    this.camX += (world.x * 0.8 - this.camX) * k
    // Rise with train roofs, only a little with jumps; dip on landing; small running bob
    const bob = world.grounded && world.running && !world.ending ? Math.sin(world.distance * 1.3) * 0.035 : 0
    const targetY = CAM_HEIGHT + Math.max(world.groundY, world.y * 0.35) - world.landTimer * 0.22 + bob
    this.camY += (targetY - this.camY) * (1 - Math.pow(0.85, f))
    const targetRoll = Math.max(-0.07, Math.min(0.07, -world.vx * 0.012))
    this.roll += (targetRoll - this.roll) * (1 - Math.pow(0.8, f))
    const chased = world.chaseTimer > 0 || (world.ending && world.endReason === 'caught')
    this.chaser += ((chased ? 1 : 0) - this.chaser) * (1 - Math.pow(0.95, f))
  }

  // ------------------------------------------------------------------ ground

  private drawGround(distance: number): void {
    const ctx = this.ctx
    const near = GROUND_NEAR_Z
    const far = DRAW_DISTANCE

    ctx.fillStyle = GRASS
    ctx.beginPath()
    this.groundRect(-60, 60, near, far)
    ctx.fill()

    ctx.fillStyle = BED
    ctx.beginPath()
    this.groundRect(-4.4, 4.4, near, far)
    ctx.fill()

    ctx.fillStyle = LANE_BED
    ctx.beginPath()
    for (const x of LANE_X) this.groundRect(x - 1.05, x + 1.05, near, far)
    ctx.fill()

    // Sleepers scroll with the distance run
    ctx.fillStyle = SLEEPER
    ctx.beginPath()
    const first = Math.ceil((distance + near) / SLEEPER_STEP) * SLEEPER_STEP - distance
    for (let z = first; z < far; z += SLEEPER_STEP) {
      for (const x of LANE_X) this.groundRect(x - 1.15, x + 1.15, z, z + 0.34)
    }
    ctx.fill()

    // Rails: a shadow line and a bright top
    for (const [color, lift, half] of [[RAIL_SHADE, 0, 0.09], [RAIL, 0.06, 0.055]] as const) {
      ctx.fillStyle = color
      ctx.beginPath()
      for (const x of LANE_X) {
        this.groundRect(x - 0.75 - half, x - 0.75 + half, near, far, lift)
        this.groundRect(x + 0.75 - half, x + 0.75 + half, near, far, lift)
      }
      ctx.fill()
    }

    // Far ground fades into the fog
    if (this.project(0, 0, far - FADE_DISTANCE)) {
      const clearY = this.py
      this.project(0, 0, far)
      const fogY = this.py
      ctx.drawImage(this.fogStrip, -this.width, fogY, this.width * 3, clearY - fogY)
      ctx.fillStyle = FOG
      ctx.fillRect(-this.width, this.horizonY - 60, this.width * 3, fogY - this.horizonY + 61)
    }
  }

  private drawScenery(distance: number): void {
    const ctx = this.ctx
    const nearZ = this.camZ + NEAR + 0.3
    const firstK = Math.floor((distance + nearZ - BUILDING_LENGTH) / BUILDING_STEP)
    const lastK = Math.floor((distance + DRAW_DISTANCE) / BUILDING_STEP)

    for (const side of [-1, 1]) {
      const inner = side * BUILDING_INNER
      const outer = side * BUILDING_OUTER
      for (let k = lastK; k >= firstK; k--) {
        const z0 = k * BUILDING_STEP + 1 - distance
        const z1 = z0 + BUILDING_LENGTH
        if (z1 < nearZ || z0 > DRAW_DISTANCE) continue
        const look = BUILDINGS[Math.floor(hash(k, side) * BUILDINGS.length)]
        const h = 5 + hash(k, side + 7) * 8
        const zn = Math.max(z0, nearZ)
        ctx.globalAlpha = this.fade(z0)

        // Side wall that faces the track, with windows
        ctx.fillStyle = look.side
        ctx.beginPath()
        this.quad(inner, 0, zn, inner, h, zn, inner, h, z1, inner, 0, z1)
        ctx.fill()
        if (z0 < 45) {
          ctx.fillStyle = look.window
          ctx.beginPath()
          for (let wz = z0 + 1.2; wz < z1 - 1.2; wz += 2.4) {
            if (wz < nearZ) continue
            for (let wy = 1.4; wy < h - 1.4; wy += 2.6) {
              this.quad(inner, wy, wz, inner, wy + 1.5, wz, inner, wy + 1.5, wz + 1.3, inner, wy, wz + 1.3)
            }
          }
          ctx.fill()
        }

        // Front wall that faces the runner
        if (z0 >= nearZ) {
          ctx.fillStyle = look.face
          ctx.beginPath()
          this.quad(inner, 0, z0, outer, 0, z0, outer, h, z0, inner, h, z0)
          ctx.fill()
          ctx.fillStyle = look.window
          ctx.beginPath()
          for (let wx = 1.2; wx < BUILDING_OUTER - BUILDING_INNER - 1.2; wx += 2.6) {
            for (let wy = 1.4; wy < h - 1.4; wy += 2.6) {
              const x = inner + side * wx
              this.quad(x, wy, z0, x + side * 1.4, wy, z0, x + side * 1.4, wy + 1.5, z0, x, wy + 1.5, z0)
            }
          }
          ctx.fill()
        }
      }

      // Fence along the track: posts and a top rail
      ctx.globalAlpha = 1
      const fx = side * FENCE_X
      ctx.fillStyle = FENCE
      ctx.beginPath()
      this.quad(fx, 0.75, GROUND_NEAR_Z, fx, 0.95, GROUND_NEAR_Z, fx, 0.95, DRAW_DISTANCE, fx, 0.75, DRAW_DISTANCE)
      const firstPost = Math.ceil((distance + GROUND_NEAR_Z) / POST_STEP) * POST_STEP - distance
      for (let z = firstPost; z < DRAW_DISTANCE; z += POST_STEP) {
        this.quad(fx, 0, z, fx, 1.05, z, fx, 1.05, z + 0.18, fx, 0, z + 0.18)
      }
      ctx.fill()

      // Lamp posts
      ctx.strokeStyle = '#6C6A9C'
      ctx.lineCap = 'round'
      const firstLamp = Math.ceil((distance + GROUND_NEAR_Z) / LAMP_STEP) * LAMP_STEP - distance
      const lx = side * 6
      for (let z = firstLamp; z < DRAW_DISTANCE; z += LAMP_STEP) {
        if (!this.project(lx, 0, z)) continue
        ctx.globalAlpha = this.fade(z)
        const bx = this.px, by = this.py, s = this.ps
        this.project(lx - side * 0.8, 4.6, z)
        ctx.lineWidth = Math.max(1, 0.14 * s)
        ctx.beginPath()
        ctx.moveTo(bx, by)
        ctx.lineTo(bx, this.py)
        ctx.lineTo(this.px, this.py)
        ctx.stroke()
        ctx.fillStyle = '#FFF3B0'
        ctx.beginPath()
        ctx.arc(this.px, this.py + 0.15 * s, 0.25 * s, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  // ------------------------------------------------------------------ objects

  private drawObjects(world: RunnerWorld, input: PoseInput, now: number): void {
    const list = this.drawList
    list.length = 0
    for (const obj of world.objects) {
      if (!obj.active) continue
      const z = obj.pulled ? obj.pz : obj.s - world.distance
      if (z > DRAW_DISTANCE + 2) continue
      if (obj.kind === 'train') {
        // By the front; a train beside or under the runner goes before the runner
        const back = z + obj.length
        obj.key = z >= 0 ? z : back > 0 ? 0.001 : back
      } else {
        obj.key = z
      }
      if (obj.key < this.camZ) continue
      list.push(obj)
    }
    // Coins on a train roof go right after their train
    for (const obj of list) {
      if (obj.kind === 'train' || obj.pulled || obj.y < TRAIN_HEIGHT - 0.1) continue
      for (const train of list) {
        if (train.kind !== 'train' || train.lane !== obj.lane) continue
        const front = train.s - world.distance
        if (obj.key >= front && obj.key <= front + train.length) obj.key = train.key - 0.0001
      }
    }
    list.sort((a, b) => b.key - a.key)

    let runnerDrawn = false
    for (const obj of list) {
      if (!runnerDrawn && obj.key < 0) {
        this.drawRunner(world, input, now)
        runnerDrawn = true
      }
      this.drawObject(obj, world.distance, now)
    }
    if (!runnerDrawn) this.drawRunner(world, input, now)
  }

  private drawObject(obj: WorldObject, distance: number, now: number): void {
    const ctx = this.ctx
    const z = obj.pulled ? obj.pz : obj.s - distance
    const laneX = obj.pulled ? obj.px : LANE_X[obj.lane]
    ctx.globalAlpha = this.fade(z)

    switch (obj.kind) {
      case 'coin': {
        if (!this.project(laneX, obj.pulled ? obj.py : obj.y, z)) break
        const size = 0.8 * this.ps
        const spin = Math.max(0.2, Math.abs(Math.cos(now / 200 + obj.s)))
        drawSprite(ctx, 'coin', this.px, this.py, size, 0, spin)
        break
      }
      case 'power': {
        if (!this.project(laneX, obj.y + Math.sin(now / 250) * 0.12, z)) break
        const size = 1.25 * this.ps
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
        ctx.beginPath()
        ctx.arc(this.px, this.py, size * (0.62 + Math.sin(now / 150) * 0.05), 0, Math.PI * 2)
        ctx.fill()
        drawSprite(ctx, POWER_SPRITES[obj.power], this.px, this.py, size)
        break
      }
      case 'hurdle': {
        this.shadow(laneX, z, 1.2)
        if (!this.project(laneX, 0.58, z)) break
        drawSprite(ctx, 'barrier', this.px, this.py, 2.75 * this.ps)
        break
      }
      case 'bar': {
        this.shadow(laneX, z, 1.25)
        if (!this.project(laneX - 1.2, BAR_HEIGHT, z)) break
        const left = this.px, top = this.py
        this.project(laneX + 1.2, 0, z)
        ctx.drawImage(getSprite('rr-bar'), left, top, this.px - left, this.py - top)
        break
      }
      case 'train':
        this.drawTrain(obj, z, laneX)
        break
    }
    ctx.globalAlpha = 1
  }

  private shadow(x: number, z: number, halfWidth: number): void {
    if (!this.project(x, 0, z)) return
    const ctx = this.ctx
    ctx.fillStyle = 'rgba(70, 40, 100, 0.22)'
    ctx.beginPath()
    ctx.ellipse(this.px, this.py, halfWidth * this.ps, 0.25 * this.ps, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  private drawTrain(obj: WorldObject, z: number, laneX: number): void {
    const ctx = this.ctx
    const look = TRAINS[obj.skin]
    const x0 = laneX - TRAIN_WIDTH / 2
    const x1 = laneX + TRAIN_WIDTH / 2
    const h = TRAIN_HEIGHT
    const nearZ = this.camZ + NEAR + 0.2
    const z0 = Math.max(z, nearZ)
    const z1 = Math.min(z + obj.length, DRAW_DISTANCE + 4)
    if (z1 <= z0) return

    // Sides facing the camera, with a stripe, windows and gaps between cars
    for (const sx of [x0, x1]) {
      const visible = sx === x0 ? this.camX < x0 : this.camX > x1
      if (!visible) continue
      ctx.fillStyle = look.side
      ctx.beginPath()
      this.quad(sx, 0, z0, sx, h, z0, sx, h, z1, sx, 0, z1)
      ctx.fill()
      ctx.fillStyle = look.stripe
      ctx.beginPath()
      this.quad(sx, 1.2, z0, sx, 1.45, z0, sx, 1.45, z1, sx, 1.2, z1)
      ctx.fill()
      ctx.fillStyle = look.window
      ctx.beginPath()
      for (let wz = z + 1.4; wz < z1 - 1.6; wz += 3.3) {
        if (wz < z0) continue
        this.quad(sx, 1.75, wz, sx, 2.6, wz, sx, 2.6, wz + 1.9, sx, 1.75, wz + 1.9)
      }
      ctx.fill()
      ctx.fillStyle = 'rgba(30, 30, 60, 0.45)'
      ctx.beginPath()
      for (let gz = z + 11; gz < z1 - 1; gz += 11) {
        if (gz < z0) continue
        this.quad(sx, 0.1, gz, sx, h, gz, sx, h, gz + 0.35, sx, 0.1, gz + 0.35)
      }
      ctx.fill()
    }

    // Roof, seen when the camera is above it
    if (this.camY > h) {
      ctx.fillStyle = look.roof
      ctx.beginPath()
      this.quad(x0, h, z0, x1, h, z0, x1, h, z1, x0, h, z1)
      ctx.fill()
      ctx.fillStyle = 'rgba(30, 30, 60, 0.18)'
      ctx.beginPath()
      for (let gz = z + 11; gz < z1 - 1; gz += 11) {
        if (gz >= z0) this.quad(x0, h, gz, x1, h, gz, x1, h, gz + 0.35, x0, h, gz + 0.35)
      }
      ctx.fill()
    }

    // Front: the painted face fills the projected front rectangle
    if (z >= nearZ) {
      if (this.project(x0, h, z)) {
        const left = this.px, top = this.py
        this.project(x1, 0, z)
        ctx.drawImage(getSprite(look.sprite), left, top, this.px - left, this.py - top)
      }
    }

    if (obj.ramp) this.drawRamp(x0, x1, z, nearZ)
  }

  private drawRamp(x0: number, x1: number, z: number, nearZ: number): void {
    const ctx = this.ctx
    const h = TRAIN_HEIGHT
    const start = z - RAMP_LENGTH
    if (z < nearZ) return
    const zs = Math.max(start, nearZ)
    const ys = h * (zs - start) / RAMP_LENGTH

    // Side triangles
    ctx.fillStyle = '#C9CCE0'
    ctx.beginPath()
    if (this.camX < x0) this.quad(x0, 0, zs, x0, ys, zs, x0, h, z, x0, 0, z)
    if (this.camX > x1) this.quad(x1, 0, zs, x1, ys, zs, x1, h, z, x1, 0, z)
    ctx.fill()

    // Sloped top with yellow treads
    ctx.fillStyle = '#E4E6F2'
    ctx.beginPath()
    this.quad(x0, ys, zs, x1, ys, zs, x1, h, z, x0, h, z)
    ctx.fill()
    ctx.fillStyle = '#FFD23F'
    ctx.beginPath()
    for (let i = 1; i < 8; i++) {
      const t0 = i / 8
      const t1 = t0 + 0.04
      const za = start + t0 * RAMP_LENGTH
      if (za < zs) continue
      this.quad(x0, h * t0, za, x1, h * t0, za, x1, h * t1, start + t1 * RAMP_LENGTH, x0, h * t1, start + t1 * RAMP_LENGTH)
    }
    ctx.fill()
  }

  // ------------------------------------------------------------------ runner

  private drawRunner(world: RunnerWorld, input: PoseInput, now: number): void {
    const ctx = this.ctx

    // Shadow on whatever is below, smaller when high up
    if (this.project(world.x, world.groundY + 0.02, 0)) {
      const air = clamp01(1 - (world.y - world.groundY) / 4)
      ctx.fillStyle = 'rgba(60, 30, 90, 0.28)'
      ctx.beginPath()
      ctx.ellipse(this.px, this.py, 0.55 * this.ps * air, 0.16 * this.ps * air, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    this.drawChaser(world, now, true)

    if (!this.project(world.x, world.y, 0)) return
    const feetX = this.px
    const feetY = this.py
    const bodyH = RUNNER_HEIGHT * this.ps * 1.05

    let glow = 'rgba(255, 255, 255, 0.9)'
    for (const kind of POWER_ORDER) {
      if (world.powers[kind] > 0) {
        glow = POWER_GLOW[kind]
        break
      }
    }
    if (world.invincible > 0 && world.powers.shield <= 0) glow = 'rgba(255, 90, 95, 0.9)'
    const blink = world.invincible > 0 && Math.floor(now / 110) % 2 === 0

    ctx.save()
    ctx.translate(feetX, feetY)
    const wobble = world.stumbleTimer > 0 ? Math.sin(now / 40) * 0.12 * world.stumbleTimer : 0
    ctx.rotate(world.vx * 0.03 + wobble)
    const squash = world.landTimer * 0.14
    ctx.scale(1 + squash * 0.6, 1 - squash)
    if (blink) ctx.globalAlpha = 0.45

    if (input.seen) {
      // Scale the camera frame so the standing body is bodyH tall, feet on the runner position
      const frameH = bodyH / (input.torso * BODY_TORSOS)
      const frameW = frameH * this.cameraAspect()
      ctx.beginPath()
      ctx.rect(-bodyH * 0.85, -bodyH * 1.7, bodyH * 1.7, bodyH * 1.84)
      ctx.clip()
      drawBody(ctx, this.body, -(input.bodyX - 0.5) * frameW, -input.baseFeetY * frameH, frameH, glow)
    }

    if (world.powers.shield > 0) {
      ctx.globalAlpha = 0.25 + Math.sin(now / 160) * 0.08
      ctx.fillStyle = '#4A9BFF'
      ctx.beginPath()
      ctx.ellipse(0, -bodyH * 0.5, bodyH * 0.48, bodyH * 0.62, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 0.8
      ctx.strokeStyle = '#BFE0FF'
      ctx.lineWidth = 3
      ctx.stroke()
    }
    ctx.restore()

    this.drawChaser(world, now, false)
  }

  /** The friendly puppy that runs behind you after a stumble. Drawn behind or in front of the runner. */
  private drawChaser(world: RunnerWorld, now: number, behind: boolean): void {
    if (this.chaser < 0.02) return
    const caught = world.ending && world.endReason === 'caught'
    const catchT = caught ? clamp01(world.endTimer / 0.7) : 0
    // Runs just behind the runner, jumps on at the end
    const z = -0.6 + catchT * 0.9
    if ((z > 0) !== behind) return
    const side = world.x > 1 ? -1 : 1
    // Slides in from the side of the track and back out when the chase ends
    const x = world.x + side * (1.25 + (1 - this.chaser) * 5 - catchT * 1.0)
    const hop = Math.abs(Math.sin(now / 95)) * 0.25 + Math.sin(catchT * Math.PI) * 1.2
    if (!this.project(x, world.groundY + hop + 0.55, z)) return
    const size = 1.05 * this.ps
    const ctx = this.ctx
    ctx.save()
    ctx.translate(this.px, this.py)
    if (side < 0) ctx.scale(-1, 1)
    ctx.rotate(Math.sin(now / 95) * 0.08)
    drawSprite(ctx, 'rr-pup', 0, 0, size)
    ctx.restore()
  }

  // ------------------------------------------------------------------ effects

  private drawSpeedLines(speed: number, f: number): void {
    const strength = clamp01((speed - 12) / 8)
    if (strength <= 0) return
    const ctx = this.ctx
    const vx = this.cx
    const vy = this.horizonY
    const reach = Math.hypot(this.width, this.height) * 0.6
    ctx.strokeStyle = 'rgba(255, 255, 255, 1)'
    ctx.lineCap = 'round'
    for (const line of this.lines) {
      line.r += line.speed * 0.02 * f * (0.6 + strength)
      if (line.r > 1) {
        line.r = 0.2
        line.angle = Math.random() * Math.PI * 2
      }
      if (line.r < 0.3) continue
      const dx = Math.cos(line.angle)
      const dy = Math.sin(line.angle)
      const r0 = line.r * reach
      const r1 = r0 + 90 + line.speed * 60
      ctx.globalAlpha = strength * (line.r - 0.3)
      ctx.lineWidth = 3 + line.speed * 3
      ctx.beginPath()
      ctx.moveTo(vx + dx * r0, vy + dy * r0)
      ctx.lineTo(vx + dx * r1, vy + dy * r1)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  private drawParticles(f: number): void {
    const ctx = this.ctx
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += 0.25 * f
      p.life -= 0.03 * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = p.life
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // ------------------------------------------------------------------ HUD

  private drawHUD(world: RunnerWorld, best: number, now: number): void {
    const ctx = this.ctx
    const right = this.width - 22

    // Score, top right, with the multiplier badge on its left
    ctx.font = SCORE_FONT
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    const scoreText = Math.floor(world.score).toString()
    drawOutlinedText(ctx, scoreText, right, 14, '#FFFFFF', 7)
    const scoreWidth = ctx.measureText(scoreText).width
    const mult = world.multiplier
    ctx.font = BADGE_FONT
    const badge = `x${mult}`
    const bw = ctx.measureText(badge).width + 20
    const bx = right - scoreWidth - 14 - bw
    ctx.fillStyle = world.powers.double > 0 ? '#FF8A00' : '#FF5D8F'
    ctx.strokeStyle = INK
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.roundRect(bx, 20, bw, 38, 12)
    ctx.fill()
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.fillStyle = '#FFFFFF'
    ctx.fillText(badge, bx + bw / 2, 26)

    // Coins
    ctx.font = COIN_FONT
    ctx.textAlign = 'right'
    const coinText = world.coins.toString()
    drawOutlinedText(ctx, coinText, right, 70, '#FFD23F', 6)
    drawSprite(ctx, 'coin', right - ctx.measureText(coinText).width - 24, 86, 36)
    ctx.font = SMALL_FONT
    drawOutlinedText(ctx, `Best ${best}`, right, 108, 'rgba(255, 255, 255, 0.95)', 4)

    // Hearts, top left
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = i < world.hearts ? 1 : 0.25
      drawSprite(ctx, 'heart', 36 + i * 44, 38, 42)
    }
    ctx.globalAlpha = 1

    // Power-up timers under the hearts
    let x = 38
    for (const kind of POWER_ORDER) {
      const left = world.powers[kind]
      if (left <= 0) continue
      const fraction = left / POWER_SECONDS[kind]
      const ending = left < 2 && Math.floor(now / 150) % 2 === 0
      ctx.globalAlpha = ending ? 0.5 : 1
      drawSprite(ctx, POWER_SPRITES[kind], x, 102, 50)
      ctx.globalAlpha = 1
      ctx.strokeStyle = '#FFFFFF'
      ctx.lineWidth = 5
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(x, 102, 29, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fraction)
      ctx.stroke()
      x += 62
    }

    // Help for the first obstacles
    if (world.hintTimer > 0 && world.hint) {
      const t = world.hintTimer
      const pop = 1 + Math.max(0, t - 1.2) * 1.5
      ctx.save()
      ctx.globalAlpha = clamp01(t / 0.3)
      ctx.translate(this.cx, this.height * 0.15)
      ctx.scale(pop, pop)
      ctx.font = HINT_FONT
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, world.hint, 0, 0, '#FFD23F', 10)
      ctx.restore()
    }
  }

  private drawDebug(world: RunnerWorld, input: PoseInput): void {
    const ctx = this.ctx
    ctx.font = '14px monospace'
    ctx.fillStyle = 'lime'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const lines = [
      `lane ${world.lane} x ${world.x.toFixed(2)} y ${world.y.toFixed(2)} ground ${world.groundY.toFixed(2)}`,
      `body x ${input.bodyX.toFixed(2)} rise ${input.rise.toFixed(2)} drop ${input.drop.toFixed(2)} duck ${input.ducking}`,
      `speed ${world.speed.toFixed(1)} m/s  distance ${world.distance.toFixed(0)} m`
    ]
    lines.forEach((line, i) => ctx.fillText(line, 90, this.height * 0.5 + i * 18))
  }
}
