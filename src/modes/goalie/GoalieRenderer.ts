import { artReady, loadArt } from '../../game/art'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { BACK_BOTTOM, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, Shake, type Viewport } from '../../renderer/canvas'
import { drawPlayer } from '../../renderer/player'
import { drawPlayerMark, PLAYER_COLORS as MARK_COLORS } from '../../renderer/playerMarks'
import { flashAlpha, particles, textScale } from '../../game/access'
import { AFTER_MS, COMBO_BONUS_FROM, DEPTH, HORIZON, MAX_PLAYERS, ROUND_MS, type Ball, type GoalieState } from './GoalieState'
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

/** Draws the field, the kicker, the player, the aim ring, the ball, the goal frame and the HUD. */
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
  private netAt = -Infinity

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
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
    this.popup(ball.tx, ball.ty - ball.radius * 1.4, points > 1 ? t('savePoints', { n: points }) : t('save'), points > 1 ? '#FFD23F' : 'white')
    this.shake.trigger(points > 1 ? 6 : 4, 140)
  }

  /** The ball went past: the net shakes, a soft "Oops!". */
  goal(ball: Ball): void {
    this.netAt = performance.now()
    this.popup(ball.tx, ball.ty - ball.radius * 1.4, t('oops'), '#FF9F80')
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
    const ballBehind = ball.phase === 'aim' || ball.phase === 'saved' || (ball.phase === 'fly' && ball.depth > 0.25)
    this.drawKicker(state, now)
    if (ballBehind) this.drawBall(state, ball)

    this.drawPlayers(state, now)
    this.drawRing(state, now)
    if (!ballBehind) this.drawBall(state, ball)
    this.drawEffects(f)
    if (debug) this.drawPoints(state)
    this.drawGoalFrame(now)
    ctx.restore()

    this.drawHud(state)
  }

  /**
   * The kids, each with a halo in the color of their ring. Two kids in view: the screen is cut
   * between them, and each half gets the halo of the kid on it.
   */
  private drawPlayers(state: GoalieState, now: number): void {
    const ctx = this.ctx
    const rect = coverRect(this.width, this.height, this.cameraAspect())
    const centerX = rect.x + rect.width / 2
    const present = state.presentMask(now)
    if (present !== 3) {
      drawPlayer(ctx, this.body, centerX, rect.y, rect.height, this.colorOf(state, present === 2 ? 1 : 0))
      this.drawMarks(state, present)
      return
    }
    const middle = state.keepers.map((k) => (k.anchors.shoulderX + k.anchors.hipX) / 2)
    const left = middle[0] <= middle[1] ? 0 : 1
    const split = (middle[0] + middle[1]) / 2
    for (const player of [0, 1]) {
      ctx.save()
      ctx.beginPath()
      if (player === left) ctx.rect(-40, -40, split + 40, this.height + 80)
      else ctx.rect(split, -40, this.width - split + 40, this.height + 80)
      ctx.clip()
      drawPlayer(ctx, this.body, centerX, rect.y, rect.height, this.colorOf(state, player))
      ctx.restore()
    }
    this.drawMarks(state, present)
  }

  /** Two kids: the shape of each over the head, so the halo color is not the only clue. */
  private drawMarks(state: GoalieState, present: number): void {
    if ((state.joined & 3) !== 3) return
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const a = state.keepers[i].anchors
      if (!(present & (1 << i)) || a.torso === 0) continue
      const r = Math.max(12, a.torso * 0.12)
      drawPlayerMark(this.ctx, i, a.noseX, Math.max(r + 4, a.noseY - a.torso * 0.6), r)
    }
  }

  /** The color of the ring and of the saves of one kid. */
  colorOf(state: GoalieState, player: number): string {
    return (state.joined & 3) === 3 ? PLAYER_COLORS[player] : SOLO_COLOR
  }

  /** A small kid in a coral shirt at the kick spot: runs up during the aim, kicks, then waits. */
  private drawKicker(state: GoalieState, now: number): void {
    const ctx = this.ctx
    const ball = state.ball
    const x = ball.phase === 'idle' ? this.width / 2 : ball.kickX
    const ground = ball.phase === 'idle' ? this.height * (HORIZON + 0.08) : ball.kickY
    const h = Math.min(this.height * 0.14, this.width * 0.16)
    const age = state.clock - ball.at
    // Run-up: a bob and a step toward the ball; kick: the leg swings forward
    const running = ball.phase === 'aim'
    const kick = ball.phase === 'fly' ? Math.max(0, 1 - age / 300) : 0
    const bob = running ? Math.abs(Math.sin(now / 90)) * h * 0.05 : 0
    const offset = running ? -h * 0.5 * (1 - age / state.tuning.aimMs) : 0
    ctx.save()
    ctx.translate(x - h * 0.22 + offset, ground - bob)
    ctx.lineCap = 'round'
    const leg = h * 0.12
    // Legs
    ctx.strokeStyle = INK
    ctx.lineWidth = leg
    const swing = running ? Math.sin(now / 90) * 0.5 : kick * 1.1
    for (const [hipX, angle] of [[-h * 0.06, -swing], [h * 0.06, swing]] as const) {
      ctx.beginPath()
      ctx.moveTo(hipX, -h * 0.42)
      ctx.lineTo(hipX + Math.sin(angle) * h * 0.38, -h * 0.42 + Math.cos(angle) * h * 0.38)
      ctx.stroke()
    }
    // Shirt
    ctx.fillStyle = '#FF7A59'
    ctx.beginPath()
    ctx.roundRect(-h * 0.17, -h * 0.82, h * 0.34, h * 0.44, h * 0.1)
    ctx.fill()
    // Arms
    ctx.strokeStyle = '#F7C9A3'
    ctx.lineWidth = leg * 0.8
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(side * h * 0.15, -h * 0.74)
      ctx.lineTo(side * h * 0.3, -h * 0.5 + (running ? side * Math.sin(now / 90) * h * 0.08 : 0))
      ctx.stroke()
    }
    // Head and hair
    ctx.fillStyle = '#F7C9A3'
    ctx.beginPath()
    ctx.arc(0, -h * 0.93, h * 0.13, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#7A4B2A'
    ctx.beginPath()
    ctx.arc(0, -h * 0.96, h * 0.13, Math.PI * 1.05, Math.PI * 1.95)
    ctx.fill()
    ctx.restore()
  }

  /** The ball, with a soft shadow on the grass while it flies. */
  private drawBall(state: GoalieState, ball: Ball): void {
    if (ball.phase === 'idle') return
    const ctx = this.ctx
    let alpha = 1
    if (ball.phase === 'goal' || ball.phase === 'saved') alpha = Math.max(0, 1 - (state.clock - ball.at) / AFTER_MS)
    ctx.globalAlpha = alpha
    if (ball.phase === 'fly' || ball.phase === 'aim') {
      // The grass is at the bottom of the screen near the player
      const s = 1 / (1 + ball.depth * DEPTH)
      const groundY = state.vanishY + (this.height * 0.98 - state.vanishY) * s
      ctx.fillStyle = 'rgba(43, 45, 91, 0.22)'
      ctx.beginPath()
      ctx.ellipse(ball.x, Math.max(groundY, ball.y + ball.r), ball.r * 0.9, ball.r * 0.28, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    const r = ball.phase === 'aim' ? ball.radius / 6 : ball.r
    const x = ball.phase === 'aim' ? ball.kickX + this.height * 0.02 : ball.x
    const y = ball.phase === 'aim' ? ball.kickY - r : ball.y
    ctx.save()
    ctx.translate(x, y)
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
    ctx.lineWidth = 6
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.lineWidth = 4
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.arc(0, 0, Math.max(1, r * pulse - 5), 0, Math.PI * 2)
    ctx.stroke()
    // Four ticks around, like a target
    ctx.lineCap = 'round'
    ctx.lineWidth = 6
    ctx.strokeStyle = color
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + now / 900
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15)
      ctx.lineTo(Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4)
      ctx.stroke()
    }
    // The timer: a circle that closes in on the ring as the ball comes
    ctx.globalAlpha = 0.85
    ctx.lineWidth = 4
    ctx.strokeStyle = 'white'
    ctx.setLineDash([10, 8])
    ctx.beginPath()
    ctx.arc(0, 0, r * (1 + Math.max(0, left) * 1.6), 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    // Two kids: the shape of the kid the ball is for, in the middle of the ring
    if ((state.joined & 3) === 3) drawPlayerMark(ctx, ball.target, 0, 0, Math.max(10, r * 0.3), color)
    ctx.restore()
  }

  /** White posts at the sides and a crossbar at the top: the player stands in the goal. */
  private drawGoalFrame(now: number): void {
    const ctx = this.ctx
    const w = this.width
    const h = this.height
    const post = Math.max(12, Math.min(w, h) * 0.03)
    // The net shakes after a goal
    const net = (now - this.netAt) / NET_MS
    if (net >= 0 && net < 1) {
      const wave = Math.sin(net * Math.PI * 5) * (1 - net) * 8
      ctx.globalAlpha = flashAlpha((1 - net) * 0.6)
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 2
      const step = Math.max(28, Math.min(w, h) * 0.06)
      ctx.beginPath()
      for (let x = -step; x < w + step; x += step) {
        ctx.moveTo(x + wave, 0)
        ctx.lineTo(x - wave + h * 0.25, h)
      }
      for (let x = -h * 0.25; x < w + step; x += step) {
        ctx.moveTo(x - wave + h * 0.25, 0)
        ctx.lineTo(x + wave, h)
      }
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    ctx.fillStyle = 'rgba(43, 45, 91, 0.25)'
    ctx.fillRect(post, post, w - post * 2, post * 0.5)
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, post, h)
    ctx.fillRect(w - post, 0, post, h)
    ctx.fillRect(0, 0, w, post)
    ctx.strokeStyle = 'rgba(43, 45, 91, 0.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(post, post)
    ctx.lineTo(post, h)
    ctx.moveTo(w - post, post)
    ctx.lineTo(w - post, h)
    ctx.moveTo(post, post)
    ctx.lineTo(w - post, post)
    ctx.stroke()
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
 * A sunny stadium seen from the goal: sky, a crowd band, and striped grass whose lines run to
 * the middle of the horizon. Calm in the lower middle, where the player stands.
 */
function paintField(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const horizon = height * HORIZON
  const sky = ctx.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#7FD3FF')
  sky.addColorStop(1, '#CDEFFF')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, horizon)
  // Soft clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
  for (const [x, y, r] of [[0.15, 0.1, 0.05], [0.2, 0.12, 0.035], [0.78, 0.07, 0.045], [0.84, 0.09, 0.03]]) {
    ctx.beginPath()
    ctx.arc(x * width, y * height, r * Math.max(width, height) * 0.6, 0, Math.PI * 2)
    ctx.fill()
  }
  // The crowd: a band of colored dots in front of a lavender stand
  const standTop = horizon - height * 0.1
  ctx.fillStyle = '#B57BFF'
  ctx.fillRect(0, standTop, width, horizon - standTop)
  const colors = ['#FFC93C', '#FF7A59', '#FF5D8F', '#3DDC97', '#5EC8F2', '#FFFFFF']
  const dot = Math.max(4, height * 0.012)
  let n = 0
  for (let y = standTop + dot * 1.4; y < horizon - dot; y += dot * 2.2) {
    for (let x = (n % 2) * dot * 1.2; x < width; x += dot * 2.4) {
      ctx.fillStyle = colors[(n * 7 + Math.floor(x / dot)) % colors.length]
      ctx.beginPath()
      ctx.arc(x, y, dot, 0, Math.PI * 2)
      ctx.fill()
      n++
    }
  }
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, horizon - height * 0.012, width, height * 0.012)
  // Grass in stripes that run to the middle of the horizon
  ctx.fillStyle = '#5BCB72'
  ctx.fillRect(0, horizon, width, height - horizon)
  const vx = width / 2
  const stripes = 14
  const spread = Math.max(width, height) * 3
  ctx.fillStyle = '#6ED884'
  for (let i = 0; i < stripes; i += 2) {
    const a = -spread / 2 + (i / stripes) * spread
    const b = -spread / 2 + ((i + 1) / stripes) * spread
    ctx.beginPath()
    ctx.moveTo(vx, horizon)
    ctx.lineTo(vx + a, height * 3)
    ctx.lineTo(vx + b, height * 3)
    ctx.closePath()
    ctx.fill()
  }
  // The penalty box lines and the penalty spot
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
  ctx.lineWidth = Math.max(3, height * 0.006)
  const boxY = horizon + (height - horizon) * 0.22
  const boxHalf = width * 0.36
  ctx.beginPath()
  ctx.moveTo(vx - boxHalf, boxY)
  ctx.lineTo(vx + boxHalf, boxY)
  ctx.moveTo(vx - boxHalf, boxY)
  ctx.lineTo(vx - boxHalf * 2.2, height)
  ctx.moveTo(vx + boxHalf, boxY)
  ctx.lineTo(vx + boxHalf * 2.2, height)
  ctx.stroke()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.beginPath()
  ctx.ellipse(vx, horizon + height * 0.08, width * 0.012, height * 0.006, 0, 0, Math.PI * 2)
  ctx.fill()
  // Light at the bottom, so the player stands out
  const floor = ctx.createLinearGradient(0, horizon, 0, height)
  floor.addColorStop(0, 'rgba(255, 255, 255, 0)')
  floor.addColorStop(1, 'rgba(255, 255, 255, 0.25)')
  ctx.fillStyle = floor
  ctx.fillRect(0, horizon, width, height - horizon)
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
