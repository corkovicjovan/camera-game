import { MISSIONS, missionText, type ActiveMission, type Missions } from './missions'
import { BODY_TORSOS, type PoseInput } from './PoseInput'
import type { RunnerWorld } from './RunnerState'
import type { RunnerSave } from './save'
import { themeAt, THEMES } from './themes'
import {
  BAR_HEIGHT, COIN_Y, DRAW_DISTANCE, FADE_DISTANCE, LANE_X, POWER_SECONDS, POWER_SPRITES, RAMP_LENGTH,
  RUNNER_HEIGHT, TRAIN_HEIGHT, TRAIN_WIDTH, type Particle, type PowerKind, type WorldObject
} from './types'
import { drawCostumeOnBody, GLOWS } from './wardrobe'
import { t } from './text'
import { drawAvatars } from '../../renderer/avatar'
import type { BodyLayers } from '../../renderer/body'
import { displayMode, drawPlayer } from '../../renderer/player'
import { Scene } from '../../game/art'
import { createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, INK, Shake, type Viewport } from '../../renderer/canvas'
import { drawSprite, getSprite } from '../../renderer/sprites'
import { FRAME_MS } from '../../game/types'
import { clamp } from '../../game/math'

// Camera: behind the runner and a little above a train roof, so trains read as boxes, not walls.
const CAM_BACK = 5.4
const CAM_HEIGHT = 4.4
const FOV_Y = (65 * Math.PI) / 180
const HORIZON = 0.27          // horizon line, fraction of the screen height from the top
const CENTER = 0.42           // optical center, fraction of the screen height
const NEAR = 0.4              // m in front of the camera
const GROUND_NEAR_Z = -CAM_BACK + NEAR + 0.05   // nearest ground row in front of the camera
const TRAIN_CHUNK = 4         // m; trains are drawn in pieces this long so the depth order holds

const FOG = '#DCEEFF'
const SKY_TOP = '#58B9F0'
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
const BANNER_FONT = `900 44px ${FONT_FAMILY}`
const BANNER_SMALL_FONT = `800 22px ${FONT_FAMILY}`
const MISSION_TITLE_FONT = `900 24px ${FONT_FAMILY}`
const MISSION_FONT_SIZE = 19
const MISSION_FONT = `800 ${MISSION_FONT_SIZE}px ${FONT_FAMILY}`
const MISSION_COUNT_FONT = `800 18px ${FONT_FAMILY}`

/** The sky of a new land fades in over this time. */
const SKY_FADE_MS = 1500
/** Mission card before the run: its design width (it shrinks to fit), and its row height. */
const CARD_WIDTH = 340
/** Width for a mission's text on the card, between its icon and its reward. */
const MISSION_TEXT_ROOM = CARD_WIDTH - 56 - 92
const CARD_ROW = 40
/** A banner (mission done, a new land) shows this long. */
const BANNER_MS = 2400

const MAX_PARTICLES = 90
const SPEED_LINES = 26

const RAILS = [[RAIL_SHADE, 0, 0.09], [RAIL, 0.06, 0.055]] as const
const SIDES = [-1, 1] as const

/** Building look from its index: same building every time it comes into view. */
function hash(k: number, side: number): number {
  const v = Math.sin(k * 12.9898 + side * 78.233) * 43758.5453
  return v - Math.floor(v)
}

function rgb([r, g, b]: readonly number[]): string {
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`
}

interface SpeedLine {
  angle: number
  r: number
  speed: number
}

/** Something to draw, sorted far to near by key. Trains are cut into pieces from z0 to z1. */
interface DrawItem {
  obj: WorldObject
  key: number
  z0: number
  z1: number
  ramp: boolean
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
  /** The painted sky and skyline of each land (themes.ts) above the horizon. */
  private readonly scenes = THEMES.map((theme) => new Scene(theme.scene))
  private view: Viewport | null = null
  /** The sky layer of the land, and of the land before it while the new one fades in. */
  private sky: { theme: number; layer: HTMLCanvasElement } | null = null
  private oldSky: { theme: number; layer: HTMLCanvasElement } | null = null
  private skyAt = -1e9
  private ground = rgb(THEMES[0].ground)
  private readonly fogStrip: HTMLCanvasElement
  private readonly shake = new Shake()
  private readonly items: DrawItem[] = []
  private itemCount = 0
  private readonly particles: Particle[] = []
  private readonly lines: SpeedLine[] = []

  // Camera, smoothed every frame
  private camX = 0
  private camY = CAM_HEIGHT
  private camZ = -CAM_BACK
  private roll = 0
  private chaser = 0
  private lastNow = performance.now()

  // HUD pops when a heart is lost or a coin is picked up
  private shownHearts = 0
  private heartLostAt = -1e9
  private shownCoins = 0
  private coinAt = -1e9
  private hintText = ''
  private hintWidth = 0
  private bannerText = ''
  private bannerSmall = ''
  private bannerColor = '#FFD23F'
  private bannerAt = -1e9

  // Result of project()
  private px = 0
  private py = 0
  private ps = 0

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number,
    private readonly save: RunnerSave,
    private readonly missions: Missions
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
    this.focal = Math.min(view.height / 2 / Math.tan(FOV_Y / 2), view.width * 0.62)
    // On tall screens, move the view down so the runner is not lost above a sea of track
    const shift = 0.13 * clamp((view.height / view.width - 1) / 0.5, 0, 1)
    this.cx = view.width / 2
    this.cy = view.height * (CENTER + shift)
    const pitch = Math.atan((CENTER - HORIZON) * view.height / this.focal)
    this.cosP = Math.cos(pitch)
    this.sinP = Math.sin(pitch)
    this.horizonY = view.height * (HORIZON + shift)
    this.view = view
    this.sky = this.paintSky(this.sky?.theme ?? 0)
    this.oldSky = null
  }

  /** Shows a big line in the middle of the screen for a moment: a mission done, a new land. */
  banner(text: string, small: string, color: string, now: number): void {
    this.bannerText = text
    this.bannerSmall = small
    this.bannerColor = color
    this.bannerAt = now
  }

  /** The sky layer of one land (themes.ts), 80 px larger than the view for the roll and shake. */
  private paintSky(theme: number): { theme: number; layer: HTMLCanvasElement } {
    const view = this.view!
    const scene = this.scenes[theme]
    const base = THEMES[theme].base
    const horizon = this.horizonY + 40   // the layer is drawn 40 px above its origin, for roll room
    const layer = createLayer({ ...view, width: view.width + 80, height: view.height + 80 }, (ctx, width, height) => {
      // The picture's haze (`base` of the way down) meets the horizon; the land stands above it
      if (scene.paint(ctx, 0, 0, width, horizon / base, base)) {
        const haze = ctx.createLinearGradient(0, horizon - 24, 0, horizon + 24)
        haze.addColorStop(0, 'rgba(255, 255, 255, 0)')
        haze.addColorStop(1, FOG)
        ctx.fillStyle = haze
        ctx.fillRect(0, horizon - 24, width, 48)
        ctx.fillStyle = FOG
        ctx.fillRect(0, horizon + 24, width, height - horizon - 24)
        return
      }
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
    }, { opaque: true })
    return { theme, layer }
  }

  /** Draws the sky of the land at the runner's distance; a new land fades in. */
  private drawSky(distance: number, now: number): void {
    if (!this.view) return
    const theme = themeAt(distance)
    if (!this.sky || this.sky.theme !== theme) {
      // A new run starts in the city again: no fade from the last land of the old run
      this.oldSky = this.sky && distance > 1 ? this.sky : null
      this.skyAt = now
      this.sky = this.paintSky(theme)
    } else if (this.scenes[theme].stale) {
      // The picture arrived after the first paint
      this.sky = this.paintSky(theme)
    }
    const ctx = this.ctx
    const old = this.oldSky
    const fade = old ? clamp((now - this.skyAt) / SKY_FADE_MS, 0, 1) : 1
    if (old && fade < 1) {
      drawLayer(ctx, old.layer, -40, -40)
      ctx.globalAlpha = fade
      const from = THEMES[old.theme].ground
      const to = THEMES[theme].ground
      this.ground = rgb(from.map((c, i) => c + (to[i] - c) * fade))
    } else {
      this.oldSky = null
      this.ground = rgb(THEMES[theme].ground)
    }
    drawLayer(ctx, this.sky.layer, -40, -40)
    ctx.globalAlpha = 1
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
    return clamp((DRAW_DISTANCE - z) / FADE_DISTANCE, 0, 1)
  }

  render(world: RunnerWorld, input: PoseInput, now: number, best: number, debug: boolean): void {
    const ctx = this.ctx
    const dt = Math.min(now - this.lastNow, 50)
    this.lastNow = now
    const f = dt / FRAME_MS
    this.updateCamera(world, f)

    ctx.save()
    this.drawSky(world.distance, now)

    this.shake.update(now)
    // Roll around the runner's feet
    const pivotY = this.height * 0.75
    ctx.translate(this.cx + this.shake.x, pivotY + this.shake.y)
    ctx.rotate(this.roll)
    ctx.translate(-this.cx, -pivotY)

    this.drawGround(world.distance)
    this.drawScenery(world.distance)
    this.drawObjects(world, input, now)
    this.drawSpeedLines(world.running && !world.ending ? world.speed * world.pace : 0, f)
    this.drawParticles(f)
    ctx.restore()

    this.drawHUD(world, best, now)
    this.drawMissions(world, now)
    this.drawBanner(now)
    if (debug) this.drawDebug(world, input)
  }

  private updateCamera(world: RunnerWorld, f: number): void {
    const k = 1 - Math.pow(0.88, f)
    this.camX += (world.x * 0.85 - this.camX) * k
    // Rise with train roofs, only a little with jumps; dip on landing; small running bob
    const bob = world.grounded && world.running && !world.ending ? Math.sin(world.distance * 1.3) * 0.035 : 0
    const targetY = CAM_HEIGHT + Math.max(world.groundY, world.y * 0.35) - world.landTimer * 0.22 + bob
    this.camY += (targetY - this.camY) * (1 - Math.pow(0.85, f))
    const targetRoll = Math.max(-0.07, Math.min(0.07, -world.vx * 0.012))
    this.roll += (targetRoll - this.roll) * (1 - Math.pow(0.8, f))
    const chased = world.chaseTimer > 0 || world.ending
    this.chaser += ((chased ? 1 : 0) - this.chaser) * (1 - Math.pow(0.95, f))
  }

  // ------------------------------------------------------------------ ground

  private drawGround(distance: number): void {
    const ctx = this.ctx
    const near = GROUND_NEAR_Z
    const far = DRAW_DISTANCE

    ctx.fillStyle = this.ground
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
    for (const [color, lift, half] of RAILS) {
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

    for (const side of SIDES) {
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
        const bx = this.px, by = this.py, s = this.ps
        if (!this.project(lx - side * 0.8, 4.6, z)) continue
        ctx.globalAlpha = this.fade(z)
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
    const distance = world.distance
    const nearZ = this.camZ + NEAR + 0.2
    this.itemCount = 0
    for (const obj of world.objects) {
      if (!obj.active) continue
      const z = obj.pulled ? obj.pz : obj.s - distance
      if (z > DRAW_DISTANCE + 2) continue
      if (obj.kind === 'train') {
        this.addPieces(obj, z, Math.min(z + obj.length, DRAW_DISTANCE + 4), nearZ, false, distance)
        if (obj.ramp) this.addPieces(obj, z - RAMP_LENGTH, z, nearZ, true, distance)
        continue
      }
      if (z < this.camZ) continue
      // A coin over a train roof or a ramp goes right after the piece under it
      let key = z
      if (!obj.pulled && obj.y > COIN_Y + 0.05) {
        for (const train of world.objects) {
          if (!train.active || train.kind !== 'train' || train.lane !== obj.lane) continue
          const front = train.s - distance
          const start = train.ramp ? front - RAMP_LENGTH : front
          if (z < start || z > front + train.length) continue
          let piece = Math.floor((z + distance) / TRAIN_CHUNK) * TRAIN_CHUNK - distance
          if (z >= 0 && piece < 0) piece = 0
          key = Math.max(piece, start, nearZ) - 0.0001
          break
        }
      }
      this.addItem(obj, key, z, z, false)
    }
    const items = this.items
    const count = this.itemCount
    // Insertion sort, far first: the list is short and nearly sorted from frame to frame
    for (let i = 1; i < count; i++) {
      const item = items[i]
      let j = i - 1
      while (j >= 0 && items[j].key < item.key) {
        items[j + 1] = items[j]
        j--
      }
      items[j + 1] = item
    }

    let runnerDrawn = false
    for (let i = 0; i < count; i++) {
      const item = items[i]
      if (!runnerDrawn && item.key < 0) {
        this.drawRunner(world, input, now)
        runnerDrawn = true
      }
      this.drawItem(item, distance, now)
    }
    if (!runnerDrawn) this.drawRunner(world, input, now)
  }

  private addItem(obj: WorldObject, key: number, z0: number, z1: number, ramp: boolean): void {
    if (this.itemCount === this.items.length) this.items.push({ obj, key: 0, z0: 0, z1: 0, ramp: false })
    const item = this.items[this.itemCount++]
    item.obj = obj
    item.key = key
    item.z0 = z0
    item.z1 = z1
    item.ramp = ramp
  }

  /**
   * Cuts a train (or its ramp) from `from` to `to` into short pieces on a fixed track grid,
   * plus a cut at the runner. Sorting the pieces with everything else keeps the depth order
   * right where a long train passes other trains, coins or the runner.
   */
  private addPieces(obj: WorldObject, from: number, to: number, nearZ: number, ramp: boolean, distance: number): void {
    const lo = Math.max(from, nearZ)
    let b = to
    while (b > lo) {
      let a = Math.floor((b + distance) / TRAIN_CHUNK) * TRAIN_CHUNK - distance
      if (a >= b - 0.001) a -= TRAIN_CHUNK
      if (a < lo) a = lo
      if (b > 0 && a < 0) a = 0
      this.addItem(obj, a, a, b, ramp)
      b = a
    }
  }

  private drawItem(item: DrawItem, distance: number, now: number): void {
    const obj = item.obj
    const ctx = this.ctx
    const z = item.z0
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
        // A bouncing up arrow says "jump", like the down arrow on the duck bar
        if (z > 2 && z < 40 && this.project(laneX, 1.75 + Math.abs(Math.sin(now / 180 + obj.s)) * 0.3, z)) {
          this.upArrow(this.px, this.py, 0.42 * this.ps)
        }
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
        if (item.ramp) this.drawRampPiece(obj, item.z0, item.z1, obj.s - distance)
        else this.drawTrainPiece(obj, item.z0, item.z1, obj.s - distance)
        break
    }
    ctx.globalAlpha = 1
  }

  private upArrow(x: number, y: number, size: number): void {
    const ctx = this.ctx
    ctx.beginPath()
    ctx.moveTo(x, y - size)
    ctx.lineTo(x + size, y)
    ctx.lineTo(x + size * 0.42, y)
    ctx.lineTo(x + size * 0.42, y + size * 0.8)
    ctx.lineTo(x - size * 0.42, y + size * 0.8)
    ctx.lineTo(x - size * 0.42, y)
    ctx.lineTo(x - size, y)
    ctx.closePath()
    ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(2, size * 0.22)
    ctx.strokeStyle = INK
    ctx.stroke()
    ctx.fillStyle = '#FFD23F'
    ctx.fill()
  }

  private shadow(x: number, z: number, halfWidth: number): void {
    if (!this.project(x, 0, z)) return
    const ctx = this.ctx
    ctx.fillStyle = 'rgba(70, 40, 100, 0.22)'
    ctx.beginPath()
    ctx.ellipse(this.px, this.py, halfWidth * this.ps, 0.25 * this.ps, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  /** One piece of a train from z0 to z1; `front` is where the whole train starts. */
  private drawTrainPiece(obj: WorldObject, z0: number, z1: number, front: number): void {
    const ctx = this.ctx
    const look = TRAINS[obj.skin]
    const laneX = LANE_X[obj.lane]
    const x0 = laneX - TRAIN_WIDTH / 2
    const x1 = laneX + TRAIN_WIDTH / 2
    const h = TRAIN_HEIGHT
    const back = front + obj.length
    // Overlap the farther piece a little so no seam shows between pieces
    const zf = z1 < back - 0.01 ? z1 + 0.06 : z1

    // Sides facing the camera, with a stripe, windows and gaps between cars
    for (let i = 0; i < 2; i++) {
      const sx = i === 0 ? x0 : x1
      if (i === 0 ? this.camX >= x0 : this.camX <= x1) continue
      ctx.fillStyle = look.side
      ctx.beginPath()
      this.quad(sx, 0, z0, sx, h, z0, sx, h, zf, sx, 0, zf)
      ctx.fill()
      ctx.fillStyle = look.stripe
      ctx.beginPath()
      this.quad(sx, 1.2, z0, sx, 1.45, z0, sx, 1.45, zf, sx, 1.2, zf)
      ctx.fill()
      ctx.fillStyle = look.window
      ctx.beginPath()
      for (let wz = front + 1.4 + Math.max(0, Math.ceil((z0 - front - 1.4) / 3.3)) * 3.3; wz < z1 && wz < back - 1.6; wz += 3.3) {
        this.quad(sx, 1.75, wz, sx, 2.6, wz, sx, 2.6, wz + 1.9, sx, 1.75, wz + 1.9)
      }
      ctx.fill()
      ctx.fillStyle = 'rgba(30, 30, 60, 0.45)'
      ctx.beginPath()
      for (let gz = front + Math.max(1, Math.ceil((z0 - front) / 11)) * 11; gz < z1 && gz < back - 1; gz += 11) {
        this.quad(sx, 0.1, gz, sx, h, gz, sx, h, gz + 0.35, sx, 0.1, gz + 0.35)
      }
      ctx.fill()
    }

    // Roof, seen when the camera is above it
    if (this.camY > h) {
      ctx.fillStyle = look.roof
      ctx.beginPath()
      this.quad(x0, h, z0, x1, h, z0, x1, h, zf, x0, h, zf)
      ctx.fill()
      ctx.fillStyle = 'rgba(30, 30, 60, 0.18)'
      ctx.beginPath()
      for (let gz = front + Math.max(1, Math.ceil((z0 - front) / 11)) * 11; gz < z1 && gz < back - 1; gz += 11) {
        this.quad(x0, h, gz, x1, h, gz, x1, h, gz + 0.35, x0, h, gz + 0.35)
      }
      ctx.fill()
    }

    if (z0 === front) this.drawTrainFront(look.sprite, x0, x1, front)
  }

  /**
   * The painted face on the front of the train. The camera looks down a little, so the face
   * is a trapezoid on screen; drawing it in strips keeps its edges on the train's corners.
   */
  private drawTrainFront(sprite: string, x0: number, x1: number, z: number): void {
    const image = getSprite(sprite)
    if (!image.width) return
    const strips = 6
    const stripH = image.height / strips
    let prevLeft = 0
    let prevRight = 0
    let prevY = 0
    for (let i = 0; i <= strips; i++) {
      const y = TRAIN_HEIGHT * (1 - i / strips)
      if (!this.project(x0, y, z)) return
      const left = this.px
      const rowY = this.py
      this.project(x1, y, z)
      const right = this.px
      if (i > 0) {
        // Strip from the previous row to this one, a hair taller so no gaps show
        const x = (left + prevLeft) / 2
        const width = (right + prevRight) / 2 - x
        this.ctx.drawImage(image, 0, (i - 1) * stripH, image.width, stripH, x, prevY, width, rowY - prevY + 0.5)
      }
      prevLeft = left
      prevRight = right
      prevY = rowY
    }
  }

  /** One piece of the ramp in front of a train; `front` is the front of the train. */
  private drawRampPiece(obj: WorldObject, z0: number, z1: number, front: number): void {
    const ctx = this.ctx
    const laneX = LANE_X[obj.lane]
    const x0 = laneX - TRAIN_WIDTH / 2
    const x1 = laneX + TRAIN_WIDTH / 2
    const h = TRAIN_HEIGHT
    const start = front - RAMP_LENGTH
    const zf = z1 < front - 0.01 ? z1 + 0.06 : z1
    const y0 = h * (z0 - start) / RAMP_LENGTH
    const yf = h * (zf - start) / RAMP_LENGTH

    // Side triangles
    ctx.fillStyle = '#C9CCE0'
    ctx.beginPath()
    if (this.camX < x0) this.quad(x0, 0, z0, x0, y0, z0, x0, yf, zf, x0, 0, zf)
    if (this.camX > x1) this.quad(x1, 0, z0, x1, y0, z0, x1, yf, zf, x1, 0, zf)
    ctx.fill()

    // Sloped top with yellow treads
    ctx.fillStyle = '#E4E6F2'
    ctx.beginPath()
    this.quad(x0, y0, z0, x1, y0, z0, x1, yf, zf, x0, yf, zf)
    ctx.fill()
    ctx.fillStyle = '#FFD23F'
    ctx.beginPath()
    for (let i = 1; i < 8; i++) {
      const t0 = i / 8
      const t1 = t0 + 0.04
      const za = start + t0 * RAMP_LENGTH
      if (za < z0 || za >= z1) continue
      this.quad(x0, h * t0, za, x1, h * t0, za, x1, h * t1, start + t1 * RAMP_LENGTH, x0, h * t1, start + t1 * RAMP_LENGTH)
    }
    ctx.fill()
  }

  // ------------------------------------------------------------------ runner

  private drawRunner(world: RunnerWorld, input: PoseInput, now: number): void {
    const ctx = this.ctx

    // Shadow on whatever is below, smaller when high up
    if (this.project(world.x, world.groundY + 0.02, 0)) {
      const air = clamp(1 - (world.y - world.groundY) / 4, 0, 1)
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

    let glow = GLOWS[this.save.data.glow]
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
      // Scale the camera frame so the standing body is bodyH tall, feet on the runner position.
      // When the camera does not see the feet, put the bottom of the picture on the ground
      // instead, so the player stands on the track and does not float.
      const frameH = bodyH / (input.torso * BODY_TORSOS)
      const frameW = frameH * this.cameraAspect()
      ctx.beginPath()
      ctx.rect(-bodyH * 0.85, -bodyH * 1.7, bodyH * 1.7, bodyH * 1.84)
      ctx.clip()
      const feetInFrame = Math.min(input.baseFeetY, 1)
      const centerX = -(input.bodyX - 0.5) * frameW
      const top = -feetInFrame * frameH
      const hat = this.save.data.hat
      if (!hat) {
        drawPlayer(ctx, this.body, centerX, top, frameH, glow)
      } else if (displayMode() === 'avatar') {
        // The robot wears the runner costume, drawn as the Avatar mode draws its own costumes
        drawAvatars(ctx, centerX, top, frameH, glow, hat)
      } else {
        // Camera and Shadow mode: the costume sits on the player's own head or shoulders
        const left = centerX - frameW / 2
        drawCostumeOnBody(ctx, hat, input.points, true, left, top, frameW, frameH)
        drawPlayer(ctx, this.body, centerX, top, frameH, glow)
        drawCostumeOnBody(ctx, hat, input.points, false, left, top, frameW, frameH)
      }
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
    const caught = world.ending
    const catchT = caught ? clamp(world.endTimer / 0.7, 0, 1) : 0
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
    if (speed <= 0) return
    const strength = 0.45 * clamp(speed / 11, 0, 1) + 0.55 * clamp((speed - 11) / 8, 0, 1)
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
      if (line.r < 0.35) continue
      const dx = Math.cos(line.angle)
      const dy = Math.sin(line.angle)
      const r0 = line.r * reach
      const r1 = r0 + 90 + line.speed * 60
      ctx.globalAlpha = 0.9 * strength * clamp((line.r - 0.35) / 0.3, 0, 1)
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

    // Coins; the coin pops when one is picked up
    if (world.coins > this.shownCoins) this.coinAt = now
    this.shownCoins = world.coins
    const coinPop = 1 + 0.4 * clamp(1 - (now - this.coinAt) / 250, 0, 1)
    ctx.font = COIN_FONT
    ctx.textAlign = 'right'
    const coinText = world.coins.toString()
    drawOutlinedText(ctx, coinText, right, 70, '#FFD23F', 6)
    drawSprite(ctx, 'coin', right - ctx.measureText(coinText).width - 24, 86, 36 * coinPop)
    ctx.font = SMALL_FONT
    drawOutlinedText(ctx, t('best', { n: best }), right, 108, 'rgba(255, 255, 255, 0.95)', 4)

    // Hearts, top left; a lost heart swells and fades
    if (world.hearts < this.shownHearts) this.heartLostAt = now
    this.shownHearts = world.hearts
    const lost = (now - this.heartLostAt) / 700
    // A soft pill behind the hearts keeps the empty ones readable over bright buildings
    ctx.fillStyle = 'rgba(43, 45, 91, 0.35)'
    ctx.beginPath()
    ctx.roundRect(8, 14, 144, 48, 24)
    ctx.fill()
    for (let i = 0; i < 3; i++) {
      let size = 42
      ctx.globalAlpha = i < world.hearts ? 1 : 0.3
      if (i === world.hearts && lost < 1) {
        size *= 1 + 0.6 * Math.sin(lost * Math.PI)
        ctx.globalAlpha = 1 - 0.75 * lost
      }
      drawSprite(ctx, 'heart', 36 + i * 44, 38, size)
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

    // Help for the first obstacles and for power-ups, under the score so they never overlap
    if (world.hintTimer > 0 && world.hint) {
      const timer = world.hintTimer
      const hint = t(world.hint)
      ctx.font = HINT_FONT
      if (hint !== this.hintText) {
        this.hintText = hint
        this.hintWidth = ctx.measureText(hint).width + 24
      }
      const fit = Math.min(1, (this.width - 32) / this.hintWidth)
      const pop = (1 + Math.max(0, timer - 1.2) * 1.5) * fit
      ctx.save()
      ctx.globalAlpha = clamp(timer / 0.3, 0, 1)
      ctx.translate(this.cx, Math.max(175, this.height * 0.22))
      ctx.scale(pop, pop)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, hint, 0, 0, '#FFD23F', 10)
      ctx.restore()
    }
  }

  /**
   * The three missions. Before the run: a card with what to do and the coins each pays.
   * During the run: a small count for each, with a check mark when it is done.
   */
  private drawMissions(world: RunnerWorld, now: number): void {
    const missions = this.missions.active
    if (missions.length === 0) return
    const ctx = this.ctx
    ctx.textBaseline = 'middle'
    if (!world.running) {
      const portrait = this.height > this.width
      const room = portrait ? this.width - 32 : Math.min(this.width * 0.42, CARD_WIDTH)
      const fit = Math.min(1, room / CARD_WIDTH)
      const height = 52 + missions.length * CARD_ROW
      // Portrait: under the "step back" hint, which sits at a third of the height
      const top = portrait ? this.height * 0.32 + 70 : 140
      ctx.save()
      ctx.translate(16, top)
      ctx.scale(fit, fit)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
      ctx.strokeStyle = INK
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.roundRect(0, 0, CARD_WIDTH, height, 20)
      ctx.fill()
      ctx.stroke()
      ctx.textAlign = 'left'
      ctx.font = MISSION_TITLE_FONT
      ctx.fillStyle = INK
      ctx.fillText(t('missions'), 16, 26)
      missions.forEach((mission, i) => {
        const y = 52 + i * CARD_ROW + CARD_ROW / 2 - 6
        const info = MISSIONS[mission.saved.kind]
        this.missionIcon(info.icon, 32, y, 30)
        ctx.textAlign = 'left'
        ctx.font = MISSION_FONT
        ctx.fillStyle = INK
        // A long text (Serbian) gets a smaller font, so it stays clear of the reward
        const text = missionText(mission.saved)
        const size = Math.floor(MISSION_FONT_SIZE * Math.min(1, MISSION_TEXT_ROOM / ctx.measureText(text).width))
        if (size < MISSION_FONT_SIZE) ctx.font = `800 ${size}px ${FONT_FAMILY}`
        ctx.fillText(text, 56, y)
        ctx.textAlign = 'right'
        ctx.font = MISSION_COUNT_FONT
        ctx.fillStyle = '#E89A00'
        ctx.fillText(`+${mission.saved.reward}`, CARD_WIDTH - 40, y)
        drawSprite(ctx, 'coin', CARD_WIDTH - 24, y, 22)
      })
      ctx.restore()
      return
    }

    ctx.font = MISSION_COUNT_FONT
    let y = 156
    for (const mission of missions) {
      this.missionPill(mission, 12, y, now)
      y += 40
    }
  }

  private missionPill(mission: ActiveMission, x: number, y: number, now: number): void {
    const ctx = this.ctx
    const { goal, kind, done } = mission.saved
    const text = done ? '✓' : `${mission.progress}/${goal}`
    const width = 50 + ctx.measureText(text).width
    // A mission done now pops for a moment
    const since = now - mission.doneAt
    const pop = mission.doneNow && since < 500 ? 1 + 0.25 * Math.sin((since / 500) * Math.PI) : 1
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(pop, pop)
    ctx.fillStyle = done ? '#3DBE7A' : 'rgba(43, 45, 91, 0.6)'
    ctx.beginPath()
    ctx.roundRect(0, -16, width, 32, 16)
    ctx.fill()
    this.missionIcon(MISSIONS[kind].icon, 18, 0, 24)
    ctx.textAlign = 'left'
    ctx.fillStyle = '#FFFFFF'
    ctx.fillText(text, 36, 1)
    ctx.restore()
  }

  /** A mission's sprite; the bar and the train are wide pictures, so they keep their shape. */
  private missionIcon(name: string, x: number, y: number, size: number): void {
    const image = getSprite(name)
    if (image.width > image.height * 1.2) {
      const h = size * (image.height / image.width)
      this.ctx.drawImage(image, x - size / 2, y - h / 2, size, h)
    } else {
      drawSprite(this.ctx, name, x, y, size)
    }
  }

  private drawBanner(now: number): void {
    const t = (now - this.bannerAt) / BANNER_MS
    if (t < 0 || t >= 1 || !this.bannerText) return
    const ctx = this.ctx
    const pop = 1 + Math.max(0, 0.3 - t * 3)
    ctx.save()
    ctx.globalAlpha = clamp((1 - t) / 0.15, 0, 1)
    ctx.translate(this.cx, Math.max(260, this.height * 0.44))
    ctx.font = BANNER_FONT
    ctx.scale(pop, pop)
    const fit = Math.min(1, (this.width - 32) / (ctx.measureText(this.bannerText).width + 24))
    ctx.scale(fit, fit)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, this.bannerText, 0, 0, this.bannerColor, 9)
    if (this.bannerSmall) {
      ctx.font = BANNER_SMALL_FONT
      drawOutlinedText(ctx, this.bannerSmall, 0, 42, '#FFFFFF', 6)
    }
    ctx.restore()
  }

  private drawDebug(world: RunnerWorld, input: PoseInput): void {
    const ctx = this.ctx
    ctx.font = '14px monospace'
    ctx.fillStyle = 'lime'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const lines = [
      // i18n-ignore
      `lane ${world.lane} x ${world.x.toFixed(2)} y ${world.y.toFixed(2)} ground ${world.groundY.toFixed(2)}`,
      // i18n-ignore
      `body x ${input.bodyX.toFixed(2)} rise ${input.rise.toFixed(2)} drop ${input.drop.toFixed(2)} duck ${input.ducking}`,
      // i18n-ignore
      `arms only ${input.armsOnly} lean ${input.lean.toFixed(2)} feet hidden ${(input.feetHiddenMs / 1000).toFixed(1)} s`,
      // i18n-ignore
      `speed ${world.speed.toFixed(1)} m/s  distance ${world.distance.toFixed(0)} m`
    ]
    lines.forEach((line, i) => ctx.fillText(line, 90, this.height * 0.5 + i * 18))
  }
}
