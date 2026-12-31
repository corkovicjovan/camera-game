import { PART_COUNT, TORSO } from '../../pose/poseMatch'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { artImage, preloadArt } from '../../game/art'
import { calm, particles, textScale } from '../../game/access'
import { drawPlayerMark } from '../../renderer/playerMarks'
import { BACK_BOTTOM, BACK_RIGHT, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, Shake, type Viewport } from '../../renderer/canvas'
import { drawSprite } from '../../renderer/sprites'
import {
  drawStickFigure, HEAD, HIP, JOINT_COUNT, L_AN, L_EL, L_HIP, L_KN, L_SH, L_WR, layoutFigure, NECK, R_AN, R_EL,
  R_HIP, R_KN, R_SH, R_WR
} from '../dance/figure'
import type { Shape } from './shapes'
import { CLOSE, FIT, RESULT_MS, type Grade, type Player, type ShapeWallState, type Tip } from './ShapeWallState'
import { t } from './text'
import { LM } from '../../pose/PoseDetector'
import { stageGap } from '../freeze/CallRenderer'

export const COLORS = ['#4FA3FF', '#FF7EB6'] as const
/** The player names as the voice says them; the screen shows playerName(). */
export const NAMES = ['Blue', 'Pink'] as const
const DEEP = ['#2569C9', '#D9407F'] as const
const GREEN = '#3DDC97'
const YELLOW = '#FFD23F'
const ORANGE = '#FF8A3D'
const RAINBOW = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF', '#FF7EB6']

/** The color of each grade; its text is text.ts `grade.<grade>`. */
const STAMP_COLOR: Record<Grade, string> = { perfect: GREEN, fit: GREEN, close: YELLOW, bonk: ORANGE }
const STAMP_KEY = {
  perfect: 'grade.perfect', fit: 'grade.fit', close: 'grade.close', bonk: 'grade.bonk'
} as const satisfies Record<Grade, string>
/** The text.ts key of each tip; the voice says the English TIPS. */
const TIP_KEY = {
  armsUp: 'tip.armsUp', armsDown: 'tip.armsDown', armUp: 'tip.armUp', armDown: 'tip.armDown',
  legsOut: 'tip.legsOut', legsIn: 'tip.legsIn', legOut: 'tip.legOut', legIn: 'tip.legIn',
  leanMore: 'tip.leanMore', standStraight: 'tip.standStraight'
} as const satisfies Record<Tip, string>

/**
 * The figure joints of each scored part, in part order (see pose/poseMatch): upper arm, forearm
 * (left, right), thigh, shin (left, right), torso.
 */
const PART_JOINTS: readonly (readonly [number, number])[] = [
  [L_SH, L_EL], [L_EL, L_WR], [R_SH, R_EL], [R_EL, R_WR],
  [L_HIP, L_KN], [L_KN, L_AN], [R_HIP, R_KN], [R_KN, R_AN],
  [HIP, NECK]
]

/** Hole widths as a share of the figure height: roomy, so a kid fits with a little slack. */
const ARM_W = 0.12
const LEG_W = 0.14
const TORSO_W = 0.27
const SHOULDER_W = 0.16
const HEAD_R = 0.14
/** The dark rim around each hole, extra width. */
const RIM_W = 0.05

/** Where the corridor ends: the point the walls come from, as a share of the view. */
const VANISH_Y = 0.42
/** The wall at the players, in view sizes: a bit bigger than the view, so it covers it. */
const WALL_RECT = { x: -0.06, y: -0.16, w: 1.12, h: 1.2 }
/** A part scoring at least this turns green on the guide. */
const PART_MATCHED = 0.6
/** A passing wall stops at the players this long, then flies past the camera in PASS_MS. */
const PASS_HOLD_MS = 350
const PASS_MS = 500
/** Sharpness of the wall layers: the wall is soft foam, it needs no retina pixels. */
const WALL_DPR = 1.25
/** The painted foam panel that the wall face is built from (public/art/objects). */
const WALL_PANEL = 'objects/wall-panel.webp'

const MAX_PARTICLES = 240
const MAX_POPUPS = 6


interface Particle {
  active: boolean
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

interface Popup {
  active: boolean
  x: number
  y: number
  text: string
  color: string
  start: number
}

function easeOutBack(k: number): number {
  const c = 1.7
  const t = k - 1
  return 1 + (c + 1) * t * t * t + c * t * t
}

function canvas2d(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context')
  return [canvas, ctx]
}

export class ShapeWallRenderer {
  private width = 0
  private height = 0
  private background: HTMLCanvasElement | null = null
  /** The wall face of the current shape, at the size of WALL_RECT, and the wall with holes for a frame. */
  private readonly face: HTMLCanvasElement
  private readonly faceCtx: CanvasRenderingContext2D
  private readonly wall: HTMLCanvasElement
  private readonly wallCtx: CanvasRenderingContext2D
  private faceColor = ''
  /** The face is built from the painted foam panels, not the blocks drawn in code. */
  private facePainted = false
  private res = 1
  /** Card size during the approach, and its position in the gap between or beside kids. */
  private cardSize = 0
  private cardX = 0
  private cardTop = 12
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly particles: Particle[] = []
  private readonly popups: Popup[] = []
  /** Figure joints of each player's hole, in screen px at the players (depth 1). */
  private readonly holes = [new Float32Array(JOINT_COUNT * 2), new Float32Array(JOINT_COUNT * 2)]
  private readonly holeSize = [0, 0]
  private readonly cardJoints = new Float32Array(JOINT_COUNT * 2)
  /** Eased green of each guide part, per player. */
  private readonly green = [new Float32Array(PART_COUNT), new Float32Array(PART_COUNT)]
  /** Figure torso length for a figure 1 tall, from dance/figure: turns a player's torso into a figure size. */
  private readonly torsoShare: number

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    ;[this.face, this.faceCtx] = canvas2d()
    ;[this.wall, this.wallCtx] = canvas2d()
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, size: 0, color: '', life: 0, max: 1 })
    }
    for (let i = 0; i < MAX_POPUPS; i++) this.popups.push({ active: false, x: 0, y: 0, text: '', color: '', start: 0 })
    const upright = new Float32Array(PART_COUNT)
    upright[TORSO] = Math.PI
    const j = new Float32Array(JOINT_COUNT * 2)
    layoutFigure(j, upright, 1, 0, 0)
    this.torsoShare = Math.hypot(j[NECK * 2] - j[HIP * 2], j[NECK * 2 + 1] - j[HIP * 2 + 1])
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.res = Math.min(view.dpr, WALL_DPR)
    this.cardSize = Math.min(view.width * 0.28, view.height * 0.24)
    this.cardX = 0
    this.wall.width = Math.max(1, Math.round(view.width * this.res))
    this.wall.height = Math.max(1, Math.round(view.height * this.res))
    this.face.width = Math.max(1, Math.round(view.width * WALL_RECT.w * this.res))
    this.face.height = Math.max(1, Math.round(view.height * WALL_RECT.h * this.res))
    this.faceColor = ''
    this.background = createLayer(view, (ctx, width, height) => this.paintCorridor(ctx, width, height), { margin: 24, opaque: true })
    preloadArt(WALL_PANEL)
  }

  // ------------------------------------------------------------------ effects

  shakeScreen(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  /** Confetti from a player's chest, or foam crumbs in the wall color. */
  burst(p: Player, count: number, colors: readonly string[] = RAINBOW): void {
    const x = p.anchorX
    const y = p.anchorY - p.torso * 0.6
    count = particles(count)
    for (let i = 0; i < count; i++) {
      const q = this.particles.find((q) => !q.active)
      if (!q) return
      const a = Math.random() * Math.PI * 2
      const v = 3 + Math.random() * 9
      q.active = true
      q.x = x
      q.y = y
      q.vx = Math.cos(a) * v
      q.vy = Math.sin(a) * v - 5
      q.rot = Math.random() * Math.PI
      q.vr = (Math.random() - 0.5) * 0.4
      q.size = 8 + Math.random() * 8
      q.color = colors[i % colors.length]
      q.life = q.max = 60 + Math.random() * 30
    }
  }

  popup(p: Player, text: string): void {
    const q = this.popups.find((q) => !q.active)
    if (!q) return
    q.active = true
    q.x = p.anchorX
    q.y = p.anchorY - p.torso * 0.4
    q.text = text
    q.color = YELLOW
    q.start = performance.now()
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    for (const p of this.popups) p.active = false
  }

  // ------------------------------------------------------------------ frame

  render(state: ShapeWallState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    const playing = state.running && !state.finished
    const inGame = (p: Player) => p.anchored && state.present(p, now)

    for (let i = 0; i < state.players.length; i++) {
      const p = state.players[i]
      if (p.anchored) this.layoutHole(i, state.shape, p)
    }

    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    if (this.background) drawLayer(ctx, this.background, -24, -24)

    // The wall is behind the players until it goes through them
    const { z, alpha, front, drop } = this.wallPose(state)
    if (playing && !front && alpha > 0) this.drawWall(state, z, alpha, drop, inGame)
    this.drawPlayers(state, inGame)
    if (playing && front && alpha > 0) this.drawWall(state, z, alpha, drop, inGame)

    if (playing && state.phase !== 'result') {
      for (const p of state.players) if (inGame(p)) this.drawGuide(state, p, now, f)
    }
    if (playing && state.phase === 'result') {
      for (const p of state.players) if (p.inWall && p.anchored) this.drawStamp(state, p, now)
    }
    this.drawParticles(f)
    if (debug) this.drawDebug(state)
    ctx.restore()

    this.drawPopups(now)
    this.drawHud(state, now, inGame)
    if (playing) {
      this.drawCard(state, inGame)
      if (state.count > 0) this.drawCount(state)
    }
  }

  /**
   * Depth, alpha and side of the wall now. A wall that everyone fit goes on past the camera,
   * in front of the players; a bonked wall bounces back and drops away.
   */
  private wallPose(state: ShapeWallState): { z: number; alpha: number; front: boolean; drop: number } {
    if (state.phase !== 'result') return { z: state.z, alpha: 1, front: false, drop: 0 }
    const t = state.phaseTime
    if (state.passed) {
      // A short stop with everyone in their holes, then on past the camera
      const k = Math.max(0, Math.min(1, (t - PASS_HOLD_MS) / PASS_MS))
      return { z: 1 - 0.55 * k, alpha: 1 - k * k, front: true, drop: 0 }
    }
    const k = t / RESULT_MS
    const back = 1 - Math.pow(1 - Math.min(1, k * 3), 3)
    const fall = Math.max(0, (k - 0.45) / 0.55)
    return { z: 1 + 0.4 * back, alpha: 1 - fall, front: false, drop: fall * fall * this.height * 0.5 }
  }

  /** Lays out a player's hole: the shape's figure with its hips on the player's hips, at the player's size. */
  private layoutHole(i: number, shape: Shape, p: Player): void {
    const out = this.holes[i]
    const size = Math.max(60, p.torso / this.torsoShare)
    this.holeSize[i] = size
    layoutFigure(out, shape.angles, size, p.anchorX, 0)
    const dy = p.anchorY - out[HIP * 2 + 1]
    for (let j = 0; j < JOINT_COUNT; j++) out[j * 2 + 1] += dy
  }

  private paintCorridor(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const vx = width / 2
    const vy = height * VANISH_Y
    // The far end: the size of the wall when it shows up
    const s = 1 / 16
    const ex0 = vx + (WALL_RECT.x * width - vx) * s
    const ex1 = vx + ((WALL_RECT.x + WALL_RECT.w) * width - vx) * s
    const ey0 = vy + (WALL_RECT.y * height - vy) * s
    const ey1 = vy + ((WALL_RECT.y + WALL_RECT.h) * height - vy) * s

    const quad = (pts: number[], fill: string | CanvasGradient) => {
      ctx.beginPath()
      ctx.moveTo(pts[0], pts[1])
      for (let k = 2; k < pts.length; k += 2) ctx.lineTo(pts[k], pts[k + 1])
      ctx.closePath()
      ctx.fillStyle = fill
      ctx.fill()
    }
    // Ceiling, side walls, floor
    const ceiling = ctx.createLinearGradient(0, 0, 0, ey0)
    ceiling.addColorStop(0, '#6C4FD6')
    ceiling.addColorStop(1, '#A58BFF')
    quad([0, 0, width, 0, ex1, ey0, ex0, ey0], ceiling)
    const left = ctx.createLinearGradient(0, 0, ex0, 0)
    left.addColorStop(0, '#2FB6C9')
    left.addColorStop(1, '#9BE6EE')
    quad([0, 0, ex0, ey0, ex0, ey1, 0, height], left)
    const right = ctx.createLinearGradient(width, 0, ex1, 0)
    right.addColorStop(0, '#FF8FB8')
    right.addColorStop(1, '#FFD0E2')
    quad([width, 0, width, height, ex1, ey1, ex1, ey0], right)
    const floor = ctx.createLinearGradient(0, ey1, 0, height)
    floor.addColorStop(0, '#FFE9B8')
    floor.addColorStop(1, '#FFC46B')
    quad([0, height, ex0, ey1, ex1, ey1, width, height], floor)
    // Far end: a bright doorway
    const glow = ctx.createRadialGradient(vx, vy, 0, vx, vy, (ex1 - ex0) * 1.2)
    glow.addColorStop(0, '#FFFFFF')
    glow.addColorStop(1, '#FFF3C4')
    ctx.fillStyle = glow
    ctx.fillRect(ex0, ey0, ex1 - ex0, ey1 - ey0)

    // Lanes on the floor and rails on the side walls, toward the far end
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.lineWidth = 4
    ctx.beginPath()
    for (let k = 0; k <= 8; k++) {
      const bx = -width * 0.5 + (width * 2 * k) / 8
      ctx.moveTo(vx + (bx - vx) * ((ey1 - vy) / (height - vy)), ey1)
      ctx.lineTo(bx, height)
    }
    ctx.stroke()
    // Floor bands at even depths
    ctx.strokeStyle = 'rgba(255, 170, 60, 0.45)'
    ctx.lineWidth = 3
    ctx.beginPath()
    for (let d = 1.4; d < 16; d *= 1.55) {
      const y = vy + (height * 1.04 - vy) / d
      if (y <= ey1) break
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
    }
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.lineWidth = 6
    ctx.beginPath()
    for (const share of [0.3, 0.7]) {
      ctx.moveTo(0, height * share)
      ctx.lineTo(ex0, ey0 + (ey1 - ey0) * share)
      ctx.moveTo(width, height * share)
      ctx.lineTo(ex1, ey0 + (ey1 - ey0) * share)
    }
    ctx.stroke()
    // Corridor edges
    ctx.strokeStyle = 'rgba(43, 45, 91, 0.25)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(ex0, ey0)
    ctx.moveTo(width, 0)
    ctx.lineTo(ex1, ey0)
    ctx.moveTo(0, height)
    ctx.lineTo(ex0, ey1)
    ctx.moveTo(width, height)
    ctx.lineTo(ex1, ey1)
    ctx.stroke()
  }

  /** Paints the foam wall face in one color: soft blocks with a shine and an ink edge. */
  private paintFace(color: string): void {
    const ctx = this.faceCtx
    const w = this.face.width
    const h = this.face.height
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const edge = Math.max(6, Math.min(w, h) * 0.012)
    ctx.beginPath()
    ctx.roundRect(edge / 2, edge / 2, w - edge, h - edge, Math.min(w, h) * 0.04)
    ctx.fillStyle = color
    ctx.fill()
    ctx.save()
    ctx.clip()
    const panel = artImage(WALL_PANEL)
    this.facePainted = panel !== null
    if (panel) {
      // The painted foam panels in rows, every other row shifted half a panel, then turned to
      // the shape's color: the 'color' blend keeps the panels' light and shade
      const size = Math.min(w, h) * 0.2
      const step = size * 0.86
      for (let row = 0; row * step < h; row++) {
        for (let x = -(row % 2) * step * 0.5 - size * 0.07; x < w; x += step) {
          ctx.drawImage(panel, x, row * step - size * 0.07, size, size)
        }
      }
      ctx.globalCompositeOperation = 'color'
      ctx.fillStyle = color
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'source-over'
    } else {
      // Foam blocks, every other row shifted half a block
      const bh = Math.min(w, h) * 0.11
      const bw = bh * 2
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
      ctx.strokeStyle = 'rgba(43, 45, 91, 0.16)'
      ctx.lineWidth = Math.max(2, bh * 0.06)
      for (let row = 0; row * bh < h; row++) {
        for (let x = -(row % 2) * bw * 0.5; x < w; x += bw) {
          ctx.beginPath()
          ctx.roundRect(x + bh * 0.06, row * bh + bh * 0.06, bw - bh * 0.12, bh - bh * 0.12, bh * 0.2)
          ctx.fill()
          ctx.stroke()
        }
      }
    }
    // Shine along the top
    const shine = ctx.createLinearGradient(0, 0, 0, h * 0.2)
    shine.addColorStop(0, 'rgba(255, 255, 255, 0.45)')
    shine.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = shine
    ctx.fillRect(0, 0, w, h * 0.2)
    ctx.restore()
    ctx.lineWidth = edge
    ctx.strokeStyle = INK
    ctx.stroke()
    this.faceColor = color
  }

  /** The wall at depth z, with a hole for each player in the game. */
  private drawWall(state: ShapeWallState, z: number, alpha: number, drop: number, inGame: (p: Player) => boolean): void {
    const shape = state.shape
    if (this.faceColor !== shape.spec.color || (!this.facePainted && artImage(WALL_PANEL))) this.paintFace(shape.spec.color)
    const { width, height, res } = this
    const s = 1 / z
    const vx = width / 2
    const vy = height * VANISH_Y
    const ctx = this.ctx

    // A soft shadow on the floor under the wall
    if (drop === 0) {
      const sy = vy + (height * 1.04 - vy) * s
      ctx.fillStyle = 'rgba(43, 45, 91, 0.18)'
      ctx.beginPath()
      ctx.ellipse(vx, sy, width * 0.62 * s, Math.max(4, 26 * s), 0, 0, Math.PI * 2)
      ctx.fill()
    }

    const w = this.wallCtx
    w.setTransform(1, 0, 0, 1, 0, 0)
    w.globalCompositeOperation = 'source-over'
    w.clearRect(0, 0, this.wall.width, this.wall.height)
    // Screen point P at depth z is at V + (P - V) * s
    w.setTransform(res * s, 0, 0, res * s, res * vx * (1 - s), res * (vy * (1 - s) + drop))
    w.drawImage(this.face, WALL_RECT.x * width, WALL_RECT.y * height, WALL_RECT.w * width, WALL_RECT.h * height)
    const players = state.players.filter((p) => p.anchored && (state.phase === 'result' ? p.inWall : inGame(p)))
    // Dark rim, then the hole itself
    w.globalCompositeOperation = 'source-atop'
    for (const p of players) this.holePath(w, p.slot, RIM_W, 'rgba(43, 45, 91, 0.55)')
    w.globalCompositeOperation = 'destination-out'
    for (const p of players) this.holePath(w, p.slot, 0, 'black')
    w.globalCompositeOperation = 'source-over'

    ctx.globalAlpha = alpha
    ctx.drawImage(this.wall, 0, 0, width, height)
    ctx.globalAlpha = 1
  }

  /** Strokes the body-shaped hole of one player, `extra` wider (share of the figure height). */
  private holePath(ctx: CanvasRenderingContext2D, slot: number, extra: number, color: string): void {
    const j = this.holes[slot]
    const size = this.holeSize[slot]
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = ctx.fillStyle = color
    const line = (pairs: readonly number[], width: number) => {
      ctx.beginPath()
      for (let k = 0; k < pairs.length; k += 2) {
        ctx.moveTo(j[pairs[k] * 2], j[pairs[k] * 2 + 1])
        ctx.lineTo(j[pairs[k + 1] * 2], j[pairs[k + 1] * 2 + 1])
      }
      ctx.lineWidth = (width + extra) * size
      ctx.stroke()
    }
    line([L_HIP, L_KN, L_KN, L_AN, R_HIP, R_KN, R_KN, R_AN, L_HIP, R_HIP], LEG_W)
    line([HIP, NECK], TORSO_W)
    line([L_SH, R_SH], SHOULDER_W)
    line([L_SH, L_EL, L_EL, L_WR, R_SH, R_EL, R_EL, R_WR], ARM_W)
    ctx.beginPath()
    ctx.arc(j[HEAD * 2], j[HEAD * 2 + 1], (HEAD_R + extra / 2) * size, 0, Math.PI * 2)
    ctx.fill()
  }

  /**
   * The players. With two players each side glows in its color; a bonked player wobbles. This is
   * the one place that draws the camera picture.
   */
  private drawPlayers(state: ShapeWallState, inGame: (p: Player) => boolean): void {
    const ctx = this.ctx
    const { width, height } = this
    const rect = coverRect(width, height, this.cameraAspect())
    const [blue, pink] = state.players
    const two = inGame(blue) && inGame(pink)
    const split = two ? (blue.anchorX + pink.anchorX) / 2 : 0
    const sides = two ? [blue, pink] : [inGame(pink) && !inGame(blue) ? pink : blue]
    for (const p of sides) {
      ctx.save()
      if (two) {
        ctx.beginPath()
        if (p.slot === 0) ctx.rect(-40, -40, split + 40, height + 80)
        else ctx.rect(split, -40, width - split + 40, height + 80)
        ctx.clip()
      }
      const bonk = state.phase === 'result' && p.inWall && p.grade === 'bonk' ? state.phaseTime : Infinity
      if (bonk < 700) {
        // Pushed back a little by the soft wall, then a wobble
        const k = bonk / 700
        const push = Math.sin(k * Math.PI) * 0.06
        // Calm effects: pushed back only, no wobble
        const tilt = calm() ? 0 : Math.sin(k * Math.PI * 5) * 0.05 * (1 - k)
        ctx.translate(p.anchorX, p.anchorY)
        ctx.rotate(tilt)
        ctx.scale(1 - push, 1 - push)
        ctx.translate(-p.anchorX, -p.anchorY)
      }
      drawGroundedPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, COLORS[p.slot],
        { light: '#FFE1A9', floor: 'standing', slot: p.slot })
      ctx.restore()
    }
  }

  /** The shape as a stick figure on the player: each part turns green when the player matches it. */
  private drawGuide(state: ShapeWallState, p: Player, now: number, f: number): void {
    const ctx = this.ctx
    const j = this.holes[p.slot]
    const size = this.holeSize[p.slot]
    const green = this.green[p.slot]
    const shape = state.shape
    const alpha = state.phase === 'preview' ? Math.min(1, state.phaseTime / 500) * 0.8 : 0.9
    ctx.lineCap = 'round'
    ctx.globalAlpha = alpha
    // Ink under every part, so the guide reads on any background
    const ink = Math.max(7, size * 0.024)
    const core = ink * 0.55
    ctx.strokeStyle = INK
    ctx.lineWidth = ink
    ctx.beginPath()
    for (let i = 0; i < PART_COUNT; i++) {
      const [a, b] = PART_JOINTS[i]
      ctx.moveTo(j[a * 2], j[a * 2 + 1])
      ctx.lineTo(j[b * 2], j[b * 2 + 1])
    }
    ctx.stroke()
    for (let i = 0; i < PART_COUNT; i++) {
      const target = shape.weights[i] === 0 ? 0 : p.partScores[i] >= PART_MATCHED ? 1 : 0
      green[i] += (target - green[i]) * Math.min(1, 0.2 * f)
      const [a, b] = PART_JOINTS[i]
      ctx.strokeStyle = shape.weights[i] === 0 ? 'rgba(255, 255, 255, 0.55)'
        : green[i] > 0.5 ? GREEN : 'white'
      ctx.lineWidth = core
      ctx.beginPath()
      ctx.moveTo(j[a * 2], j[a * 2 + 1])
      ctx.lineTo(j[b * 2], j[b * 2 + 1])
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(j[HEAD * 2], j[HEAD * 2 + 1], size * HEAD_R * 0.6, 0, Math.PI * 2)
    ctx.lineWidth = ink
    ctx.strokeStyle = INK
    ctx.stroke()
    ctx.lineWidth = core
    ctx.strokeStyle = p.fitting ? GREEN : 'white'
    ctx.stroke()
    ctx.globalAlpha = 1

    // Two players: each one's shape beside the head of the guide, as the glows differ by color only
    if (state.players.every((q) => q.anchored && state.present(q, now))) {
      drawPlayerMark(ctx, p.slot, j[HEAD * 2] + size * HEAD_R * 1.9, j[HEAD * 2 + 1], Math.max(12, size * 0.05), COLORS[p.slot], INK)
    }

    // Over the head: "Hold it!" while the player fits, "Almost!" when near
    if (state.phase === 'approach' && p.meter >= CLOSE) {
      const fit = p.meter >= FIT
      const fontSize = Math.round(Math.min(40, Math.max(22, size * 0.06)) * textScale())
      const y = Math.max(12 + this.cardSize + fontSize, j[HEAD * 2 + 1] - size * HEAD_R - fontSize)
      const pulse = fit ? 1 + Math.max(0, Math.sin(now / 110)) * 0.08 : 1
      ctx.save()
      ctx.translate(j[HEAD * 2], y)
      ctx.scale(pulse, pulse)
      ctx.font = `800 ${fontSize}px ${FONT_FAMILY}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, t(fit ? 'holdIt' : 'almost'), 0, 0, fit ? GREEN : YELLOW, 6)
      ctx.restore()
    }
  }

  /** The grade over a player's head, a tip for a miss, and dizzy stars for a bonk. */
  private drawStamp(state: ShapeWallState, p: Player, now: number): void {
    if (!p.grade) return
    const ctx = this.ctx
    const j = this.holes[p.slot]
    const size = this.holeSize[p.slot]
    const age = state.phaseTime
    // Dizzy stars around the head, under the text
    if (p.grade === 'bonk' && age < 1300) {
      const hx = p.anchorX
      const hy = p.anchorY - p.torso * 1.45
      const r = p.torso * 0.4
      for (let k = 0; k < 3; k++) {
        const a = now / 220 + (k * Math.PI * 2) / 3
        drawSprite(ctx, 'star', hx + Math.cos(a) * r, hy + Math.sin(a) * r * 0.35, Math.max(24, p.torso * 0.22), a)
      }
    }
    const grow = age < 260 ? 0.4 + easeOutBack(age / 260) * 0.6 : 1
    const fade = age > RESULT_MS - 300 ? Math.max(0, (RESULT_MS - age) / 300) : 1
    const fontSize = Math.round(Math.min(this.width * 0.075, 84, Math.max(34, size * 0.09)) * textScale())
    const text = t(STAMP_KEY[p.grade])
    const color = STAMP_COLOR[p.grade]
    ctx.font = `900 ${fontSize}px ${FONT_FAMILY}`
    const halfText = ctx.measureText(text).width / 2 + 10
    // On the screen, on the player's own half when two play, and below the card and the scores
    const two = state.players.every((q) => q.inWall)
    const half = this.width / 2
    const left = two && p.slot === 1 ? half : 0
    const right = two && p.slot === 0 ? half : this.width
    const lo = left + halfText
    const hi = right - halfText
    const x = lo < hi ? Math.min(hi, Math.max(lo, j[HEAD * 2])) : (lo + hi) / 2
    const y = Math.max(12 + this.cardSize + fontSize * 0.7, j[HEAD * 2 + 1] - size * 0.2)
    ctx.save()
    ctx.globalAlpha = fade
    ctx.translate(x, y)
    ctx.rotate(p.grade === 'bonk' ? Math.sin(age / 60) * 0.06 : -0.06)
    ctx.scale(grow, grow)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, text, 0, 0, color, Math.max(8, fontSize * 0.16))
    if (p.tip) {
      // The tip shrinks to stay on the player's side of the screen
      const tip = t(TIP_KEY[p.tip])
      const tipSize = Math.round(fontSize * 0.45)
      ctx.font = `800 ${tipSize}px ${FONT_FAMILY}`
      const room = (2 * Math.min(x - left, right - x) - 20) / grow
      const tipWidth = ctx.measureText(tip).width
      if (room > 0 && tipWidth > room) ctx.font = `800 ${Math.floor(tipSize * room / tipWidth)}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, tip, 0, fontSize * 0.8, 'white', Math.max(6, fontSize * 0.1))
    }
    ctx.restore()
  }

  /** Grow in a gap, not over a face. Use the same gap right through the countdown. */
  private drawCard(state: ShapeWallState, inGame: (p: Player) => boolean): void {
    const ctx = this.ctx
    const { width, height } = this
    const shape = state.shape
    const heads = state.players.filter(inGame).map(p => ({
      x: p.joints[LM.nose * 2], radius: p.torso * 0.45 + 8,
      bottom: p.joints[LM.nose * 2 + 1] + p.torso * 0.55
    }))
    const two = heads.length > 1
    const gap = stageGap(heads, 12, width - 12)
    const small = this.cardSize
    const tight = gap.width < small + 8
    const big = Math.min(width * (two ? 0.34 : 0.46), height * (two ? 0.32 : 0.42), tight ? width : gap.width - 8)
    let size = small
    this.cardX = tight ? width / 2 : gap.x
    // Below Back and the badges in a side gap; below the faces if there's no gap at all.
    const underBadge = gap.x - small / 2 < BACK_RIGHT + 100 || (two && gap.x + small / 2 > width - 120)
    this.cardTop = underBadge ? Math.min(height * 0.35, 144) : 12
    if (tight) this.cardTop = Math.max(this.cardTop, ...heads.map(head => head.bottom + 8))
    const x = this.cardX
    let y = this.cardTop + small / 2
    if (state.phase === 'preview') {
      const t = state.phaseTime
      const end = state.previewMs
      const pop = t < 350 ? easeOutBack(t / 350) : 1
      // Moves up to its small place in the last part of the preview
      const k = Math.max(0, (t - (end - 400)) / 400)
      const e = k * k * (3 - 2 * k)
      size = (big + (small - big) * e) * Math.min(1, pop)
      const previewY = Math.max(height * 0.4, this.cardTop + big / 2)
      y = previewY + (y - previewY) * e
    }
    if (size < 4) return
    ctx.save()
    ctx.translate(x - size / 2, y - size / 2)
    const r = size * 0.14
    ctx.beginPath()
    ctx.roundRect(0, 0, size, size, r)
    ctx.fillStyle = shape.spec.color
    ctx.fill()
    ctx.lineWidth = Math.max(3, size * 0.035)
    ctx.strokeStyle = INK
    ctx.stroke()
    ctx.lineWidth = Math.max(2, size * 0.02)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
    ctx.beginPath()
    ctx.roundRect(size * 0.06, size * 0.06, size * 0.88, size * 0.88, r * 0.7)
    ctx.stroke()

    // The figure in the upper part of the card, centered
    const j = this.cardJoints
    const top = size * 0.1
    const bottom = size * 0.74
    let figure = (bottom - top) / 1.1
    for (let pass = 0; pass < 2; pass++) {
      layoutFigure(j, shape.angles, figure, size / 2, bottom)
      let minX = Infinity, maxX = -Infinity, minY = Infinity
      for (let k = 0; k < JOINT_COUNT; k++) {
        minX = Math.min(minX, j[k * 2])
        maxX = Math.max(maxX, j[k * 2])
        minY = Math.min(minY, j[k * 2 + 1])
      }
      minY = Math.min(minY, j[HEAD * 2 + 1] - figure * 0.1)
      if (pass === 0) {
        figure *= Math.min(1, (size * 0.78) / (maxX - minX + figure * 0.1), (bottom - top) / (bottom - minY))
        continue
      }
      const shift = size / 2 - (minX + maxX) / 2
      for (let k = 0; k < JOINT_COUNT; k++) j[k * 2] += shift
    }
    drawStickFigure(ctx, j, figure)

    const nameSize = Math.round(size * 0.14 * textScale())
    ctx.font = `800 ${nameSize}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const name = t(shape.spec.name)
    const nameWidth = ctx.measureText(name).width
    if (nameWidth > size * 0.9) ctx.font = `800 ${Math.floor(nameSize * size * 0.9 / nameWidth)}px ${FONT_FAMILY}`
    drawOutlinedText(ctx, name, size / 2, size * 0.86, 'white', Math.max(4, size * 0.035))
    ctx.restore()
  }

  /** 3-2-1 in the same gap as the card. */
  private drawCount(state: ShapeWallState): void {
    const ctx = this.ctx
    const small = this.cardSize
    const k = 1 - (((state.approachMs - state.phaseTime) / state.countStepMs) % 1)
    const grow = k < 0.25 ? 0.5 + easeOutBack(k / 0.25) * 0.5 : 1
    const fontSize = Math.round(Math.min(110, small * 0.75))
    ctx.save()
    ctx.translate(this.cardX, this.cardTop + small + fontSize * 0.65)
    ctx.scale(grow, grow)
    ctx.font = `900 ${fontSize}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, String(state.count), 0, 0, state.count === 1 ? YELLOW : 'white', Math.max(8, fontSize * 0.12))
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
      p.vx *= Math.pow(0.96, f)
      p.vy = p.vy * Math.pow(0.96, f) + 0.14 * f
      p.x += p.vx * f
      p.y += p.vy * f
      p.rot += p.vr * f
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 2)
      ctx.fillStyle = p.color
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.scale(Math.cos(p.rot * 3), 1)
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private drawPopups(now: number): void {
    const ctx = this.ctx
    ctx.font = `800 ${Math.round(52 * textScale())}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of this.popups) {
      if (!p.active) continue
      const k = (now - p.start) / 1100
      if (k >= 1) {
        p.active = false
        continue
      }
      const s = k < 0.15 ? easeOutBack(k / 0.15) : 1
      ctx.save()
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1
      ctx.translate(p.x, p.y - k * 90)
      ctx.scale(s, s)
      drawOutlinedText(ctx, p.text, 0, 0, p.color, 9)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private drawHud(state: ShapeWallState, now: number, inGame: (p: Player) => boolean): void {
    const ctx = this.ctx
    const { width } = this
    const badgeR = Math.min(36, width * 0.07) * textScale()
    // The badges sit right of the Back button while Blue's badge stays clear of the card in the
    // middle (two players); else both go below Back
    const beside = BACK_RIGHT + badgeR * 2 + 8 < width / 2 - this.cardSize / 2
    const side = beside ? BACK_RIGHT : 14
    const top = beside ? 14 + badgeR : BACK_BOTTOM + 8 + badgeR
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of state.players) {
      if (!p.played && !inGame(p)) continue
      const x = p.slot === 0 ? side + badgeR : width - 14 - badgeR
      const pulse = state.phase === 'result' && p.inWall && p.points > 0 ? 1 + Math.max(0, Math.sin(now / 90)) * 0.06 : 1
      ctx.beginPath()
      ctx.arc(x, top, badgeR * pulse, 0, Math.PI * 2)
      ctx.fillStyle = COLORS[p.slot]
      ctx.fill()
      ctx.lineWidth = 5
      ctx.strokeStyle = 'white'
      ctx.stroke()
      ctx.lineWidth = 3
      ctx.strokeStyle = DEEP[p.slot]
      ctx.beginPath()
      ctx.arc(x, top, badgeR * pulse + 4, 0, Math.PI * 2)
      ctx.stroke()
      ctx.font = `800 ${Math.round(34 * textScale())}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, String(p.score), x, top + 2, 'white', 6)
      // The player's shape at the inner bottom of the badge, so the scores do not rely on color
      drawPlayerMark(ctx, p.slot, x + (p.slot === 0 ? 1 : -1) * badgeR * 0.85, top + badgeR * 0.75, badgeR * 0.42, COLORS[p.slot], INK)
    }
    if (!state.running || state.finished) return

    // One dot per wall under the score badges: done, now, to come
    const dotR = Math.min(7, width * 0.012)
    const gap = dotR * 3
    const x0 = 14 + dotR
    const y = top + badgeR + 24
    for (let w = 0; w < state.walls; w++) {
      const current = w === state.wall
      ctx.beginPath()
      ctx.arc(x0 + w * gap, y, current ? dotR * 1.4 : dotR, 0, Math.PI * 2)
      ctx.fillStyle = w < state.wall ? YELLOW : current ? 'white' : 'rgba(255, 255, 255, 0.45)'
      ctx.fill()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = INK
      ctx.stroke()
    }
  }

  private drawDebug(state: ShapeWallState): void {
    const ctx = this.ctx
    ctx.font = `700 18px ${FONT_FAMILY}`
    ctx.textAlign = 'left'
    ctx.fillStyle = INK
    const text = state.players.map((p) => `${NAMES[p.slot]} ${p.match.toFixed(2)}/${p.best.toFixed(2)}`).join('  ')
    // i18n-ignore
    ctx.fillText(`${state.phase} wall ${state.wall} z ${state.z.toFixed(2)}  ${text}`, 20, this.height - 20)
  }
}
