import { playClock } from '../../game/playClock'
import { artReady, loadArt } from '../../game/art'
import type { BodyLayers } from '../../renderer/body'
import { playerLayers } from '../../renderer/playerLayers'
import { BACK_BOTTOM, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, Shake, type Viewport } from '../../renderer/canvas'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { drawPlayerMark, PLAYER_COLORS as MARK_COLORS } from '../../renderer/playerMarks'
import { particles, textScale } from '../../game/access'
import { clamp } from '../../game/math'
import {
  AFTER_MS, COMBO_BONUS_FROM, MAX_PLAYERS, pitchLayout, ROUND_MS, screenX, screenY, ZONES, type Ball, type GoalieState, type Pitch
} from './GoalieState'
import { playerName } from '../../i18n'
import { t } from './text'

/**
 * Blue and Pink, as in the other games. One kid gets the gold ring. Two kids also get their
 * shape (circle, triangle) on the ring, over the head and by the score, so color is not the
 * only clue for whose ball it is.
 */
const PLAYER_COLORS = MARK_COLORS
const SOLO_COLOR = '#FFC93C'
const MARGIN = 20
/** The ball sprite is drawn this big and scaled down. */
const BALL_SPRITE = 256
const MAX_PARTICLES = 140
const MAX_POPUPS = 6
/** The net shakes this long after a goal. */
const NET_MS = 700
/** The back of the net is at this scale (the goal line is at 1), and this part of the goal high. */
const NET_DEPTH = 0.8
const NET_BACK_HEIGHT = 0.7
/** Colors of the goal, as on the Goalie card: white posts with pink feet, a yellow and blue net. */
const NET_COLORS = ['#FFC93C', '#5EC8F2']
const POST_FOOT = '#FF7FA8'
/** The kicker: shirt, skin, hair. */
const SHIRT = '#FF7A59'
const SKIN = '#F7C9A3'
const HAIR = '#7A4B2A'
/** The kick: the leg swings through the ball in this long, then follows through. */
const KICK_MS = 260
/** After a shot the kicker walks back to the start of the run-up in this long. */
const WALK_BACK_MS = 500

/** A HUD font of `px` pixels, bigger with "Bigger text" (this HUD does not use beginHud). */
function font(px: number): string {
  return `800 ${Math.round(px * textScale())}px ${FONT_FAMILY}`
}

interface Particle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  life: number
}

interface Popup {
  active: boolean
  x: number
  y: number
  text: string
  color: string
  life: number
}

/** A joint of the kicker's leg, in kicker heights from the feet. */
interface Leg {
  kneeX: number
  kneeY: number
  footX: number
  footY: number
  /** The foot nearer to us (lifted behind) is drawn bigger. */
  footSize: number
}

/**
 * Draws the field from behind the kicker, the goal with the kid in it, the aim ring, the ball,
 * the kicker and the HUD.
 */
export class GoalieRenderer {
  private width = 0
  private height = 0
  /** The score and the lines under it start below the Back button. */
  private hudTop = BACK_BOTTOM + 4
  private background: HTMLCanvasElement | null = null
  /** The Nano Banana ball; the ball drawn in code until it loads. */
  private readonly ballArt = loadArt('objects/goalie-ball.webp')
  private readonly ballSprite = makeBall()
  private readonly particles: Particle[] = []
  private readonly popups: Popup[] = []
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly legs: [Leg, Leg] = [
    { kneeX: 0, kneeY: 0, footX: 0, footY: 0, footSize: 1 },
    { kneeX: 0, kneeY: 0, footX: 0, footY: 0, footSize: 1 }
  ]
  private netAt = -Infinity

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) this.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, color: '', life: 0 })
    for (let i = 0; i < MAX_POPUPS; i++) this.popups.push({ active: false, x: 0, y: 0, text: '', color: '', life: 0 })
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.hudTop = view.safe.top + BACK_BOTTOM + 4
    this.background = createLayer(view, paintField, { margin: MARGIN, opaque: true })
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    for (const p of this.popups) p.active = false
    this.netAt = -Infinity
  }

  /** Confetti stars where the ball was stopped. */
  save(ball: Ball, points: number, color: string): void {
    const count = particles(points > 1 ? 26 : 18)
    for (let i = 0; i < count; i++) {
      const p = this.particles.find((p) => !p.active)
      if (!p) break
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.3
      const speed = 3 + Math.random() * 5
      p.active = true
      p.x = ball.tx
      p.y = ball.ty
      p.vx = Math.cos(a) * speed
      p.vy = Math.sin(a) * speed - 2
      p.size = 4 + Math.random() * 6
      p.color = i % 3 === 0 ? 'white' : i % 3 === 1 ? color : '#FFC93C'
      p.life = 1
    }
    this.popup(ball.tx, ball.ty - ball.radius * 2.4, points > 1 ? t('savePoints', { n: points }) : t('save'), points > 1 ? '#FFD23F' : 'white')
    this.shake.trigger(points > 1 ? 6 : 4, 140)
  }

  /** The ball went in: the net shakes, a soft "Oops!". */
  goal(ball: Ball): void {
    this.netAt = playClock.now()
    this.popup(ball.tx, ball.ty - ball.radius * 2.4, t('oops'), '#FF9F80')
    this.shake.trigger(3, 160)
  }

  private popup(x: number, y: number, text: string, color: string): void {
    const p = this.popups.find((p) => !p.active) ?? this.popups[0]
    Object.assign(p, { active: true, x, y: Math.max(110, y), text, color, life: 1 })
  }

  render(state: GoalieState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    if (this.background) drawLayer(ctx, this.background, -MARGIN, -MARGIN)

    const ball = state.ball
    this.drawGoal(state.pitch, now)
    // A goal: the ball is in the net, behind the kid
    if (ball.phase === 'goal') this.drawBall(state, ball)
    this.drawPlayers(state, now)
    this.drawRing(state, now)
    if (ball.phase !== 'goal') this.drawBall(state, ball)
    this.drawKicker(state, now)
    this.drawEffects(f)
    if (debug) this.drawPoints(state)
    ctx.restore()

    this.drawHud(state)
  }

  /**
   * Only the goalie, with the rim in the color of their ring. Keep the goal bounds even
   * when an individual mask replaces the halfway cut.
   */
  private drawPlayers(state: GoalieState, now: number): void {
    const v = state.view
    if (v.height === 0) return
    const ctx = this.ctx
    const p = state.pitch
    const goalie = state.goalie
    const pad = p.goalHeight * 0.3
    let left = p.cx - p.goalWidth / 2 - pad
    let right = p.cx + p.goalWidth / 2 + pad
    const present = state.presentMask(now)
    const own = playerLayers(this.body, goalie)
    if (!own && present === 3) {
      const a = state.keepers[goalie].anchors
      const b = state.keepers[1 - goalie].anchors
      const me = (a.shoulderX + a.hipX) / 2
      const other = (b.shoulderX + b.hipX) / 2
      const split = (me + other) / 2
      if (other > me) right = Math.min(right, split)
      else left = Math.max(left, split)
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(left, 0, right - left, p.line + p.goalHeight * 0.08)
    ctx.clip()
    drawGroundedPlayer(ctx, own ?? this.body, v.x + v.width / 2, v.y, v.height, this.colorOf(state, goalie),
      { light: '#FFE6AE', floor: p.line, slot: goalie })
    ctx.restore()
    // Two kids: the shape of the kid in the goal over the head, so the halo color is not the only clue
    const a = state.keepers[goalie].anchors
    if ((state.joined & 3) === 3 && present & (1 << goalie) && a.torso > 0) {
      const r = Math.max(10, a.torso * 0.22)
      drawPlayerMark(ctx, goalie, a.noseX, Math.max(r + 4, a.noseY - a.torso * 0.9), r)
    }
  }

  /** The color of the ring and of the saves of one kid. */
  colorOf(state: GoalieState, player: number): string {
    return (state.joined & 3) === 3 ? PLAYER_COLORS[player] : SOLO_COLOR
  }

  /**
   * The goal on the goal line: the net box behind (it shakes after a goal), then white posts
   * and the crossbar in front of it. The kid stands in front of the posts.
   */
  private drawGoal(pitch: Pitch, now: number): void {
    const ctx = this.ctx
    const half = pitch.goalWidth / 2
    const goalH = pitch.goalHeight
    const post = Math.max(5, goalH * 0.045)
    const frontL = pitch.cx - half
    const frontR = pitch.cx + half
    const top = pitch.line - goalH
    const backL = screenX(pitch, -half, NET_DEPTH)
    const backR = screenX(pitch, half, NET_DEPTH)
    const backGround = screenY(pitch, 0, NET_DEPTH)
    const backTop = screenY(pitch, goalH * NET_BACK_HEIGHT, NET_DEPTH)
    // The net box: back, sides and roof, light so the kid stands out
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'
    ctx.beginPath()
    ctx.moveTo(frontL, pitch.line)
    ctx.lineTo(frontL, top)
    ctx.lineTo(frontR, top)
    ctx.lineTo(frontR, pitch.line)
    ctx.lineTo(backR, backGround)
    ctx.lineTo(backL, backGround)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
    ctx.fillRect(backL, backTop, backR - backL, backGround - backTop)
    // The mesh of the back, moved by a wave after a goal
    const shake = (now - this.netAt) / NET_MS
    const wave = shake >= 0 && shake < 1 ? Math.sin(shake * Math.PI * 5) * (1 - shake) * goalH * 0.03 : 0
    const cells = 12
    const step = (backR - backL) / cells
    ctx.lineWidth = Math.max(1.5, goalH * 0.008)
    for (let i = 1; i < cells; i++) {
      ctx.strokeStyle = NET_COLORS[i % 2]
      ctx.beginPath()
      ctx.moveTo(backL + i * step, backTop)
      ctx.quadraticCurveTo(backL + i * step + wave, (backTop + backGround) / 2, backL + i * step, backGround)
      ctx.stroke()
    }
    const rows = 5
    for (let i = 1; i < rows; i++) {
      const y = backTop + ((backGround - backTop) * i) / rows
      ctx.strokeStyle = NET_COLORS[(i + 1) % 2]
      ctx.beginPath()
      ctx.moveTo(backL, y)
      ctx.quadraticCurveTo(pitch.cx, y + wave, backR, y)
      ctx.stroke()
    }
    // Side and roof mesh: lines from the posts and the bar back to the back frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)'
    ctx.beginPath()
    for (let i = 1; i < rows; i++) {
      const k = i / rows
      for (const [front, back] of [[frontL, backL], [frontR, backR]]) {
        ctx.moveTo(front, top + goalH * k)
        ctx.lineTo(back, backTop + (backGround - backTop) * k)
      }
    }
    for (let i = 1; i < cells; i++) {
      const k = i / cells
      ctx.moveTo(frontL + (frontR - frontL) * k, top)
      ctx.lineTo(backL + (backR - backL) * k, backTop)
    }
    ctx.stroke()
    // The back frame: thin bars
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
    ctx.lineWidth = post * 0.4
    ctx.beginPath()
    ctx.moveTo(backL, backGround)
    ctx.lineTo(backL, backTop)
    ctx.lineTo(backR, backTop)
    ctx.lineTo(backR, backGround)
    ctx.moveTo(frontL, top)
    ctx.lineTo(backL, backTop)
    ctx.moveTo(frontR, top)
    ctx.lineTo(backR, backTop)
    ctx.stroke()
    // Front posts and crossbar, round like the card's goal, with pink feet
    ctx.fillStyle = 'rgba(43, 45, 91, 0.18)'
    ctx.fillRect(frontL - post, pitch.line - post * 0.2, frontR - frontL + post * 2, post * 0.5)
    ctx.fillStyle = 'white'
    ctx.strokeStyle = 'rgba(43, 45, 91, 0.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(frontL - post, top - post, post, goalH + post, post / 2)
    ctx.roundRect(frontR, top - post, post, goalH + post, post / 2)
    ctx.roundRect(frontL - post, top - post, frontR - frontL + post * 2, post, post / 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = POST_FOOT
    for (const x of [frontL - post / 2, frontR + post / 2]) {
      ctx.beginPath()
      ctx.ellipse(x, pitch.line, post * 0.85, post * 0.45, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  /**
   * The kicker near us, seen from behind: runs up to the ball during the aim, leaning toward
   * the side the ball will go, kicks it, then walks back for the next shot.
   */
  private drawKicker(state: GoalieState, now: number): void {
    const ctx = this.ctx
    const pitch = state.pitch
    const ball = state.ball
    const h = Math.min(this.height * 0.34, this.width * 0.7)
    // The ball lies on the kick spot; the kicker plants the left foot beside it
    const ballR = ball.radius > 0 ? ball.radius * pitch.near : pitch.goalHeight * 0.075 * pitch.near
    const plantX = pitch.cx - ballR - h * 0.06
    const plantY = Math.min(this.height * 0.995, screenY(pitch, 0, pitch.near) + h * 0.1)
    const age = state.clock - ball.at
    // 0 at the start of the run-up, 1 at the ball
    let run = 1
    if (ball.phase === 'idle') run = Math.max(0, 1 - age / WALK_BACK_MS)
    else if (ball.phase === 'aim') run = Math.min(1, age / (state.tuning.aimMs * 0.8))
    const moving = (ball.phase === 'aim' && run < 1) || (ball.phase === 'idle' && run > 0)
    // The last part of the aim: the kicking leg swings back. The flight: it swings through
    const back = ball.phase === 'aim' ? clamp((age / state.tuning.aimMs - 0.75) * 4, 0, 1) : 0
    const kick = ball.phase === 'fly' ? Math.min(1, age / KICK_MS) : ball.phase === 'saved' || ball.phase === 'goal' ? 1 : 0
    // The side the ball will go shows from `hintFrom` of the run-up on (later on higher levels):
    // the kicker curves the run-up in from the other side, turns and leans that way
    const { hintFrom } = state.tuning
    const hint = ball.phase === 'fly' ? 1
      : ball.phase === 'aim' ? clamp(((age / state.tuning.aimMs - hintFrom) / (1 - hintFrom)) * 2, 0, 1) : 0
    const turn = ZONES[ball.zone][0] * hint
    const lean = turn * 0.2
    const scale = 1 + (1 - run) * 0.2
    const size = h * scale
    const x = plantX - (1 - run) * h * (0.4 + turn * 0.5)
    const y = plantY + (1 - run) * h * 0.22
    const step = now / 85
    const bob = moving ? Math.abs(Math.sin(step)) * size * 0.03 : 0

    // Legs: the left one runs, then plants; the right one runs, swings back, then kicks
    const [left, right] = this.legs
    standLeg(left, -1)
    standLeg(right, 1)
    if (moving) {
      runLeg(left, -1, Math.sin(step))
      runLeg(right, 1, -Math.sin(step))
    } else if (back > 0 && kick === 0) {
      // The heel comes up behind, toward us: we see the sole
      right.kneeY = -0.22
      right.footY = -0.06 - back * 0.22
      right.footX = 0.11
      right.footSize = 1 + back * 0.3
    } else if (kick > 0) {
      // Through the ball and up: the foot goes away from us, smaller
      right.kneeX = 0.1 - kick * 0.02
      right.kneeY = -0.26 - kick * 0.1
      right.footX = 0.13 - kick * 0.05
      right.footY = -0.28 * (1 - kick) - kick * 0.42
      right.footSize = 1.3 - kick * 0.55
    }

    ctx.save()
    ctx.translate(x, y - bob)
    ctx.scale(size, size)
    ctx.rotate(lean)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    // Shadow on the grass
    ctx.fillStyle = 'rgba(43, 45, 91, 0.22)'
    ctx.beginPath()
    ctx.ellipse(0, 0, 0.2, 0.035, 0, 0, Math.PI * 2)
    ctx.fill()
    // Legs, then the shorts over the tops: a foot kicked forward and up goes behind the body
    drawLeg(ctx, left, -1)
    drawLeg(ctx, right, 1)
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.roundRect(-0.15, -0.56, 0.3, 0.17, 0.04)
    ctx.fill()
    // Arms: swing while running, out to the sides for balance at the kick
    const swing = moving ? Math.sin(step) * 0.12 : 0
    const out = kick > 0 || back > 0 ? 0.12 : 0
    ctx.strokeStyle = SKIN
    ctx.lineWidth = 0.075
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(side * 0.15, -0.84)
      ctx.lineTo(side * (0.24 + out), -0.63 - out * (side < 0 ? 1.4 : 0.4) + side * swing)
      ctx.stroke()
    }
    // Shirt, with sleeves and a big number on the back
    ctx.fillStyle = SHIRT
    ctx.beginPath()
    ctx.roundRect(-0.17, -0.9, 0.34, 0.37, 0.07)
    ctx.fill()
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(side * 0.17, -0.85, 0.06, 0.05, side * 0.6, 0, Math.PI * 2)
      ctx.fill()
    }
    // Fonts this small are not drawn well, so the number is drawn at 100 times the size, scaled down
    ctx.save()
    ctx.scale(0.01, 0.01)
    ctx.fillStyle = 'white'
    ctx.font = `900 20px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // Turned toward the side: the number moves that way on the back
    ctx.fillText('7', turn * 5, -72)
    ctx.restore()
    // Neck, ears and the back of the head: all hair, no face
    ctx.fillStyle = SKIN
    ctx.fillRect(-0.04, -0.95, 0.08, 0.06)
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(side * 0.105, -1.02, 0.03, 0.04, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = HAIR
    ctx.beginPath()
    ctx.arc(0, -1.04, 0.11, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
    ctx.beginPath()
    ctx.ellipse(-0.035, -1.09, 0.04, 0.025, -0.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  /** The ball, with a soft shadow on the grass under it while it flies. */
  private drawBall(state: GoalieState, ball: Ball): void {
    if (ball.phase === 'idle') return
    const ctx = this.ctx
    let alpha = 1
    if (ball.phase === 'goal' || ball.phase === 'saved') alpha = Math.max(0, 1 - (state.clock - ball.at) / AFTER_MS)
    ctx.globalAlpha = alpha
    if (ball.phase === 'fly' || ball.phase === 'aim') {
      // The higher the ball, the lighter the shadow, so kids can see how high it flies
      const air = clamp(1 - (ball.ground - ball.y - ball.r) / (this.height * 0.5), 0.35, 1)
      ctx.fillStyle = `rgba(43, 45, 91, ${0.3 * air})`
      ctx.beginPath()
      ctx.ellipse(ball.x, ball.ground, ball.r * 0.95, ball.r * 0.3, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    const r = ball.r
    ctx.save()
    ctx.translate(ball.x, ball.y)
    ctx.rotate(ball.spin)
    if (artReady(this.ballArt)) ctx.drawImage(this.ballArt, -r * 1.08, -r * 1.08, r * 2.16, r * 2.16)
    else ctx.drawImage(this.ballSprite, -r, -r, r * 2, r * 2)
    ctx.restore()
    ctx.globalAlpha = 1
  }

  /** Where the ball will arrive: a ring with a shrinking timer circle, in the color of the kid it is for. */
  private drawRing(state: GoalieState, now: number): void {
    const ball = state.ball
    if (ball.phase !== 'aim' && ball.phase !== 'fly') return
    const ctx = this.ctx
    const color = this.colorOf(state, ball.target)
    const age = state.clock - ball.at
    // 0 when the ring shows, 1 when the ball arrives
    const left = ball.phase === 'aim' ? 1 - (age / state.tuning.aimMs) * 0.25 : 0.75 * (1 - age / ball.flight)
    const grow = ball.phase === 'aim' ? Math.min(1, age / 200) : 1
    const r = ball.radius * grow
    const pulse = 1 + Math.sin(now / 120) * 0.06
    ctx.save()
    ctx.translate(ball.tx, ball.ty)
    // Soft fill so the spot reads over the camera image
    ctx.fillStyle = hexAlpha(color, 0.25)
    ctx.beginPath()
    ctx.arc(0, 0, r * pulse, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = 5
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.lineWidth = 3
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.arc(0, 0, Math.max(1, r * pulse - 4), 0, Math.PI * 2)
    ctx.stroke()
    // Four ticks around, like a target
    ctx.lineCap = 'round'
    ctx.lineWidth = 5
    ctx.strokeStyle = color
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + now / 900
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15)
      ctx.lineTo(Math.cos(a) * r * 1.45, Math.sin(a) * r * 1.45)
      ctx.stroke()
    }
    // The timer: a circle that closes in on the ring as the ball comes
    ctx.globalAlpha = 0.85
    ctx.lineWidth = 3
    ctx.strokeStyle = 'white'
    ctx.setLineDash([8, 6])
    ctx.beginPath()
    ctx.arc(0, 0, r * (1 + Math.max(0, left) * 1.6), 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    // Two kids: the shape of the kid the ball is for, in the middle of the ring
    if ((state.joined & 3) === 3) drawPlayerMark(ctx, ball.target, 0, 0, Math.max(8, r * 0.3), color)
    ctx.restore()
  }

  private drawEffects(f: number): void {
    const ctx = this.ctx
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += 0.2 * f
      p.life -= 0.022 * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 1.5)
      ctx.fillStyle = p.color
      drawStar(ctx, p.x, p.y, p.size * (0.6 + p.life * 0.5))
    }
    ctx.font = font(40)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of this.popups) {
      if (!p.active) continue
      p.life -= 0.02 * f
      p.y -= 1.1 * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 2)
      drawOutlinedText(ctx, p.text, p.x, p.y, p.color, 8)
    }
    ctx.globalAlpha = 1
  }

  private drawHud(state: GoalieState): void {
    const ctx = this.ctx
    const narrow = this.width < 600
    const left = 32
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    ctx.font = font(56)
    drawOutlinedText(ctx, String(state.score), left, this.hudTop, 'white', 8)
    ctx.font = font(22)
    const scale = textScale()
    let y = this.hudTop + 62 * scale
    if (state.combo >= 2) {
      const bonus = state.combo >= COMBO_BONUS_FROM ? ' · 2x' : ''
      drawOutlinedText(ctx, t('hud.combo', { n: state.combo, bonus }), left, y, '#FFD23F', 5)
      y += 28 * scale
    }
    // Two kids: the saves of each in their color
    if ((state.joined & 3) === 3) {
      let x = left
      const mark = 11 * scale
      for (let i = 0; i < MAX_PLAYERS; i++) {
        const text = `${playerName(i)} ${state.keepers[i].saves}`
        drawPlayerMark(ctx, i, x + mark, y + mark, mark)
        x += mark * 2 + 6
        drawOutlinedText(ctx, text, x, y, PLAYER_COLORS[i], 5)
        x += ctx.measureText(text).width + 18
      }
    }
    // Time left, top right
    const seconds = Math.ceil(state.remaining / 1000)
    const barW = narrow ? 70 : 120
    const right = this.width - 32
    ctx.textAlign = 'right'
    drawOutlinedText(ctx, `${seconds}s`, right, 22 * scale, seconds <= 5 ? '#FF7A59' : 'white', 5)
    ctx.fillStyle = 'rgba(43, 45, 91, 0.45)'
    ctx.beginPath()
    const barY = 22 * scale + 32 * scale
    ctx.roundRect(right - barW, barY, barW, 14, 7)
    ctx.fill()
    ctx.fillStyle = seconds <= 5 ? '#FF7A59' : '#3DDC97'
    ctx.beginPath()
    ctx.roundRect(right - barW, barY, Math.max(14, barW * (state.remaining / ROUND_MS)), 14, 7)
    ctx.fill()
  }

  private drawPoints(state: GoalieState): void {
    const ctx = this.ctx
    ctx.lineWidth = 2
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const k = state.keepers[i]
      ctx.strokeStyle = PLAYER_COLORS[i]
      for (const pt of k.points) {
        if (!pt.visible) continue
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2)
        ctx.stroke()
      }
      const a = k.anchors
      if (a.torso === 0) continue
      ctx.beginPath()
      ctx.arc((a.shoulderX + a.hipX) / 2, (a.shoulderY + a.hipY) / 2, a.torso * 0.45, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
}

/** A leg standing on the grass; `side` -1 is the kicker's left (on our left, seen from behind). */
function standLeg(leg: Leg, side: number): void {
  leg.kneeX = side * 0.085
  leg.kneeY = -0.23
  leg.footX = side * 0.09
  leg.footY = 0
  leg.footSize = 1
}

/** A running leg: `phase` 1 lifts the heel behind (toward us), -1 has the foot down. */
function runLeg(leg: Leg, side: number, phase: number): void {
  const lift = Math.max(0, phase)
  leg.kneeY = -0.23 - lift * 0.05
  leg.footY = -lift * 0.17
  leg.footX = side * (0.09 - lift * 0.02)
  leg.footSize = 1 + lift * 0.2
}

/** One leg from the hip: thigh, shin with a striped sock, and the boot. */
function drawLeg(ctx: CanvasRenderingContext2D, leg: Leg, side: number): void {
  const hipX = side * 0.08
  const hipY = -0.44
  ctx.strokeStyle = SKIN
  ctx.lineWidth = 0.085
  ctx.beginPath()
  ctx.moveTo(hipX, hipY)
  ctx.lineTo(leg.kneeX, leg.kneeY)
  ctx.stroke()
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 0.08
  ctx.beginPath()
  ctx.moveTo(leg.kneeX, leg.kneeY + 0.03)
  ctx.lineTo(leg.footX, leg.footY - 0.02)
  ctx.stroke()
  ctx.strokeStyle = SHIRT
  ctx.lineWidth = 0.082
  ctx.beginPath()
  const sx = leg.kneeX + (leg.footX - leg.kneeX) * 0.25
  const sy = leg.kneeY + (leg.footY - leg.kneeY) * 0.25
  ctx.moveTo(sx, sy)
  ctx.lineTo(sx + (leg.footX - leg.kneeX) * 0.1, sy + (leg.footY - leg.kneeY) * 0.1)
  ctx.stroke()
  // The boot from behind: the heel, a dark round shape
  ctx.fillStyle = '#2E2F45'
  ctx.beginPath()
  ctx.ellipse(leg.footX, leg.footY - 0.01, 0.055 * leg.footSize, 0.035 * leg.footSize, 0, 0, Math.PI * 2)
  ctx.fill()
}

/** "#RRGGBB" with an alpha. */
function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2
    const d = i % 2 === 0 ? r : r * 0.45
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  ctx.closePath()
  ctx.fill()
}

/**
 * A sunny stadium seen from behind the kicker: sky, a crowd band at the horizon, and grass
 * mown in bands that get thinner toward the goal, with the goal line, the boxes and the
 * penalty spot where the ball lies.
 */
function paintField(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  // createLayer stretches the paint over the margin; undo that, so the spot lies under the ball
  const m = MARGIN
  ctx.scale(width / (width + m * 2), height / (height + m * 2))
  ctx.translate(m, m)
  const pitch = pitchLayout(width, height)
  const horizon = pitch.horizon
  const sky = ctx.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#7FD3FF')
  sky.addColorStop(1, '#CDEFFF')
  ctx.fillStyle = sky
  ctx.fillRect(-m, -m, width + m * 2, horizon + m)
  // Soft clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
  for (const [x, y, r] of [[0.12, 0.07, 0.04], [0.17, 0.09, 0.03], [0.82, 0.05, 0.04], [0.88, 0.07, 0.03]]) {
    ctx.beginPath()
    ctx.arc(x * width, y * height, r * Math.max(width, height) * 0.6, 0, Math.PI * 2)
    ctx.fill()
  }
  // The crowd: a band of colored dots in front of a lavender stand
  const standTop = horizon - height * 0.09
  ctx.fillStyle = '#B57BFF'
  ctx.fillRect(-m, standTop, width + m * 2, horizon - standTop)
  const colors = ['#FFC93C', '#FF7A59', '#FF5D8F', '#3DDC97', '#5EC8F2', '#FFFFFF']
  const dot = Math.max(3, height * 0.01)
  let n = 0
  for (let y = standTop + dot * 1.4; y < horizon - dot; y += dot * 2.2) {
    for (let x = (n % 2) * dot * 1.2 - m; x < width + m; x += dot * 2.4) {
      ctx.fillStyle = colors[(n * 7 + Math.floor(x / dot)) % colors.length]
      ctx.beginPath()
      ctx.arc(x, y, dot, 0, Math.PI * 2)
      ctx.fill()
      n++
    }
  }
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(-m, horizon - height * 0.01, width + m * 2, height * 0.01)
  // Grass, mown in bands across the field: thin far away, wide near us
  ctx.fillStyle = '#5BCB72'
  ctx.fillRect(-m, horizon, width + m * 2, height - horizon + m)
  ctx.fillStyle = '#6ED884'
  for (let s = 0.4; screenY(pitch, 0, s) < height + m; s *= 1.5) {
    const y0 = screenY(pitch, 0, s)
    ctx.fillRect(-m, y0, width + m * 2, screenY(pitch, 0, s * 1.22) - y0)
  }
  // Field lines: the goal line, the small box, the penalty box and the spot under the ball
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.lineWidth = Math.max(2, pitch.goalHeight * 0.012)
  const box = (half: number, depth: number) => {
    ctx.moveTo(screenX(pitch, -half, 1), pitch.line)
    ctx.lineTo(screenX(pitch, -half, depth), screenY(pitch, 0, depth))
    ctx.lineTo(screenX(pitch, half, depth), screenY(pitch, 0, depth))
    ctx.lineTo(screenX(pitch, half, 1), pitch.line)
  }
  ctx.beginPath()
  ctx.moveTo(-m, pitch.line)
  ctx.lineTo(width + m, pitch.line)
  box(pitch.goalWidth / 2 + pitch.goalHeight * 0.9, 1.35)
  box(pitch.goalWidth / 2 + pitch.goalHeight * 2.6, 3.4)
  ctx.stroke()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.beginPath()
  ctx.ellipse(pitch.cx, screenY(pitch, 0, pitch.near), pitch.goalHeight * 0.03 * pitch.near, pitch.goalHeight * 0.01 * pitch.near, 0, 0, Math.PI * 2)
  ctx.fill()
}

/** A shiny white ball with navy patches, drawn once. */
function makeBall(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = BALL_SPRITE
  const ctx = canvas.getContext('2d')!
  const c = BALL_SPRITE / 2
  const r = c - 6
  ctx.save()
  ctx.beginPath()
  ctx.arc(c, c, r, 0, Math.PI * 2)
  ctx.clip()
  const shade = ctx.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r)
  shade.addColorStop(0, '#FFFFFF')
  shade.addColorStop(0.7, '#EEF1F7')
  shade.addColorStop(1, '#BFC6DA')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, BALL_SPRITE, BALL_SPRITE)
  // One patch in the middle and five around it, cut by the edge
  ctx.fillStyle = INK
  pentagon(ctx, c, c, r * 0.3, -Math.PI / 2)
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5
    pentagon(ctx, c + Math.cos(a) * r * 0.82, c + Math.sin(a) * r * 0.82, r * 0.26, a + Math.PI / 2)
  }
  ctx.strokeStyle = 'rgba(43, 45, 91, 0.5)'
  ctx.lineWidth = 3
  ctx.beginPath()
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5
    ctx.moveTo(c + Math.cos(a) * r * 0.3, c + Math.sin(a) * r * 0.3)
    ctx.lineTo(c + Math.cos(a) * r * 0.6, c + Math.sin(a) * r * 0.6)
  }
  ctx.stroke()
  ctx.restore()
  // Shine and outline
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  ctx.beginPath()
  ctx.ellipse(c - r * 0.42, c - r * 0.5, r * 0.2, r * 0.1, -0.7, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = INK
  ctx.beginPath()
  ctx.arc(c, c, r, 0, Math.PI * 2)
  ctx.stroke()
  return canvas
}

function pentagon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rotation: number): void {
  ctx.beginPath()
  for (let i = 0; i < 5; i++) {
    const a = rotation + (i * Math.PI * 2) / 5
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
}
