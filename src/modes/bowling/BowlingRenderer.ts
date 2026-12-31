import { playClock } from '../../game/playClock'
import { LM } from '../../pose/PoseDetector'
import type { BodyLayers } from '../../renderer/body'
import { playerLayers } from '../../renderer/playerLayers'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { drawPlayerMark } from '../../renderer/playerMarks'
import { calm, flashAlpha, particles, textScale } from '../../game/access'
import { Scene } from '../../game/art'
import { BACK_BOTTOM, BACK_RIGHT, createGlow, drawOutlinedText, FONT_FAMILY, FrameClock, INK, NO_INSETS, Shake, type Insets, type Viewport } from '../../renderer/canvas'
import { getSprite } from '../../renderer/sprites'
import { RESULT_MS, type BowlingGame, type Outcome } from './BowlingGame'
import {
  DECK_END, GUTTER_WIDTH, KICKBACK, LANE_HALF, LANE_LENGTH, PIN_HEIGHT, PIN_R, PIT_END, type Pin
} from './physics'
import { scoreSheet, type FrameView } from './scoring'
import { t } from './text'
import { playerName } from '../../i18n'

export const BLUE = '#4FA3FF'
export const PINK = '#FF7EB6'
export const COLORS = [BLUE, PINK] as const
const DEEP = ['#2569C9', '#D9407F'] as const
export const NAMES = ['Blue', 'Pink'] as const
const BALL_SPRITES = ['bowling-ball-blue', 'bowling-ball-pink'] as const
const RAINBOW = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF', '#FF7EB6']

// Camera: a pinhole that looks down the lane. Views blend smoothly between aim and pins.
const NEAR = 0.3
const AIM_VIEW = { z: -2.9, y: 1.45, look: 6.5 }
const DECK_VIEW = { z: LANE_LENGTH - 3.3, y: 0.95, look: LANE_LENGTH + 0.5 }
/** The ball is this far ahead of the camera while it rolls. */
const FOLLOW = 3.4
const CAMERA_RATE = 0.06   // per 60 Hz frame

/** The pin sprite: pin height and base gap as a fraction of the sprite size (see sprites_bowling.py). */
const PIN_FRAC = 1 / 1.04
const PIN_BASE = 0.02 / 1.04
/** The ball sprite: the ball is 0.92 of the sprite wide. */
const BALL_FRAC = 0.92

/** Camera picture of the kids: this tall, placed in the bottom corners (a solo kid on the left). */
const BODY_HEIGHT = 0.6
const BODY_SPOTS = [0.14, 0.86]
/** One loop of the swing hint, ms: swing back, swing forward toward the camera, the ball flies. */
const HINT_MS = 1700
/** Swing hint arm angles from hanging down, radians: back, and forward at the release. */
const HINT_BACK = 1.0
const HINT_FORWARD = 1.15
/** The score sheet needs this width for 5 frames (the last one has 3 boxes); narrower, it goes below Back. */
const MIN_SHEET_WIDTH = 520

const WOOD = '#F3C98C'
const WOOD_DARK = '#E2B072'
const DECK = '#F7DDB0'
const GUTTER = '#6C67A3'
const GUTTER_DARK = '#4B477F'
const FLOOR = '#D9B07C'
const DIVIDER = '#8E7BE8'
const PIT = '#2A2250'
const WALL = '#3C2F86'

/** A HUD font, bigger with "Bigger text" (this HUD does not use beginHud). */
function font(weight: number, px: number): string {
  return `${weight} ${Math.round(px * textScale())}px ${FONT_FAMILY}`
}
const DASH = [14, 12]
const NO_DASH: number[] = []

const MAX_PARTICLES = 260

interface Particle {
  active: boolean
  confetti: boolean
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  vr: number
  size: number
  color: string
  life: number
  max: number
}

interface Banner {
  text: string
  color: string
  rainbow: boolean
  big: boolean
  start: number
  duration: number
}

export class BowlingRenderer {
  private width = 0
  private height = 0
  private safe: Insets = NO_INSETS
  private readonly scene = new Scene('bowling-hall')
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly glows = [createGlow('rgba(79, 163, 255, 0.9)'), createGlow('rgba(255, 126, 182, 0.9)')]
  private readonly goldGlow = createGlow('rgba(255, 215, 80, 0.95)')
  private readonly particles: Particle[] = []
  private readonly banner: Banner = { text: '', color: 'white', rainbow: false, big: true, start: -Infinity, duration: 0 }
  private readonly popup: Banner = { text: '', color: 'white', rainbow: false, big: false, start: -Infinity, duration: 0 }
  private flashStart = -Infinity
  private bumperRise = 0

  // Camera
  private camZ = AIM_VIEW.z
  private camY = AIM_VIEW.y
  private lookZ = AIM_VIEW.look
  private focal = 1
  private cx = 0
  private cy = 0
  private cosP = 1
  private sinP = 0
  // Result of project()
  private px = 0
  private py = 0
  private ps = 0

  /** Draw order of the pins, far first. */
  private readonly order: Pin[] = []
  private readonly sheets: { count: number; frames: FrameView[] }[] = [
    { count: -1, frames: [] }, { count: -1, frames: [] }
  ]

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, confetti: true, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, size: 0, color: '', life: 0, max: 1 })
    }
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.safe = view.safe
    this.focal = Math.min(view.height * 1.4, view.width * 1.1)
    this.cx = view.width / 2
    this.cy = view.height * 0.52
    this.scene.setLayer(view, (ctx, width, height) => {
      if (this.scene.paint(ctx, 0, 0, width, height, 0.3)) return
      const wall = ctx.createLinearGradient(0, 0, 0, height)
      wall.addColorStop(0, '#24195E')
      wall.addColorStop(0.45, '#5B47C4')
      wall.addColorStop(1, '#7E69E0')
      ctx.fillStyle = wall
      ctx.fillRect(0, 0, width, height)
      // Party lights on the far wall
      for (let i = 0; i < 26; i++) {
        const x = ((i * 0.618) % 1) * width
        const y = height * (0.14 + ((i * 0.37) % 1) * 0.18)
        ctx.fillStyle = RAINBOW[i % RAINBOW.length]
        ctx.globalAlpha = 0.55
        ctx.beginPath()
        ctx.arc(x, y, 3 + (i % 3) * 2, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    })
  }

  // ------------------------------------------------------------------ effects

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    this.banner.start = -Infinity
    this.popup.start = -Infinity
    this.flashStart = -Infinity
  }

  shakeScreen(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  showBanner(text: string, color: string, duration: number, rainbow = false, big = true): void {
    const b = this.banner
    b.text = text
    b.color = color
    b.rainbow = rainbow
    b.big = big
    b.start = playClock.now()
    b.duration = duration
  }

  showPopup(text: string, color: string, duration: number): void {
    const p = this.popup
    p.text = text
    p.color = color
    p.start = playClock.now()
    p.duration = duration
  }

  celebrate(outcome: Outcome, player: number, pins: number): void {
    const now = playClock.now()
    // Bursts at the pin deck, where the action was
    this.project(0, 0.3, LANE_LENGTH + 0.4)
    const x = this.px
    const y = this.py
    switch (outcome) {
      case 'strike':
        this.flashStart = now
        this.shakeScreen(12, 450)
        this.showBanner(t('strike'), 'white', 2300, true)
        this.confetti(x, y, 120, 14)
        this.confetti(this.width * 0.2, this.height * 0.35, 40, 10)
        this.confetti(this.width * 0.8, this.height * 0.35, 40, 10)
        break
      case 'spare':
        this.shakeScreen(7, 300)
        this.showBanner(t('spare'), COLORS[player], 2000)
        this.confetti(x, y, 80, 11)
        break
      case 'gutter':
        this.showBanner(t('gutter'), '#B9B4E8', 1400, false, false)
        break
      case 'miss':
        this.showBanner(t('soClose'), '#B9B4E8', 1400, false, false)
        break
      case 'pins':
        this.showBanner(t('pins', { n: pins }), COLORS[player], 1400, false, pins >= 7)
        if (pins >= 7) this.confetti(x, y, 30, 8)
        break
    }
  }

  winnerParty(): void {
    this.confetti(this.width * 0.5, this.height * 0.4, 140, 15)
  }

  private confetti(x: number, y: number, count: number, power: number): void {
    const n = particles(count)
    for (let i = 0; i < n; i++) {
      const p = this.particles.find((q) => !q.active)
      if (!p) return
      const a = Math.random() * Math.PI * 2
      const v = 2 + Math.random() * power
      p.active = true
      p.confetti = i % 4 !== 0
      p.x = x
      p.y = y
      p.vx = Math.cos(a) * v
      p.vy = Math.sin(a) * v - power * 0.45
      p.rot = Math.random() * 6
      p.vr = (Math.random() - 0.5) * 0.4
      p.size = p.confetti ? 8 + Math.random() * 7 : 10 + Math.random() * 10
      p.color = p.confetti ? RAINBOW[i % RAINBOW.length] : 'white'
      p.life = p.max = 70 + Math.random() * 50
    }
  }

  // ------------------------------------------------------------------ camera

  private aimCamera(game: BowlingGame, f: number): void {
    const ball = game.lane.ball
    let z = AIM_VIEW.z
    let y = AIM_VIEW.y
    let look = AIM_VIEW.look
    // Calm effects: no chase down the lane, one slow move to the pins instead
    const gentle = calm()
    if (game.phase === 'roll' && ball.z < LANE_LENGTH - FOLLOW - 1.2 && !ball.inPit && !gentle) {
      z = Math.max(AIM_VIEW.z, ball.z - FOLLOW)
      const t = Math.min(1, ball.z / LANE_LENGTH)
      y = AIM_VIEW.y + (DECK_VIEW.y - AIM_VIEW.y) * t
      look = Math.min(DECK_VIEW.look, Math.max(AIM_VIEW.look, ball.z + 6))
    } else if (game.phase === 'roll' || game.phase === 'result' || game.phase === 'over') {
      z = DECK_VIEW.z
      y = DECK_VIEW.y
      look = DECK_VIEW.look
    }
    const k = 1 - Math.pow(1 - CAMERA_RATE * (gentle ? 0.5 : 1), f)
    this.camZ += (z - this.camZ) * k
    this.camY += (y - this.camY) * k
    this.lookZ += (look - this.lookZ) * k
    const pitch = Math.atan2(this.camY, this.lookZ - this.camZ)
    this.cosP = Math.cos(pitch)
    this.sinP = Math.sin(pitch)
  }

  /** Lane point to screen. False when behind the near plane. */
  private project(x: number, y: number, z: number): boolean {
    const dy = y - this.camY
    const dz = z - this.camZ
    const zc = dz * this.cosP - dy * this.sinP
    if (zc < NEAR) return false
    const yc = dy * this.cosP + dz * this.sinP
    const s = this.focal / zc
    this.px = this.cx + x * s
    this.py = this.cy - yc * s
    this.ps = s
    return true
  }

  /** Flat rectangle on the lane plane (height y), from x0 to x1 and z0 to z1. Clipped at the camera. */
  private floorRect(x0: number, x1: number, z0: number, z1: number, y: number, color: string): void {
    z0 = Math.max(z0, this.camZ + 0.7)
    if (z1 <= z0) return
    const ctx = this.ctx
    ctx.beginPath()
    if (!this.project(x0, y, z0)) return
    ctx.moveTo(this.px, this.py)
    this.project(x1, y, z0)
    ctx.lineTo(this.px, this.py)
    this.project(x1, y, z1)
    ctx.lineTo(this.px, this.py)
    this.project(x0, y, z1)
    ctx.lineTo(this.px, this.py)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }

  /** Upright rectangle along the lane at x, from z0 to z1 and y0 to y1. */
  private sideWall(x: number, z0: number, z1: number, y0: number, y1: number, color: string): void {
    z0 = Math.max(z0, this.camZ + 0.7)
    if (z1 <= z0) return
    const ctx = this.ctx
    ctx.beginPath()
    if (!this.project(x, y0, z0)) return
    ctx.moveTo(this.px, this.py)
    this.project(x, y1, z0)
    ctx.lineTo(this.px, this.py)
    this.project(x, y1, z1)
    ctx.lineTo(this.px, this.py)
    this.project(x, y0, z1)
    ctx.lineTo(this.px, this.py)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }

  // ------------------------------------------------------------------ frame

  render(game: BowlingGame, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    this.aimCamera(game, f)
    const bumperTarget = game.lane.bumpers ? 1 : 0
    this.bumperRise += (bumperTarget - this.bumperRise) * (1 - Math.pow(0.88, f))

    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    const background = this.scene.layer
    if (background) ctx.drawImage(background, -20, -20, this.width + 40, this.height + 40)

    this.drawAlley(game)
    this.drawBumpers()
    if (game.phase === 'aim') this.drawAim(game, now)
    this.drawPinsAndBall(game, now)
    this.drawBodies(game, now)
    if (game.phase === 'aim') this.drawHandBall(game, now)
    this.drawParticles(f)
    if (debug) this.drawDebug(game)
    ctx.restore()

    const flash = (now - this.flashStart) / 500
    if (flash < 1) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha(0.7 * (1 - flash)).toFixed(3)})`
      ctx.fillRect(0, 0, this.width, this.height)
    }
    this.drawScoreSheet(game, now)
    this.drawTurnBanner(game)
    this.drawBanner(this.banner, this.height * 0.27, now)
    this.drawBanner(this.popup, this.height * 0.8, now)
  }

  private drawAlley(game: BowlingGame): void {
    const ctx = this.ctx
    const far = PIT_END + 0.4
    // Floor, neighbor lanes and the dividers between them
    this.floorRect(-14, 14, -3, far, -0.02, FLOOR)
    for (const side of [-1, 1]) {
      const inner = KICKBACK
      const outer = KICKBACK + 0.42
      this.floorRect(side < 0 ? -outer : inner, side < 0 ? -inner : outer, -3, far, 0, DIVIDER)
      this.sideWall(side * inner, -3, far, 0, 0.14, '#6A57C9')
      // The next lane, with its own boards
      const a = outer + 0.05
      const b = outer + 0.05 + LANE_HALF * 2
      this.floorRect(side < 0 ? -b : a, side < 0 ? -a : b, -3, DECK_END, 0, WOOD_DARK)
    }

    // Gutters and the pit
    this.floorRect(-KICKBACK, -LANE_HALF, -0.4, DECK_END, -0.01, GUTTER)
    this.floorRect(LANE_HALF, KICKBACK, -0.4, DECK_END, -0.01, GUTTER)
    this.floorRect(-LANE_HALF - 0.02, -LANE_HALF + 0.005, -0.4, DECK_END, 0.002, GUTTER_DARK)
    this.floorRect(LANE_HALF - 0.005, LANE_HALF + 0.02, -0.4, DECK_END, 0.002, GUTTER_DARK)
    this.floorRect(-KICKBACK, KICKBACK, DECK_END, far, -0.01, PIT)

    // The lane: approach, boards, oil shine, foul line, dots and arrows
    this.floorRect(-LANE_HALF, LANE_HALF, -3, LANE_LENGTH - 0.45, 0, WOOD)
    this.floorRect(-LANE_HALF, LANE_HALF, LANE_LENGTH - 0.45, DECK_END, 0, DECK)
    this.floorRect(-0.18, 0.18, 0.4, LANE_LENGTH - 1.5, 0.001, 'rgba(255, 250, 235, 0.18)')
    for (let k = -4; k <= 4; k++) {
      const x = k * 0.115
      this.floorRect(x - 0.004, x + 0.004, -3, DECK_END, 0.001, 'rgba(170, 110, 50, 0.25)')
    }
    this.floorRect(-LANE_HALF, LANE_HALF, -0.025, 0.025, 0.002, '#E0405A')
    ctx.fillStyle = INK
    for (let k = -3; k <= 3; k++) {
      if (this.project(k * 0.13, 0.002, 2.1)) {
        ctx.beginPath()
        ctx.ellipse(this.px, this.py, 0.025 * this.ps, 0.012 * this.ps, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    for (let k = -3; k <= 3; k++) {
      const x = k * 0.13
      const z = 4.5 + Math.abs(k) * 0.3
      ctx.beginPath()
      if (!this.project(x, 0.002, z + 0.3)) continue
      ctx.moveTo(this.px, this.py)
      this.project(x - 0.03, 0.002, z)
      ctx.lineTo(this.px, this.py)
      this.project(x + 0.03, 0.002, z)
      ctx.lineTo(this.px, this.py)
      ctx.closePath()
      ctx.fillStyle = COLORS[game.active]
      ctx.fill()
    }

    // Kickback walls beside the pins and the back wall with the pinsetter hood
    this.sideWall(-KICKBACK, LANE_LENGTH - 0.6, far, 0, 0.55, '#5A47B8')
    this.sideWall(KICKBACK, LANE_LENGTH - 0.6, far, 0, 0.55, '#5A47B8')
    if (this.project(-14, 0, far)) {
      const x0 = this.px
      const y0 = this.py
      this.project(14, 2.4, far)
      ctx.fillStyle = WALL
      ctx.fillRect(x0, this.py, this.px - x0, y0 - this.py)
      // The hood glows in the color of the kid who is bowling
      this.project(-KICKBACK - 0.1, 0.5, far - 0.05)
      const hx = this.px
      const hy = this.py
      this.project(KICKBACK + 0.1, 0.82, far - 0.05)
      const hood = ctx.createLinearGradient(0, this.py, 0, hy)
      hood.addColorStop(0, COLORS[game.active])
      hood.addColorStop(1, DEEP[game.active])
      ctx.fillStyle = hood
      ctx.beginPath()
      ctx.roundRect(hx, this.py, this.px - hx, hy - this.py, 8)
      ctx.fill()
      // Little pin icons on the hood show how many still stand
      const w = this.px - hx
      const standing = game.lane.standingCount()
      ctx.fillStyle = 'white'
      for (let i = 0; i < 10; i++) {
        ctx.globalAlpha = i < standing ? 0.95 : 0.25
        ctx.beginPath()
        ctx.arc(hx + w * (0.14 + i * 0.08), (hy + this.py) / 2, Math.max(2, w * 0.018), 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
  }

  private drawBumpers(): void {
    const h = this.bumperRise * 0.11
    if (h < 0.005) return
    for (const side of [-1, 1]) {
      const x = side * (LANE_HALF + GUTTER_WIDTH * 0.3)
      this.sideWall(x, 0.2, LANE_LENGTH + 0.3, 0, h, '#FFD23F')
      this.sideWall(x, 0.2, LANE_LENGTH + 0.3, h * 0.65, h, '#FFF1A6')
    }
  }

  /** The aim line: the true straight path from the ball's start to where it meets the head pin. */
  private drawAim(game: BowlingGame, now: number): void {
    const ctx = this.ctx
    const ball = game.lane.ball
    const color = COLORS[game.active]
    const z0 = 0.25
    const ballR = game.lane.ballR
    const z1 = LANE_LENGTH - ballR - PIN_R
    if (!this.project(ball.x + ((ball.target - ball.x) * z0) / LANE_LENGTH, 0.005, z0)) return
    const x0 = this.px
    const y0 = this.py
    const s0 = this.ps
    this.project(ball.x + ((ball.target - ball.x) * z1) / LANE_LENGTH, 0.005, z1)
    ctx.save()
    ctx.lineCap = 'round'
    ctx.globalAlpha = 0.65 + Math.sin(now / 200) * 0.2
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 12
    ctx.setLineDash(DASH)
    ctx.lineDashOffset = -now / 30
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(this.px, this.py)
    ctx.stroke()
    ctx.strokeStyle = color
    ctx.lineWidth = 6
    ctx.stroke()
    ctx.setLineDash(NO_DASH)
    // Arrow head at the pins
    const ax = this.px
    const ay = this.py
    const r = 14
    ctx.fillStyle = color
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(ax, ay - r)
    ctx.lineTo(ax - r, ay + r * 0.4)
    ctx.lineTo(ax + r, ay + r * 0.4)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
    // The spot where the ball will start
    ctx.globalAlpha = 0.35
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x0, y0, ballR * 1.6 * s0, ballR * 0.6 * s0, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  private drawPinsAndBall(game: BowlingGame, now: number): void {
    const lane = game.lane
    const order = this.order
    order.length = 0
    for (const p of lane.pins) if (p.standing) order.push(p)
    order.sort(farFirst)
    const ball = lane.ball
    const showBall = ball.active || (game.phase === 'roll' && !ball.inPit)
    // Fallen pins fade out before the sweep
    const left = RESULT_MS[game.outcome] - game.phaseTime
    const sweepFade = game.phase === 'result' ? Math.max(0, Math.min(1, left / 450)) : 1

    let ballDrawn = !showBall
    for (const p of order) {
      if (!ballDrawn && ball.z > p.z) {
        this.drawBall(game)
        ballDrawn = true
      }
      this.drawPin(p, now, lane.isDown(p) ? sweepFade : 1)
    }
    if (!ballDrawn) this.drawBall(game)
  }

  private drawPin(p: Pin, now: number, alpha: number): void {
    if (alpha <= 0) return
    const ctx = this.ctx
    const dropY = p.out ? -0.12 : 0
    if (!this.project(p.x, dropY, p.z)) return
    const bx = this.px
    const by = this.py
    const s = this.ps
    // Shadow
    ctx.globalAlpha = 0.22 * alpha
    ctx.fillStyle = '#3A2A10'
    ctx.beginPath()
    ctx.ellipse(bx, by, PIN_R * 1.5 * s, PIN_R * 0.5 * s, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = alpha

    // Where the top of the pin is: tipped along its fall direction, turned by its spin
    let tilt = p.tilt
    let dx = p.dirX
    let dz = p.dirZ
    if (p.spin !== 0) {
      const c = Math.cos(p.spin)
      const sn = Math.sin(p.spin)
      const rx = dx * c - dz * sn
      dz = dx * sn + dz * c
      dx = rx
    }
    if (!p.tipping && p.wobble > 0.01) {
      tilt = Math.sin(now / 45 + p.index) * p.wobble
      dx = 1
      dz = 0
    }
    // A lying pin rests on its side, so its middle is off the ground a little
    const lift = (Math.sin(tilt) * PIN_R) * 0.8
    const h = PIN_HEIGHT
    if (!this.project(p.x + dx * Math.sin(tilt) * h, dropY + lift + Math.cos(tilt) * h, p.z + dz * Math.sin(tilt) * h)) {
      ctx.globalAlpha = 1
      return
    }
    const tx = this.px
    const ty = this.py
    const len = Math.max(Math.hypot(tx - bx, ty - by), PIN_R * 2 * s)
    const angle = Math.atan2(tx - bx, by - ty)
    const spriteH = len / PIN_FRAC
    const spriteW = (h * s) / PIN_FRAC
    ctx.save()
    ctx.translate(bx, by - lift * s)
    ctx.rotate(angle)
    ctx.drawImage(getSprite('bowling-pin'), -spriteW / 2, -spriteH + PIN_BASE * spriteH, spriteW, spriteH)
    ctx.restore()
    ctx.globalAlpha = 1
  }

  private drawBall(game: BowlingGame): void {
    const ctx = this.ctx
    const ball = game.lane.ball
    const ballR = game.lane.ballR
    const y = ball.gutter ? ballR - 0.06 : ballR
    if (!this.project(ball.x, 0, ball.z)) return
    const sx = this.px
    const sy = this.py
    const s = this.ps
    ctx.globalAlpha = 0.3
    ctx.fillStyle = '#2A1A08'
    ctx.beginPath()
    ctx.ellipse(sx, sy, ballR * 1.2 * s, ballR * 0.4 * s, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    this.project(ball.x, y, ball.z)
    this.drawBallSprite(game.active, this.px, this.py, ballR * 2 * this.ps, ball.roll)
  }

  /** The ball with finger holes that turn as it rolls away (roll in radians). */
  private drawBallSprite(player: number, x: number, y: number, size: number, roll: number): void {
    const ctx = this.ctx
    const d = size / BALL_FRAC
    ctx.drawImage(getSprite(BALL_SPRITES[player]), x - d / 2, y - d / 2, d, d)
    const r = size / 2
    ctx.fillStyle = 'rgba(27, 26, 51, 0.85)'
    for (let k = 0; k < 3; k++) {
      // Holes sit on the circle that faces us, the thumb hole a bit behind the fingers
      const a = roll + (k === 2 ? -0.55 : 0)
      const c = Math.cos(a)
      if (c < 0.15) continue
      const hx = x + (k === 0 ? -0.24 : k === 1 ? 0.24 : 0) * r * c
      const hy = y - Math.sin(a) * r * 0.82
      ctx.beginPath()
      ctx.ellipse(hx, hy, r * 0.12, r * 0.12 * c, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // ------------------------------------------------------------------ kids

  /** Screen placement of one kid's camera picture: left edge and top of the whole camera frame. */
  private frameRect(game: BowlingGame, i: number): { x: number; y: number; w: number; h: number } {
    const h = this.height * BODY_HEIGHT
    const w = h * this.cameraAspect()
    const spot = this.width * BODY_SPOTS[i]
    const home = game.players[i].homeX
    const rect = this.rects[i]
    rect.x = spot - home * w
    rect.y = this.height - h
    rect.w = w
    rect.h = h
    return rect
  }

  private readonly rects = [{ x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 }]

  private drawBodies(game: BowlingGame, now: number): void {
    const ctx = this.ctx
    const players = game.players
    const solo = players.length === 1
    // Without individual masks, fall back to cutting between the kids.
    const split = solo ? 0 : (players[0].centerX + players[1].centerX) / 2
    for (let i = 0; i < players.length; i++) {
      const r = this.frameRect(game, i)
      const active = i === game.active && game.phase !== 'over'
      const cut = r.x + split * r.w
      // Spotlight on the floor under the kid whose turn it is
      if (active) {
        const spot = this.width * BODY_SPOTS[i]
        const pulse = 1 + Math.sin(now / 300) * 0.05
        const g = this.glows[i]
        const gw = r.h * 0.9 * pulse
        ctx.globalAlpha = 0.75
        ctx.drawImage(g, spot - gw / 2, this.height - gw * 0.35, gw, gw * 0.5)
        ctx.drawImage(g, spot - gw * 0.4, r.y + r.h * 0.05, gw * 0.8, r.h)
        ctx.globalAlpha = 1
      }
      const own = solo ? null : playerLayers(this.body, i)
      ctx.save()
      if (!solo && !own) {
        ctx.beginPath()
        if (i === 0) ctx.rect(-40, 0, cut + 40, this.height + 40)
        else ctx.rect(cut, 0, this.width - cut + 40, this.height + 40)
        ctx.clip()
      }
      ctx.globalAlpha = active || game.phase === 'over' ? 1 : 0.5
      const glow = active || game.phase === 'over' ? COLORS[i] : 'rgba(210, 210, 225, 0.7)'
      drawGroundedPlayer(ctx, own ?? this.body, r.x + r.w / 2, r.y, r.h, glow,
        { light: '#FFCE98', floor: 'standing', slot: i })
      ctx.restore()
      ctx.globalAlpha = 1

      // Name tag over the head of the kid whose turn it is
      const lm = players[i].landmarks
      if (active && lm) {
        const hx = r.x + lm[LM.nose].x * r.w
        const hy = r.y + lm[LM.nose].y * r.h - r.h * 0.16 + Math.sin(now / 220) * 5
        ctx.font = font(800, 22)
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        const label = solo ? t('turn.you') : t('turn.name', { name: playerName(i) })
        // Two kids: the shape of the player before the name, so the tag is not told by color alone
        const markR = solo ? 0 : 10 * textScale()
        const tagH = 40 * textScale()
        const tw = ctx.measureText(label).width + 28 + markR * 2.4
        ctx.fillStyle = COLORS[i]
        ctx.strokeStyle = 'white'
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.roundRect(hx - tw / 2, hy - tagH / 2, tw, tagH, tagH / 2)
        ctx.fill()
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(hx - 10, hy + tagH / 2)
        ctx.lineTo(hx + 10, hy + tagH / 2)
        ctx.lineTo(hx, hy + tagH / 2 + 12)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = 'white'
        ctx.fillText(label, hx + markR * 1.2, hy + 1)
        if (markR > 0) drawPlayerMark(ctx, i, hx - tw / 2 + 14 + markR, hy, markR, 'white', COLORS[i])
      }
    }
  }

  private drawHandBall(game: BowlingGame, now: number): void {
    const ctx = this.ctx
    const i = game.active
    const p = game.players[i]
    if (!p.landmarks) return
    const r = this.frameRect(game, i)
    const x = r.x + game.swing.handX * r.w
    const y = r.y + game.swing.handY * r.h
    const size = r.h * 0.085
    if (game.swing.wound) {
      const g = size * (2.4 + Math.sin(now / 70) * 0.2)
      ctx.drawImage(this.goldGlow, x - g / 2, y - g / 2, g, g)
      ctx.strokeStyle = '#FFD23F'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(x, y, size * (0.8 + Math.sin(now / 70) * 0.06), 0, Math.PI * 2)
      ctx.stroke()
    }
    this.drawBallSprite(i, x, y, size, 0.3)

    if (!game.swing.wound && game.phaseTime > 2500) this.drawSwingHint(i, p.landmarks, r, size, now)
  }

  /**
   * The move to copy, from the front, like the kid sees it on screen: a ghost arm swings the
   * ball back (it shrinks behind the body), down, and forward toward the camera (it grows),
   * then the ball flies on toward the camera. Not sideways: a sideways swing does not roll.
   */
  private drawSwingHint(
    i: number, lm: NonNullable<BowlingGame['players'][number]['landmarks']>,
    r: { x: number; y: number; w: number; h: number }, size: number, now: number
  ): void {
    const ctx = this.ctx
    // A ghost arm beside the kid on the lane side, at shoulder height, clear of the body
    const shoulder = lm[i === 0 ? LM.rightShoulder : LM.leftShoulder]
    const sx = r.x + shoulder.x * r.w + (i === 0 ? 1 : -1) * r.h * 0.2
    const sy = r.y + shoulder.y * r.h
    const arm = r.h * 0.2
    const t = (now % HINT_MS) / HINT_MS
    let angle: number
    let fly = -1
    if (t < 0.4) {
      // Back, smoothly
      angle = (-HINT_BACK * (1 - Math.cos((t / 0.4) * Math.PI))) / 2
    } else if (t < 0.7) {
      // Forward, faster and faster
      const k = (t - 0.4) / 0.3
      angle = -HINT_BACK + (HINT_BACK + HINT_FORWARD) * k * k
    } else {
      // Let go: the ball flies on toward the camera, the arm drops back down
      fly = (t - 0.7) / 0.3
      angle = HINT_FORWARD * (1 - fly)
    }
    // Seen from the front, the swing only moves the hand up and down; its depth shows as size
    const hx = sx
    const hy = sy + Math.cos(angle) * arm
    const depth = Math.sin(angle)
    ctx.save()
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'white'
    ctx.fillStyle = 'white'
    ctx.globalAlpha = 0.7
    ctx.beginPath()
    ctx.arc(sx, sy, size * 0.22, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = size * 0.3
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(hx, hy)
    ctx.stroke()
    if (fly < 0) {
      // Behind the body the ball is small and faint, in front of it big and bright
      ctx.globalAlpha = depth < 0 ? 0.55 : 0.95
      this.drawBallSprite(i, hx, hy, size * (1 + depth * 0.7), 0.3)
    } else {
      // Out of the hand, the ball keeps coming at the camera: it grows, with zoom lines around it
      const y = sy + Math.cos(HINT_FORWARD) * arm - fly * arm * 0.2
      const ball = size * (1 + Math.sin(HINT_FORWARD) * 0.7 + fly * 1.8)
      ctx.globalAlpha = 0.8 * (1 - fly)
      ctx.lineWidth = 4
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + 0.4
        const r0 = ball * (0.6 + fly * 0.3)
        const r1 = r0 + size * 0.5
        ctx.beginPath()
        ctx.moveTo(sx + Math.cos(a) * r0, y + Math.sin(a) * r0)
        ctx.lineTo(sx + Math.cos(a) * r1, y + Math.sin(a) * r1)
        ctx.stroke()
      }
      ctx.globalAlpha = 0.95 * (1 - fly * fly)
      this.drawBallSprite(i, sx, y, ball, 0.3 + fly * 2)
    }
    ctx.restore()
  }

  // ------------------------------------------------------------------ HUD

  private drawScoreSheet(game: BowlingGame, now: number): void {
    const ctx = this.ctx
    let width = Math.min(this.width - 20, 860)
    let x0 = (this.width - width) / 2
    let top = 8
    // Clear of the Back button: right of it while the sheet still fits there, else below it
    const left = this.safe.left + BACK_RIGHT
    if (x0 < left) {
      const room = this.width - left - 10
      if (room >= MIN_SHEET_WIDTH) {
        x0 = left
        width = room
      } else {
        top = this.safe.top + BACK_BOTTOM + 8
      }
    }
    const scale = textScale()
    const solo = game.players.length === 1
    // Two kids: the shape of each player before the name
    const markR = solo ? 0 : 8 * scale
    const nameW = 92 * scale + markR * 2.2
    const totalW = 86 * scale
    const { frames } = game.tuning
    const cellW = (width - nameW - totalW) / frames
    const rowH = 46 * scale
    // The boxes of the last frame (3) must fit in a cell
    const bw = Math.min(20 * scale, (cellW - 8) / 3)
    const markFont = font(800, 17 * (bw / 20))
    const scores = game.scores()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    for (let i = 0; i < game.players.length; i++) {
      const y = top + i * (rowH + 6)
      const active = i === game.active && game.phase !== 'over'
      const sheet = this.sheet(game, i)
      ctx.globalAlpha = active || game.phase === 'over' ? 1 : 0.8
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)'
      ctx.strokeStyle = active ? COLORS[i] : 'rgba(43, 45, 91, 0.35)'
      ctx.lineWidth = active ? 5 : 2
      ctx.beginPath()
      ctx.roundRect(x0, y, width, rowH, 14)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = COLORS[i]
      ctx.beginPath()
      ctx.roundRect(x0 + 4, y + 4, nameW - 8, rowH - 8, 10)
      ctx.fill()
      ctx.font = font(800, 22)
      ctx.fillStyle = 'white'
      ctx.fillText(solo ? t('you') : playerName(i), x0 + (nameW + markR * 2.2) / 2, y + rowH / 2 + 1)
      if (markR > 0) drawPlayerMark(ctx, i, x0 + 8 + markR, y + rowH / 2, markR, 'white', DEEP[i])

      for (let fIdx = 0; fIdx < frames; fIdx++) {
        const cx = x0 + nameW + fIdx * cellW
        const current = active && fIdx === game.frame
        if (current) {
          ctx.fillStyle = `rgba(255, 210, 63, ${(0.45 + Math.sin(now / 200) * 0.15).toFixed(3)})`
          ctx.fillRect(cx + 2, y + 4, cellW - 4, rowH - 8)
        }
        ctx.strokeStyle = 'rgba(43, 45, 91, 0.25)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(cx, y + 6)
        ctx.lineTo(cx, y + rowH - 6)
        ctx.stroke()
        const frame = sheet[fIdx]
        const boxes = fIdx === frames - 1 ? 3 : 2
        for (let k = 0; k < boxes; k++) {
          const bx = cx + cellW - 4 - (boxes - k) * bw
          ctx.strokeStyle = 'rgba(43, 45, 91, 0.3)'
          ctx.strokeRect(bx, y + 5, bw, bw)
          const mark = frame.marks[k]
          if (!mark) continue
          const strike = mark === 'X'
          const spare = mark === '/'
          ctx.font = markFont
          ctx.fillStyle = strike ? '#E0405A' : spare ? DEEP[i] : INK
          ctx.fillText(mark, bx + bw / 2, y + 5 + bw / 2 + 1)
        }
        if (frame.total !== null) {
          ctx.font = font(800, 22)
          ctx.fillStyle = INK
          ctx.fillText(String(frame.total), cx + cellW * 0.32, y + rowH - 14 * scale)
        }
      }
      const tx = x0 + nameW + frames * cellW
      ctx.fillStyle = DEEP[i]
      ctx.beginPath()
      ctx.roundRect(tx + 4, y + 4, totalW - 8, rowH - 8, 10)
      ctx.fill()
      ctx.font = font(900, 28)
      ctx.fillStyle = 'white'
      ctx.fillText(String(scores[i]), tx + totalW / 2, y + rowH / 2 + 1)
    }
    ctx.globalAlpha = 1
  }

  /** Score sheet of a player, worked out again only when a roll was added. */
  private sheet(game: BowlingGame, i: number): FrameView[] {
    const rolls = game.players[i].rolls
    const cache = this.sheets[i]
    const { frames } = game.tuning
    if (cache.count !== rolls.length || cache.frames.length !== frames) {
      cache.count = rolls.length
      cache.frames = scoreSheet(rolls, frames)
    }
    return cache.frames
  }

  private drawTurnBanner(game: BowlingGame): void {
    if (game.phase !== 'aim' || game.clock === 0 || game.phaseTime > 1600) return
    const k = game.phaseTime / 1600
    const ctx = this.ctx
    const scale = k < 0.15 ? 0.6 + (k / 0.15) * 0.4 : 1
    ctx.save()
    ctx.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1
    ctx.translate(this.width / 2, this.height * 0.27)
    ctx.scale(scale, scale)
    ctx.font = font(900, 54)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const last = game.frame === game.tuning.frames - 1
    const text = game.roll === 0 ? (last ? t('frame.last') : t('frame', { n: game.frame + 1 })) : t('again')
    drawOutlinedText(ctx, text, 0, 0, COLORS[game.active], 10)
    ctx.restore()
  }

  private drawBanner(b: Banner, y: number, now: number): void {
    const t = (now - b.start) / b.duration
    if (t < 0 || t >= 1) return
    const ctx = this.ctx
    const pop = t < 0.12 ? 0.5 + (t / 0.12) * 0.7 : t < 0.2 ? 1.2 - ((t - 0.12) / 0.08) * 0.2 : 1
    ctx.save()
    ctx.globalAlpha = t > 0.82 ? (1 - t) / 0.18 : 1
    ctx.translate(this.width / 2, y)
    ctx.scale(pop, pop)
    if (b.rainbow) ctx.rotate(Math.sin(now / 120) * 0.04)
    ctx.font = b.big ? font(900, 86) : b === this.popup ? font(800, 30) : font(900, 54)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    let fill: string | CanvasGradient = b.color
    if (b.rainbow) {
      const w = ctx.measureText(b.text).width
      const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0)
      const shift = (now / 600) % 1
      for (let k = 0; k < RAINBOW.length; k++) g.addColorStop((k / RAINBOW.length + shift) % 1, RAINBOW[k])
      fill = g
    }
    ctx.lineJoin = 'round'
    ctx.lineWidth = b.big ? 14 : 9
    ctx.strokeStyle = INK
    ctx.strokeText(b.text, 0, 0)
    ctx.fillStyle = fill
    ctx.fillText(b.text, 0, 0)
    ctx.restore()
  }

  private drawParticles(f: number): void {
    const ctx = this.ctx
    for (const p of this.particles) {
      if (!p.active) continue
      p.life -= f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      const drag = Math.pow(0.965, f)
      p.vx *= drag
      p.vy = p.vy * drag + (p.confetti ? 0.14 : 0.05) * f
      p.x += p.vx * f
      p.y += p.vy * f
      p.rot += p.vr * f
      const a = Math.min(1, (p.life / p.max) * 2)
      ctx.globalAlpha = a
      ctx.fillStyle = p.color
      if (!p.confetti) {
        const s = p.size * a
        ctx.fillRect(p.x - s / 2, p.y - 1.5, s, 3)
        ctx.fillRect(p.x - 1.5, p.y - s / 2, 3, s)
        continue
      }
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.scale(Math.cos(p.rot * 3), 1)
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private drawDebug(game: BowlingGame): void {
    const ctx = this.ctx
    ctx.font = `600 16px ${FONT_FAMILY}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = 'white'
    const throwInfo = game.lastThrow
    // i18n-ignore
    ctx.fillText(`phase ${game.phase} ${Math.round(game.phaseTime)}ms  wound ${game.swing.wound}  aim ${game.aimX.toFixed(2)}`, 12, 120)
    // i18n-ignore
    if (throwInfo) ctx.fillText(`last swing ${Math.round((throwInfo.angle * 180) / Math.PI)}° ${throwInfo.rate.toFixed(1)} rad/s power ${throwInfo.power.toFixed(2)}  target ${game.lane.ball.target.toFixed(2)}`, 12, 140)
    for (const p of game.lane.pins) {
      if (!p.standing || !this.project(p.x, 0, p.z)) continue
      ctx.strokeStyle = game.lane.isDown(p) ? 'red' : 'lime'
      ctx.beginPath()
      ctx.arc(this.px, this.py, PIN_R * this.ps, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
}

function farFirst(a: Pin, b: Pin): number {
  return b.z - a.z
}
