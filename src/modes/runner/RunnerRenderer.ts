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
import { t, type TextKey } from './text'
import { drawAvatars } from '../../renderer/avatar'
import type { BodyLayers } from '../../renderer/body'
import { displayMode, drawPlayer } from '../../renderer/player'
import { artImage, preloadArt } from '../../game/art'
import { Billboard } from './billboards'
import { BACK_BOTTOM, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, INK, Shake, type Viewport } from '../../renderer/canvas'
import { drawSprite, getSprite } from '../../renderer/sprites'
import { FRAME_MS } from '../../game/types'
import { clamp } from '../../game/math'
import { calm, particles, textScale } from '../../game/access'

// Camera: behind the runner and a little above a train roof, so trains read as boxes, not walls.
const CAM_BACK = 5.4
const CAM_HEIGHT = 4.4
const FOV_Y = (65 * Math.PI) / 180
const HORIZON = 0.27          // horizon line, fraction of the screen height from the top
const CENTER = 0.42           // optical center, fraction of the screen height
const NEAR = 0.4              // m in front of the camera
const GROUND_NEAR_Z = -CAM_BACK + NEAR + 0.05   // nearest ground row in front of the camera
const TRAIN_CHUNK = 4         // m; trains are drawn in pieces this long so the depth order holds

const FOG: readonly number[] = [220, 238, 255]
const SKY_TOP = '#58B9F0'
const BED = '#B8A9D4'
const LANE_BED = '#A193C2'
const SLEEPER = '#E9A36F'
const RAIL = '#F6F7FB'
const RAIL_SHADE = '#7E74A0'
const FENCE = '#FFFFFF'

const SLEEPER_STEP = 1.5
/** One building on each side of the street every BUILDING_STEP m, from BUILDING_INNER m out. */
const BUILDING_STEP = 13
const BUILDING_INNER = 8.5
const PALM_X = 7.2
const PALM_HEIGHT = 6
const LAMP_STEP = 12
const LAMP_X = 6
const LAMP_HEIGHT = 4.6
const FENCE_X = 4.7
const POST_STEP = 2.5
/** Buildings, palms and lamps show this far, and fade in over the last SCENERY_FADE m. */
const SCENERY_DISTANCE = 140
const SCENERY_FADE = 30
/** Below the horizon, the haze color of the land picture turns into the ground color over this height. */
const HAZE_BAND = 80

/**
 * Paint of each train skin (`skin` in RunnerState): its front picture, a sprite for the front
 * while that picture loads, and the colors of its sides and roof, taken from the picture.
 */
const TRAINS = [
  { art: 'runner/train-a.webp', sprite: 'rr-train-a', side: '#3FAFBC', roof: '#86D6DE', stripe: '#E7BD40', window: '#2B2D5B' },
  { art: 'runner/train-b.webp', sprite: 'rr-train-b', side: '#EE8162', roof: '#FFB89E', stripe: '#F4F1EE', window: '#2B2D5B' },
  { art: 'runner/train-c.webp', sprite: 'rr-train-a', side: '#B48AE1', roof: '#D9C2F6', stripe: '#52BE8E', window: '#2B2D5B' }
] as const

const POWER_GLOW: Record<PowerKind, string> = {
  magnet: 'rgba(255, 90, 90, 0.95)',
  double: 'rgba(255, 196, 40, 0.95)',
  sneakers: 'rgba(47, 227, 210, 0.95)',
  shield: 'rgba(74, 155, 255, 0.95)'
}
const POWER_ORDER: PowerKind[] = ['shield', 'magnet', 'double', 'sneakers']

/** A HUD font, `size` px times the "Bigger text" factor. */
function hudFont(weight: number, size: number): string {
  return `${weight} ${size * textScale()}px ${FONT_FAMILY}`
}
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
/** Half of one blink (hit, power-up ending): a full on/off cycle lasts 400 ms, under 3 a second. */
const BLINK_HALF_MS = 200
/** Seated play: the obstacle hints say what the arms do. */
const SEATED_HINTS: Partial<Record<TextKey, TextKey>> = {
  'hint.jump': 'hint.handsUp',
  'hint.duck': 'hint.handsDown'
}

const MAX_PARTICLES = 90
const SPEED_LINES = 26

const RAILS = [[RAIL_SHADE, 0, 0.09], [RAIL, 0.06, 0.055]] as const
const SIDES = [-1, 1] as const

/** Building look from its index: same building every time it comes into view. */
function hash(k: number, side: number): number {
  const v = Math.sin(k * 12.9898 + side * 78.233) * 43758.5453
  return v - Math.floor(v)
}

function rgb([r, g, b]: readonly number[], alpha = 1): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`
}

function mix(from: readonly number[], to: readonly number[], t: number): number[] {
  return from.map((c, i) => c + (to[i] - c) * t)
}

/** Mean color of one row of device pixels, `width` long from (x, y). */
function rowColor(ctx: CanvasRenderingContext2D, x: number, y: number, width: number): number[] {
  const data = ctx.getImageData(Math.round(x), Math.round(y), Math.max(1, Math.round(width)), 1).data
  const sum = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    sum[0] += data[i]
    sum[1] += data[i + 1]
    sum[2] += data[i + 2]
  }
  const count = data.length / 4
  return sum.map((c) => c / count)
}

/** A painted sky layer of one land, and the haze color where its picture meets the horizon. */
interface Sky {
  theme: number
  layer: HTMLCanvasElement
  /** False when the land picture had not arrived: paint again once it has. */
  painted: boolean
  haze: readonly number[]
}

/** Something along the street, sorted far to near: a building or palm picture, or a lamp (art null). */
interface StreetItem {
  art: Billboard | null
  x: number
  z: number
  height: number
  flip: boolean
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

/** Projected street in the renderer trial. The player and anything nearer stay on the HUD canvas. */
export interface RunnerTrack {
  sky(layer: HTMLCanvasElement, alpha: number): void
  roll(x: number, y: number, dx: number, dy: number, angle: number): void
  quad(color: string, alpha: number, ax: number, ay: number, bx: number, by: number,
    cx: number, cy: number, dx: number, dy: number): void
  haze(width: number, top: number, fog: number, clear: number, from: string, to: string): void
  image(source: HTMLCanvasElement | HTMLImageElement, alpha: number, x: number, y: number,
    w: number, h: number, flip?: boolean, strip?: number, strips?: number): void
  lamp(alpha: number, bx: number, by: number, x: number, y: number, scale: number): void
  oval(color: string, alpha: number, x: number, y: number, rx: number, ry: number): void
  arrow(alpha: number, x: number, y: number, size: number): void
  submit(): void
}

export const runnerArt = [
  ...THEMES.flatMap((theme) => [`scenes/${theme.scene}.webp`, ...theme.buildings.map((b) => b.art)]),
  ...TRAINS.map((train) => train.art)
]

export function paintArrow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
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
  /** Device pixels per screen unit. */
  private pixel = 1
  private view: Viewport | null = null
  /** The top of the HUD column on the left (hearts, power-ups, missions): below the Back button. */
  private hudTop = BACK_BOTTOM + 6
  /** The sky layer of the land, and of the land before it while the new one fades in. */
  private sky: Sky | null = null
  private oldSky: Sky | null = null
  private skyAt = -1e9
  private ground = rgb(THEMES[0].ground)
  /** Haze color at the horizon, from the land picture. */
  private haze: readonly number[] = FOG
  /** The ground color of the land, also while a new land fades in. */
  private groundRgb: readonly number[] = THEMES[0].ground
  /** The buildings of each land (themes.ts), the beach palm and the train fronts. */
  private readonly buildings = THEMES.map((theme) => theme.buildings.map((b) => Billboard.art(b.art)))
  private readonly palm = Billboard.sprite('volley-palm')
  private readonly trainFronts = TRAINS.map((train) => Billboard.art(train.art))
  private readonly street: StreetItem[] = []
  private streetCount = 0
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
  private hintFont = ''
  private hintWidth = 0
  /** "I play sitting down" for this round (set by the mode in reset). */
  seated = false
  private bannerText = ''
  private bannerSmall = ''
  private bannerColor = '#FFD23F'
  private bannerAt = -1e9

  // Result of project()
  private px = 0
  private py = 0
  private ps = 0
  private track?: RunnerTrack
  private quadColor = ''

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
  }

  /** Starts to load the land pictures, the buildings and the train fronts. */
  preload(): void {
    preloadArt(...runnerArt)
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.hudTop = view.safe.top + BACK_BOTTOM + 6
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
    this.pixel = view.dpr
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

  /**
   * The sky layer of one land (themes.ts), 80 px larger than the view for the roll and shake.
   * The land picture covers the sky with its row `base` on the horizon. Below the horizon, the
   * color of that row turns into the ground color, so the picture runs on into the street.
   */
  private paintSky(theme: number): Sky {
    const view = this.view!
    const { base, ground, scene } = THEMES[theme]
    const image = artImage(`scenes/${scene}.webp`)
    const horizon = this.horizonY + 40   // the layer is drawn 40 px above its origin, for roll room
    let haze = FOG
    const layer = createLayer({ ...view, width: view.width + 80, height: view.height + 80 }, (ctx, width, height) => {
      if (image) {
        const scale = Math.max(width / image.naturalWidth, horizon / (base * image.naturalHeight))
        const w = image.naturalWidth * scale
        const h = image.naturalHeight * scale
        ctx.drawImage(image, (width - w) / 2, horizon - base * h, w, h)
        haze = rowColor(ctx, width * 0.25 * view.dpr, (horizon - 3) * view.dpr, width * 0.5 * view.dpr)
      } else {
        this.paintDrawnSky(ctx, width, horizon)
      }
      const below = ctx.createLinearGradient(0, horizon, 0, horizon + HAZE_BAND)
      below.addColorStop(0, rgb(haze))
      below.addColorStop(1, rgb(ground))
      ctx.fillStyle = below
      ctx.fillRect(0, horizon, width, height - horizon)
    }, { opaque: true })
    return { theme, layer, painted: image !== null, haze }
  }

  /** The sky while the land picture loads: a gradient, clouds and a far city in the haze. */
  private paintDrawnSky(ctx: CanvasRenderingContext2D, width: number, horizon: number): void {
    const sky = ctx.createLinearGradient(0, 0, 0, horizon)
    sky.addColorStop(0, SKY_TOP)
    sky.addColorStop(1, rgb(FOG))
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, horizon + 1)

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
    } else if (!this.sky.painted && artImage(`scenes/${THEMES[theme].scene}.webp`)) {
      // The picture arrived after the first paint
      this.sky = this.paintSky(theme)
    }
    const ctx = this.ctx
    const old = this.oldSky
    const fade = old ? clamp((now - this.skyAt) / SKY_FADE_MS, 0, 1) : 1
    if (old && fade < 1) {
      if (this.track) this.track.sky(old.layer, 1)
      else drawLayer(ctx, old.layer, -40, -40)
      ctx.globalAlpha = fade
      this.groundRgb = mix(THEMES[old.theme].ground, THEMES[theme].ground, fade)
      this.haze = mix(old.haze, this.sky.haze, fade)
    } else {
      this.oldSky = null
      this.groundRgb = THEMES[theme].ground
      this.haze = this.sky.haze
    }
    this.ground = rgb(this.groundRgb)
    if (this.track) this.track.sky(this.sky.layer, fade)
    else drawLayer(ctx, this.sky.layer, -40, -40)
    ctx.globalAlpha = 1
  }

  triggerShake(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  /** Bursts at runner-space points (flat x, y, z triples). */
  burst(points: number[], colors: readonly string[], count: number, size: number): void {
    const shown = particles(count)
    for (let i = 0; i < points.length; i += 3) {
      if (!this.project(points[i], points[i + 1], points[i + 2])) continue
      for (let j = 0; j < shown; j++) {
        const p = this.particles.find(q => !q.active)
        if (!p) return
        const angle = (Math.PI * 2 * j) / shown + Math.random() * 0.4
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

  private beginQuads(color: string): void {
    if (this.track) this.quadColor = color
    else {
      this.ctx.fillStyle = color
      this.ctx.beginPath()
    }
  }

  private endQuads(): void {
    if (!this.track) this.ctx.fill()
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
    if (this.track) {
      this.track.quad(this.quadColor, ctx.globalAlpha, ax, ay, bx, by, cx, cy, this.px, this.py)
      return
    }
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

  render(world: RunnerWorld, input: PoseInput, now: number, best: number, debug: boolean, track?: RunnerTrack): void {
    const ctx = this.ctx
    this.track = track
    if (track) ctx.clearRect(0, 0, this.width, this.height)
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
    track?.roll(this.cx, pivotY, this.shake.x, this.shake.y, this.roll)

    this.drawGround(world.distance)
    this.drawScenery(world.distance)
    this.drawObjects(world, input, now)
    // Calm effects: no speed lines streaming past the edges
    this.drawSpeedLines(world.running && !world.ending && !calm() ? world.speed * world.pace : 0, f)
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
    // Calm effects: no running bob, landing dip or roll of the whole view
    const still = calm()
    const bob = world.grounded && world.running && !world.ending && !still ? Math.sin(world.distance * 1.3) * 0.035 : 0
    const dip = still ? 0 : world.landTimer * 0.22
    const targetY = CAM_HEIGHT + Math.max(world.groundY, world.y * 0.35) - dip + bob
    this.camY += (targetY - this.camY) * (1 - Math.pow(0.85, f))
    const targetRoll = still ? 0 : Math.max(-0.07, Math.min(0.07, -world.vx * 0.012))
    this.roll += (targetRoll - this.roll) * (1 - Math.pow(0.8, f))
    const chased = world.chaseTimer > 0 || world.ending
    this.chaser += ((chased ? 1 : 0) - this.chaser) * (1 - Math.pow(0.95, f))
  }

  // ------------------------------------------------------------------ ground

  private drawGround(distance: number): void {
    const ctx = this.ctx
    const near = GROUND_NEAR_Z
    const far = DRAW_DISTANCE

    // The ground reaches the horizon; the track ends at DRAW_DISTANCE under the haze
    if (this.track) {
      const l = -this.width, r = 2 * this.width, t = this.horizonY, b = t + this.height * 2
      this.track.quad(this.ground, 1, l, t, r, t, r, b, l, b)
    } else {
      ctx.fillStyle = this.ground
      ctx.fillRect(-this.width, this.horizonY, this.width * 3, this.height * 2)
    }

    this.beginQuads(BED)
    this.groundRect(-4.4, 4.4, near, far)
    this.endQuads()

    this.beginQuads(LANE_BED)
    for (const x of LANE_X) this.groundRect(x - 1.05, x + 1.05, near, far)
    this.endQuads()

    // Sleepers scroll with the distance run
    this.beginQuads(SLEEPER)
    const first = Math.ceil((distance + near) / SLEEPER_STEP) * SLEEPER_STEP - distance
    for (let z = first; z < far; z += SLEEPER_STEP) {
      for (const x of LANE_X) this.groundRect(x - 1.15, x + 1.15, z, z + 0.34)
    }
    this.endQuads()

    // Rails: a shadow line and a bright top
    for (const [color, lift, half] of RAILS) {
      this.beginQuads(color)
      for (const x of LANE_X) {
        this.groundRect(x - 0.75 - half, x - 0.75 + half, near, far, lift)
        this.groundRect(x + 0.75 - half, x + 0.75 + half, near, far, lift)
      }
      this.endQuads()
    }

    // The far ground and the end of the track fade into the haze of the land picture
    if (this.project(0, 0, far - FADE_DISTANCE)) {
      const clearY = this.py
      this.project(0, 0, far)
      const fogY = this.py
      const top = this.horizonY
      const end = mix(this.haze, this.groundRgb, 0.35)
      if (this.track) return this.track.haze(this.width, top, fogY, clearY, rgb(this.haze), rgb(end))
      const haze = ctx.createLinearGradient(0, top, 0, clearY)
      haze.addColorStop(0, rgb(this.haze))
      haze.addColorStop(clamp((fogY - top) / (clearY - top), 0, 1), rgb(end))
      haze.addColorStop(1, rgb(end, 0))
      ctx.fillStyle = haze
      ctx.fillRect(-this.width, top, this.width * 3, clearY - top)
    }
  }

  /**
   * Buildings (themes.ts), beach palms and lamp posts along both sides of the street, far to
   * near, then the fences. A building or palm is a picture that stands upright and faces the
   * camera; it grows as it comes closer. Only the ones on screen are drawn.
   */
  private drawScenery(distance: number): void {
    const ctx = this.ctx
    this.streetCount = 0
    const nearZ = this.camZ + NEAR + 0.3
    const firstK = Math.floor((distance + nearZ) / BUILDING_STEP)
    const lastK = Math.floor((distance + SCENERY_DISTANCE) / BUILDING_STEP)
    for (const side of SIDES) {
      for (let k = lastK; k >= firstK; k--) {
        // The land of the building's own place: the next land's street shows before you arrive
        const theme = themeAt(Math.max(0, k * BUILDING_STEP))
        const looks = THEMES[theme].buildings
        const pick = Math.floor(hash(k, side) * looks.length)
        const art = this.buildings[theme][pick]
        const height = looks[pick].height * (0.88 + hash(k, side + 7) * 0.24)
        const width = height * art.aspect
        const z = k * BUILDING_STEP + 1 - distance
        if (width > 0) this.addStreet(art, side * (BUILDING_INNER + width / 2), z, height, side > 0)
        if (THEMES[theme].palms && hash(k, side + 3) > 0.3) {
          this.addStreet(this.palm, side * PALM_X, z + BUILDING_STEP / 2, PALM_HEIGHT * (0.85 + hash(k, side + 5) * 0.3), side > 0)
        }
      }
      const firstLamp = Math.ceil((distance + nearZ) / LAMP_STEP) * LAMP_STEP - distance
      for (let z = firstLamp; z < SCENERY_DISTANCE; z += LAMP_STEP) this.addStreet(null, side * LAMP_X, z, LAMP_HEIGHT, side > 0)
    }

    const items = this.street
    const count = this.streetCount
    // Insertion sort, far first
    for (let i = 1; i < count; i++) {
      const item = items[i]
      let j = i - 1
      while (j >= 0 && items[j].z < item.z) {
        items[j + 1] = items[j]
        j--
      }
      items[j + 1] = item
    }
    // A little room past the screen edges, for the roll
    const margin = this.width * 0.1
    for (let i = 0; i < count; i++) {
      const item = items[i]
      if (item.z < nearZ || item.z > SCENERY_DISTANCE || !this.project(item.x, 0, item.z)) continue
      ctx.globalAlpha = clamp((SCENERY_DISTANCE - item.z) / SCENERY_FADE, 0, 1)
      if (!item.art) {
        this.drawLamp(item.x, item.z, item.height, item.flip ? -1 : 1)
        continue
      }
      const h = item.height * this.ps
      const w = h * item.art.aspect
      const left = this.px - w / 2
      if (left > this.width + margin || left + w < -margin || this.py - h > this.height) continue
      if (this.track) {
        const image = item.art.copy(w * this.pixel)
        if (image) this.track.image(image, ctx.globalAlpha, left, this.py - h, w, h, item.flip)
      } else item.art.draw(ctx, left, this.py - h, w, h, this.pixel, item.flip)
    }
    ctx.globalAlpha = 1

    for (const side of SIDES) {
      // Fence along the track: posts and a top rail
      const fx = side * FENCE_X
      this.beginQuads(FENCE)
      this.quad(fx, 0.75, GROUND_NEAR_Z, fx, 0.95, GROUND_NEAR_Z, fx, 0.95, DRAW_DISTANCE, fx, 0.75, DRAW_DISTANCE)
      const firstPost = Math.ceil((distance + GROUND_NEAR_Z) / POST_STEP) * POST_STEP - distance
      for (let z = firstPost; z < DRAW_DISTANCE; z += POST_STEP) {
        this.quad(fx, 0, z, fx, 1.05, z, fx, 1.05, z + 0.18, fx, 0, z + 0.18)
      }
      this.endQuads()
    }
  }

  private addStreet(art: Billboard | null, x: number, z: number, height: number, flip: boolean): void {
    if (this.streetCount === this.street.length) this.street.push({ art, x, z, height, flip })
    const item = this.street[this.streetCount++]
    item.art = art
    item.x = x
    item.z = z
    item.height = height
    item.flip = flip
  }

  /**
   * A lamp post whose foot is at the projected point, `height` m tall, with its arm toward
   * the track (`toward` -1 left, +1 right).
   */
  private drawLamp(x: number, z: number, height: number, toward: number): void {
    const ctx = this.ctx
    const bx = this.px, by = this.py, s = this.ps
    if (!this.project(x + toward * 0.8, height, z)) return
    if (this.track) return this.track.lamp(ctx.globalAlpha, bx, by, this.px, this.py, s)
    ctx.strokeStyle = '#6C6A9C'
    ctx.lineCap = 'round'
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

  private trackSprite(name: string, size: number, spin = 1): void {
    if (this.track) {
      const w = size * spin
      this.track.image(getSprite(name), this.ctx.globalAlpha, this.px - w / 2, this.py - size / 2, w, size)
    } else drawSprite(this.ctx, name, this.px, this.py, size, 0, spin)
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
        this.trackSprite('coin', size, spin)
        break
      }
      case 'power': {
        if (!this.project(laneX, obj.y + Math.sin(now / 250) * 0.12, z)) break
        const size = 1.25 * this.ps
        const radius = size * (0.62 + Math.sin(now / 150) * 0.05)
        this.oval('rgba(255, 255, 255, 0.35)', radius, radius)
        this.trackSprite(POWER_SPRITES[obj.power], size)
        break
      }
      case 'hurdle': {
        this.shadow(laneX, z, 1.2)
        if (!this.project(laneX, 0.58, z)) break
        this.trackSprite('barrier', 2.75 * this.ps)
        // A bouncing up arrow says "jump", like the down arrow on the duck bar
        if (z > 2 && z < 40 && this.project(laneX, 1.75 + Math.abs(Math.sin(now / 180 + obj.s)) * 0.3, z)) {
          if (this.track) this.track.arrow(ctx.globalAlpha, this.px, this.py, 0.42 * this.ps)
          else paintArrow(ctx, this.px, this.py, 0.42 * this.ps)
        }
        break
      }
      case 'bar': {
        this.shadow(laneX, z, 1.25)
        if (!this.project(laneX - 1.2, BAR_HEIGHT, z)) break
        const left = this.px, top = this.py
        this.project(laneX + 1.2, 0, z)
        if (this.track) this.track.image(getSprite('rr-bar'), ctx.globalAlpha, left, top, this.px - left, this.py - top)
        else ctx.drawImage(getSprite('rr-bar'), left, top, this.px - left, this.py - top)
        break
      }
      case 'train':
        if (item.ramp) this.drawRampPiece(obj, item.z0, item.z1, obj.s - distance)
        else this.drawTrainPiece(obj, item.z0, item.z1, obj.s - distance)
        break
    }
    ctx.globalAlpha = 1
  }

  private shadow(x: number, z: number, halfWidth: number): void {
    if (!this.project(x, 0, z)) return
    this.oval('rgba(70, 40, 100, 0.22)', halfWidth * this.ps, 0.25 * this.ps)
  }

  private oval(color: string, rx: number, ry: number): void {
    const ctx = this.ctx
    if (this.track) return this.track.oval(color, ctx.globalAlpha, this.px, this.py, rx, ry)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(this.px, this.py, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  /** One piece of a train from z0 to z1; `front` is where the whole train starts. */
  private drawTrainPiece(obj: WorldObject, z0: number, z1: number, front: number): void {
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
      this.beginQuads(look.side)
      this.quad(sx, 0, z0, sx, h, z0, sx, h, zf, sx, 0, zf)
      this.endQuads()
      this.beginQuads(look.stripe)
      this.quad(sx, 1.2, z0, sx, 1.45, z0, sx, 1.45, zf, sx, 1.2, zf)
      this.endQuads()
      this.beginQuads(look.window)
      for (let wz = front + 1.4 + Math.max(0, Math.ceil((z0 - front - 1.4) / 3.3)) * 3.3; wz < z1 && wz < back - 1.6; wz += 3.3) {
        this.quad(sx, 1.75, wz, sx, 2.6, wz, sx, 2.6, wz + 1.9, sx, 1.75, wz + 1.9)
      }
      this.endQuads()
      this.beginQuads('rgba(30, 30, 60, 0.45)')
      for (let gz = front + Math.max(1, Math.ceil((z0 - front) / 11)) * 11; gz < z1 && gz < back - 1; gz += 11) {
        this.quad(sx, 0.1, gz, sx, h, gz, sx, h, gz + 0.35, sx, 0.1, gz + 0.35)
      }
      this.endQuads()
    }

    // Roof, seen when the camera is above it
    if (this.camY > h) {
      this.beginQuads(look.roof)
      this.quad(x0, h, z0, x1, h, z0, x1, h, zf, x0, h, zf)
      this.endQuads()
      this.beginQuads('rgba(30, 30, 60, 0.18)')
      for (let gz = front + Math.max(1, Math.ceil((z0 - front) / 11)) * 11; gz < z1 && gz < back - 1; gz += 11) {
        this.quad(x0, h, gz, x1, h, gz, x1, h, gz + 0.35, x0, h, gz + 0.35)
      }
      this.endQuads()
    }

    if (z0 === front) this.drawTrainFront(obj.skin, x0, x1, front)
  }

  /**
   * The painted face on the front of the train (its picture, or its sprite while the picture
   * loads). The camera looks down a little, so the face is a trapezoid on screen; drawing it
   * in strips keeps its edges on the train's corners.
   */
  private drawTrainFront(skin: number, x0: number, x1: number, z: number): void {
    if (!this.project(x0, TRAIN_HEIGHT, z)) return
    const top = this.px
    this.project(x1, TRAIN_HEIGHT, z)
    const image = this.trainFronts[skin].copy((this.px - top) * this.pixel) ?? getSprite(TRAINS[skin].sprite)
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
        const height = rowY - prevY + 0.5
        if (this.track) this.track.image(image, this.ctx.globalAlpha, x, prevY, width, height, false, i - 1, strips)
        else this.ctx.drawImage(image, 0, (i - 1) * stripH, image.width, stripH, x, prevY, width, height)
      }
      prevLeft = left
      prevRight = right
      prevY = rowY
    }
  }

  /** One piece of the ramp in front of a train; `front` is the front of the train. */
  private drawRampPiece(obj: WorldObject, z0: number, z1: number, front: number): void {
    const laneX = LANE_X[obj.lane]
    const x0 = laneX - TRAIN_WIDTH / 2
    const x1 = laneX + TRAIN_WIDTH / 2
    const h = TRAIN_HEIGHT
    const start = front - RAMP_LENGTH
    const zf = z1 < front - 0.01 ? z1 + 0.06 : z1
    const y0 = h * (z0 - start) / RAMP_LENGTH
    const yf = h * (zf - start) / RAMP_LENGTH

    // Side triangles
    this.beginQuads('#C9CCE0')
    if (this.camX < x0) this.quad(x0, 0, z0, x0, y0, z0, x0, yf, zf, x0, 0, zf)
    if (this.camX > x1) this.quad(x1, 0, z0, x1, y0, z0, x1, yf, zf, x1, 0, zf)
    this.endQuads()

    // Sloped top with yellow treads
    this.beginQuads('#E4E6F2')
    this.quad(x0, y0, z0, x1, y0, z0, x1, yf, zf, x0, yf, zf)
    this.endQuads()
    this.beginQuads('#FFD23F')
    for (let i = 1; i < 8; i++) {
      const t0 = i / 8
      const t1 = t0 + 0.04
      const za = start + t0 * RAMP_LENGTH
      if (za < z0 || za >= z1) continue
      this.quad(x0, h * t0, za, x1, h * t0, za, x1, h * t1, start + t1 * RAMP_LENGTH, x0, h * t1, start + t1 * RAMP_LENGTH)
    }
    this.endQuads()
  }

  // ------------------------------------------------------------------ runner

  private drawRunner(world: RunnerWorld, input: PoseInput, now: number): void {
    // This is the existing depth cut: nearer objects must still cover the player.
    this.track?.submit()
    this.track = undefined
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
    const blink = world.invincible > 0 && Math.floor(now / BLINK_HALF_MS) % 2 === 0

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
    // "Bigger text": the fonts grow, and the lines under the score move down to match
    const s = textScale()

    // Score, top right, with the multiplier badge on its left
    ctx.font = hudFont(800, 46)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    const scoreText = Math.floor(world.score).toString()
    drawOutlinedText(ctx, scoreText, right, 14, '#FFFFFF', 7)
    const scoreWidth = ctx.measureText(scoreText).width
    const mult = world.multiplier
    ctx.font = hudFont(900, 24)
    const badge = `x${mult}`
    const bw = ctx.measureText(badge).width + 20
    const bx = right - scoreWidth - 14 - bw
    ctx.fillStyle = world.powers.double > 0 ? '#FF8A00' : '#FF5D8F'
    ctx.strokeStyle = INK
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.roundRect(bx, 20, bw, 38 * s, 12)
    ctx.fill()
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.fillStyle = '#FFFFFF'
    ctx.fillText(badge, bx + bw / 2, 20 + 6 * s)

    // Coins; the coin pops when one is picked up
    if (world.coins > this.shownCoins) this.coinAt = now
    this.shownCoins = world.coins
    const coinPop = 1 + 0.4 * clamp(1 - (now - this.coinAt) / 250, 0, 1)
    ctx.font = hudFont(800, 30)
    ctx.textAlign = 'right'
    const coinText = world.coins.toString()
    drawOutlinedText(ctx, coinText, right, 14 + 56 * s, '#FFD23F', 6)
    drawSprite(ctx, 'coin', right - ctx.measureText(coinText).width - 24, 14 + 72 * s, 36 * coinPop)
    ctx.font = hudFont(800, 18)
    drawOutlinedText(ctx, t('best', { n: best }), right, 14 + 94 * s, 'rgba(255, 255, 255, 0.95)', 4)

    // Hearts, top left under the Back button; a lost heart swells and fades
    if (world.hearts < this.shownHearts) this.heartLostAt = now
    this.shownHearts = world.hearts
    const lost = (now - this.heartLostAt) / 700
    const top = this.hudTop
    // A soft pill behind the hearts keeps the empty ones readable over bright buildings
    ctx.fillStyle = 'rgba(43, 45, 91, 0.35)'
    ctx.beginPath()
    ctx.roundRect(8, top, 144, 48, 24)
    ctx.fill()
    for (let i = 0; i < 3; i++) {
      let size = 42
      ctx.globalAlpha = i < world.hearts ? 1 : 0.3
      if (i === world.hearts && lost < 1) {
        size *= 1 + 0.6 * Math.sin(lost * Math.PI)
        ctx.globalAlpha = 1 - 0.75 * lost
      }
      drawSprite(ctx, 'heart', 36 + i * 44, top + 24, size)
    }
    ctx.globalAlpha = 1

    // Power-up timers under the hearts
    let x = 38
    for (const kind of POWER_ORDER) {
      const left = world.powers[kind]
      if (left <= 0) continue
      const fraction = left / POWER_SECONDS[kind]
      const ending = left < 2 && Math.floor(now / BLINK_HALF_MS) % 2 === 0
      ctx.globalAlpha = ending ? 0.5 : 1
      drawSprite(ctx, POWER_SPRITES[kind], x, top + 88, 50)
      ctx.globalAlpha = 1
      ctx.strokeStyle = '#FFFFFF'
      ctx.lineWidth = 5
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(x, top + 88, 29, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fraction)
      ctx.stroke()
      x += 62
    }

    // Help for the first obstacles and for power-ups, under the score so they never overlap
    if (world.hintTimer > 0 && world.hint) {
      const timer = world.hintTimer
      const hint = t((this.seated && SEATED_HINTS[world.hint]) || world.hint)
      const font = hudFont(900, 64)
      ctx.font = font
      if (hint !== this.hintText || font !== this.hintFont) {
        this.hintText = hint
        this.hintFont = font
        this.hintWidth = ctx.measureText(hint).width + 24
      }
      const fit = Math.min(1, (this.width - 32) / this.hintWidth)
      const pop = (1 + Math.max(0, timer - 1.2) * 1.5) * fit
      ctx.save()
      ctx.globalAlpha = clamp(timer / 0.3, 0, 1)
      ctx.translate(this.cx, Math.max(175 * s, this.height * 0.22))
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
      // "Bigger text" grows the whole card where there is room
      const fit = Math.min(textScale(), room / CARD_WIDTH)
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
        const text = missionText(mission.saved, this.seated)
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
    const s = textScale()
    let y = this.hudTop + 126 + 16 * s
    for (const mission of missions) {
      this.missionPill(mission, 12, y, s, now)
      y += 40 * s
    }
  }

  /** `scale`: the "Bigger text" factor; the whole pill grows with its text. */
  private missionPill(mission: ActiveMission, x: number, y: number, scale: number, now: number): void {
    const ctx = this.ctx
    const { goal, kind, done } = mission.saved
    const text = done ? '✓' : `${mission.progress}/${goal}`
    const width = 50 + ctx.measureText(text).width
    // A mission done now pops for a moment
    const since = now - mission.doneAt
    const pop = mission.doneNow && since < 500 ? 1 + 0.25 * Math.sin((since / 500) * Math.PI) : 1
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(pop * scale, pop * scale)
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
    ctx.font = hudFont(900, 44)
    ctx.scale(pop, pop)
    let wide = ctx.measureText(this.bannerText).width
    if (this.bannerSmall) {
      // The small line can be the wider one, above all with bigger text
      ctx.font = hudFont(800, 22)
      wide = Math.max(wide, ctx.measureText(this.bannerSmall).width)
      ctx.font = hudFont(900, 44)
    }
    const fit = Math.min(1, (this.width - 32) / (wide + 24))
    ctx.scale(fit, fit)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, this.bannerText, 0, 0, this.bannerColor, 9)
    if (this.bannerSmall) {
      ctx.font = hudFont(800, 22)
      drawOutlinedText(ctx, this.bannerSmall, 0, 42 * textScale(), '#FFFFFF', 6)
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
