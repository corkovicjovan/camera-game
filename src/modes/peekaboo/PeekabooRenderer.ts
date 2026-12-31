import { flashAlpha, particles } from '../../game/access'
import { playerName } from '../../i18n'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { beginHud, createLayer, drawLayer, drawOutlinedText, FrameClock, INK, type Viewport } from '../../renderer/canvas'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { drawPlayerMark, PLAYER_COLORS } from '../../renderer/playerMarks'
import { drawSprite } from '../../renderer/sprites'
import { FOUND_MS, SEATS, type PeekabooState } from './PeekabooState'
import { t } from './text'

const CONFETTI = ['#FF5D8F', '#FFC93C', '#3DDC97', '#5EC8F2', '#B57BFF', '#FF7A59']
const MAX_PARTICLES = 160
/** The chick is this part of the screen height tall. */
const CHICK_HEIGHT = 0.34
/** The surprises after each peekaboo, in turn. */
const SURPRISES = ['pup', 'balloons', 'cats', 'hearts'] as const
type Surprise = typeof SURPRISES[number]

interface Particle {
  active: boolean
  sprite: 'star' | 'heart' | null
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  spin: number
  color: string
  life: number
}

/** A point on the screen. */
interface Point {
  x: number
  y: number
}

/**
 * Draws Peekaboo: a sunny field, the kids, the chick that plays with them, and the surprise
 * after each peekaboo. The chick is drawn in code, so it can look around, laugh and bounce.
 */
export class PeekabooRenderer {
  private width = 0
  private height = 0
  private view: Viewport | null = null
  private background: HTMLCanvasElement | null = null
  private readonly particles: Particle[] = []
  private readonly clock = new FrameClock()
  /** The head of each kid on the screen, or null while out of view. */
  private readonly heads: (Point | null)[] = Array(SEATS).fill(null)
  /** The chick walks to the side away from a kid who plays alone, so it does not cover them. */
  private chickX = 0.5
  private surprise: Surprise = SURPRISES[0]
  private surprises = 0

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, sprite: null, x: 0, y: 0, vx: 0, vy: 0, size: 0, rot: 0, spin: 0, color: '', life: 0 })
    }
  }

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.background = createLayer(view, paintField, { opaque: true })
  }

  clear(): void {
    for (const p of this.particles) p.active = false
    this.surprises = 0
  }

  /** The heads of the kids, by seat, in mirrored 0-1 view coordinates (null: out of view). */
  setHeads(heads: readonly (Point | null)[]): void {
    const rect = coverRect(this.width, this.height, this.cameraAspect())
    heads.forEach((head, seat) => {
      this.heads[seat] = head && { x: rect.x + head.x * rect.width, y: rect.y + head.y * rect.height }
    })
  }

  /** Peekaboo for kid `seat`: stars fly out of the face, and the next surprise pops up. */
  celebrate(seat: number): void {
    this.surprise = SURPRISES[this.surprises++ % SURPRISES.length]
    const head = this.heads[seat] ?? { x: this.width / 2, y: this.height * 0.35 }
    const unit = Math.min(this.width, this.height)
    for (let i = 0, n = particles(18); i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const speed = unit * (0.008 + Math.random() * 0.006)
      this.spawn('star', head.x, head.y, Math.cos(a) * speed, Math.sin(a) * speed - unit * 0.004, unit * (0.04 + Math.random() * 0.03), '')
    }
    for (let i = 0, n = particles(40); i < n; i++) {
      this.spawn(null, head.x, head.y, (Math.random() - 0.5) * unit * 0.02, -Math.random() * unit * 0.018,
        unit * (0.01 + Math.random() * 0.012), CONFETTI[i % CONFETTI.length])
    }
    if (this.surprise === 'hearts') {
      for (let i = 0, n = particles(16); i < n; i++) {
        this.spawn('heart', Math.random() * this.width, -unit * 0.05 - Math.random() * this.height * 0.4,
          (Math.random() - 0.5) * 1.5, unit * 0.002, unit * (0.05 + Math.random() * 0.04), '')
      }
    }
  }

  render(state: PeekabooState, now: number): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    if (this.background) drawLayer(ctx, this.background, 0, 0)

    const rect = coverRect(this.width, this.height, this.cameraAspect())
    drawGroundedPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, 'rgba(255, 255, 255, 0.9)',
      { light: '#A7DDFF', floor: 'standing' })

    const two = this.heads.every((head) => head !== null)
    const kid = this.heads[state.turn]
    if (two && kid && state.phase !== 'done') this.drawTurnMark(state.turn, kid, now)

    // Alone: the chick stands on the side away from the kid. Two kids: between them
    const goal = two || !kid ? 0.5 : kid.x < this.width / 2 ? 0.74 : 0.26
    this.chickX += (goal - this.chickX) * Math.min(1, 0.04 * f)
    const size = this.height * CHICK_HEIGHT
    const x = this.width * this.chickX
    const ground = this.height * 0.97
    const found = state.phase === 'found' ? (now - state.phaseAt) / FOUND_MS : -1
    if (found >= 0) this.drawSurprise(x, ground, size, found)
    drawChick(ctx, x, ground, size, state.phase === 'found' ? 'laugh' : state.phase === 'lost' ? 'search' : 'watch', kid, now)
    if (found >= 0 && found < 0.15) {
      ctx.globalAlpha = flashAlpha(0.35 * (1 - found / 0.15))
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, this.width, this.height)
      ctx.globalAlpha = 1
    }

    this.drawParticles(f)
    this.drawHud(state, now, two)
  }

  /** A ring and the player shape over the head of the kid whose turn it is. */
  private drawTurnMark(seat: number, head: Point, now: number): void {
    const ctx = this.ctx
    const r = Math.min(this.width, this.height) * 0.03
    const y = head.y - r * 4.5 + Math.sin(now / 250) * r * 0.3
    ctx.fillStyle = PLAYER_COLORS[seat]
    ctx.beginPath()
    ctx.moveTo(head.x - r * 0.8, y + r * 1.2)
    ctx.lineTo(head.x + r * 0.8, y + r * 1.2)
    ctx.lineTo(head.x, y + r * 2.4)
    ctx.closePath()
    ctx.fill()
    drawPlayerMark(this.ctx, seat, head.x, y, r)
  }

  /** The surprise of this peekaboo; `k` 0-1 through the laugh. */
  private drawSurprise(x: number, ground: number, size: number, k: number): void {
    const ctx = this.ctx
    // Pops up fast with a little overshoot, then sinks back at the end
    const up = k < 0.2 ? easeOutBack(k / 0.2) : k > 0.85 ? 1 - (k - 0.85) / 0.15 : 1
    const side = x < this.width / 2 ? 1 : -1
    switch (this.surprise) {
      case 'pup':
      case 'cats': {
        const s = size * 0.85
        drawSprite(ctx, this.surprise === 'pup' ? 'rr-pup' : 'mirror-cats', x + side * size * 0.75, ground - s * 0.5 * up, s * Math.max(0.01, up))
        break
      }
      case 'balloons': {
        const names = ['balloon-blue', 'balloon-gold', 'balloon-pink'] as const
        names.forEach((name, i) => {
          const bx = x + (i - 1) * size * 0.45 + Math.sin(k * 9 + i) * size * 0.05
          const by = ground - size * 0.6 - k * this.height * 0.9 - i * size * 0.15
          drawSprite(ctx, name, bx, by, size * 0.55)
        })
        break
      }
      case 'hearts':
        // The hearts fall as particles (celebrate)
        break
    }
  }

  private drawHud(state: PeekabooState, now: number, two: boolean): void {
    const ctx = this.ctx
    if (!this.view) return
    const hud = beginHud(ctx, this.view)
    // One circle per peekaboo of the game; a star fills each one found
    const r = 20
    const gap = r * 2.6
    const left = hud.width / 2 - (gap * (state.goal - 1)) / 2
    const y = 22 + r
    for (let i = 0; i < state.goal; i++) {
      const cx = left + i * gap
      const next = i === state.count && state.phase !== 'done'
      ctx.fillStyle = 'rgba(43, 45, 91, 0.45)'
      ctx.strokeStyle = next ? 'white' : 'rgba(255, 255, 255, 0.5)'
      ctx.lineWidth = next ? 4 : 2
      ctx.beginPath()
      ctx.arc(cx, y, r * (next ? 1 + Math.sin(now / 200) * 0.08 : 1), 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      if (i < state.count) drawSprite(ctx, 'star', cx, y, r * 2.3)
    }
    const name = playerName(state.turn)
    const line = state.phase === 'found' ? t('peekaboo')
      : state.phase === 'lost' ? (two ? t('whereIs', { name }) : t('whereAreYou'))
        : state.phase === 'peek' ? (two ? t('hideNamed', { name }) : t('hide')) : ''
    if (line) {
      const big = state.phase === 'found'
      ctx.font = `800 ${big ? 54 : 34}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, line, hud.width / 2, y + r + (big ? 50 : 36), two && !big ? PLAYER_COLORS[state.turn] : 'white', big ? 9 : 7)
    }
    ctx.restore()
  }

  private spawn(sprite: Particle['sprite'], x: number, y: number, vx: number, vy: number, size: number, color: string): void {
    const p = this.particles.find((q) => !q.active)
    if (!p) return
    Object.assign(p, { active: true, sprite, x, y, vx, vy, size, color, rot: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.2, life: 1 })
  }

  private drawParticles(f: number): void {
    const ctx = this.ctx
    const gravity = this.height * 0.0004
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += (p.sprite === 'heart' ? 0 : gravity) * f
      p.rot += p.spin * f
      p.life -= (p.sprite === 'heart' ? 0.005 : 0.012) * f
      if (p.life <= 0 || p.y > this.height + p.size) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 2)
      if (p.sprite) {
        drawSprite(ctx, p.sprite, p.x, p.y, p.size, p.rot)
      } else {
        ctx.fillStyle = p.color
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        ctx.restore()
      }
    }
    ctx.globalAlpha = 1
  }
}

/** 0-1 to 0-1 with a little overshoot past 1 at the end: a pop. */
function easeOutBack(k: number): number {
  const c = 1.7
  return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2
}

/** A sunny sky over green hills. */
function paintField(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#8FD8FF')
  sky.addColorStop(0.7, '#DDF4FF')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)
  const unit = Math.min(width, height)
  ctx.fillStyle = '#FFE066'
  ctx.beginPath()
  ctx.arc(width * 0.88, height * 0.14, unit * 0.07, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  for (const [cx, cy, s] of [[0.15, 0.16, 1], [0.55, 0.1, 0.8], [0.35, 0.28, 0.6]] as const) {
    for (const [dx, dy, r] of [[-0.6, 0.1, 0.5], [0, 0, 0.7], [0.6, 0.1, 0.5]] as const) {
      ctx.beginPath()
      ctx.arc(width * cx + dx * unit * 0.08 * s, height * cy + dy * unit * 0.08 * s, r * unit * 0.08 * s, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.fillStyle = '#7ED957'
  ctx.beginPath()
  ctx.moveTo(0, height)
  ctx.lineTo(0, height * 0.82)
  ctx.quadraticCurveTo(width * 0.25, height * 0.7, width * 0.5, height * 0.8)
  ctx.quadraticCurveTo(width * 0.75, height * 0.9, width, height * 0.76)
  ctx.lineTo(width, height)
  ctx.closePath()
  ctx.fill()
}

type ChickMood = 'watch' | 'search' | 'laugh'

/**
 * The chick, standing on `ground`, `size` tall, centered on x. 'watch': it looks at the kid
 * (`target`). 'search': it turns its head and looks all around, with question marks. 'laugh':
 * it bounces with closed happy eyes, an open beak and flapping wings.
 */
function drawChick(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  size: number,
  mood: ChickMood,
  target: Point | null,
  now: number
): void {
  const s = size
  const bounce = mood === 'laugh' ? Math.abs(Math.sin(now / 130)) * s * 0.08 : Math.sin(now / 600) * s * 0.01
  const tilt = mood === 'search' ? Math.sin(now / 420) * 0.18 : 0
  const cy = ground - s * 0.44 - bounce
  ctx.save()
  ctx.lineJoin = 'round'

  // Feet
  ctx.fillStyle = '#FF9F1C'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(x + side * s * 0.12, ground - s * 0.03, s * 0.09, s * 0.04, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.translate(x, cy)
  ctx.rotate(tilt)

  // Wings: flap when it laughs
  const flap = mood === 'laugh' ? Math.sin(now / 90) * 0.5 : 0.1
  ctx.fillStyle = '#FFC93C'
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(side * s * 0.34, s * 0.06)
    ctx.rotate(side * (0.5 + flap))
    ctx.beginPath()
    ctx.ellipse(0, 0, s * 0.08, s * 0.16, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Body
  ctx.fillStyle = '#FFD84D'
  ctx.strokeStyle = '#E0A400'
  ctx.lineWidth = Math.max(2, s * 0.012)
  ctx.beginPath()
  ctx.ellipse(0, 0, s * 0.38, s * 0.4, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#FFEAA0'
  ctx.beginPath()
  ctx.ellipse(0, s * 0.16, s * 0.24, s * 0.2, 0, 0, Math.PI * 2)
  ctx.fill()

  // Tuft
  ctx.strokeStyle = '#E0A400'
  ctx.lineWidth = Math.max(2, s * 0.02)
  ctx.lineCap = 'round'
  for (const a of [-0.35, 0, 0.35]) {
    ctx.beginPath()
    ctx.moveTo(0, -s * 0.39)
    ctx.quadraticCurveTo(Math.sin(a) * s * 0.12, -s * 0.5, Math.sin(a) * s * 0.08, -s * 0.54)
    ctx.stroke()
  }

  // Eyes: where it looks
  let lx = 0
  let ly = 0
  if (mood === 'search') {
    lx = Math.sin(now / 300)
    ly = -0.3 + Math.cos(now / 470) * 0.3
  } else if (target) {
    const dx = target.x - x
    const dy = target.y - cy
    const d = Math.hypot(dx, dy) || 1
    lx = dx / d
    ly = dy / d
  }
  const eyeY = -s * 0.12
  for (const side of [-1, 1]) {
    const ex = side * s * 0.14
    if (mood === 'laugh') {
      // Happy closed eyes: ^ ^
      ctx.strokeStyle = INK
      ctx.lineWidth = Math.max(2, s * 0.025)
      ctx.beginPath()
      ctx.moveTo(ex - s * 0.06, eyeY + s * 0.02)
      ctx.quadraticCurveTo(ex, eyeY - s * 0.06, ex + s * 0.06, eyeY + s * 0.02)
      ctx.stroke()
      continue
    }
    ctx.fillStyle = 'white'
    ctx.beginPath()
    ctx.arc(ex, eyeY, s * 0.09, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.arc(ex + lx * s * 0.035, eyeY + ly * s * 0.035, s * 0.05, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'white'
    ctx.beginPath()
    ctx.arc(ex + lx * s * 0.035 - s * 0.015, eyeY + ly * s * 0.035 - s * 0.018, s * 0.015, 0, Math.PI * 2)
    ctx.fill()
  }

  // Cheeks
  ctx.fillStyle = 'rgba(255, 125, 160, 0.55)'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(side * s * 0.25, s * 0.0, s * 0.055, s * 0.035, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // Beak: open when it laughs, a small "o" when it wonders
  ctx.fillStyle = '#FF9F1C'
  const by = -s * 0.02
  if (mood === 'laugh') {
    ctx.fillStyle = '#C0392B'
    ctx.beginPath()
    ctx.ellipse(0, by + s * 0.05, s * 0.07, s * 0.06, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FF9F1C'
    triangle(ctx, -s * 0.08, by, s * 0.08, by, 0, by + s * 0.04)
    triangle(ctx, -s * 0.06, by + s * 0.1, s * 0.06, by + s * 0.1, 0, by + s * 0.07)
  } else if (mood === 'search') {
    ctx.beginPath()
    ctx.ellipse(0, by + s * 0.03, s * 0.045, s * 0.05, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#B5651D'
    ctx.beginPath()
    ctx.ellipse(0, by + s * 0.03, s * 0.022, s * 0.028, 0, 0, Math.PI * 2)
    ctx.fill()
  } else {
    triangle(ctx, -s * 0.07, by, s * 0.07, by, 0, by + s * 0.08)
  }
  ctx.restore()

  // Question marks over the head while it looks for the kid
  if (mood === 'search') {
    ctx.save()
    ctx.font = `900 ${Math.round(s * 0.22)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const k = (now / 900) % 2
    const side = k < 1 ? -1 : 1
    const rise = (k % 1) * s * 0.1
    ctx.globalAlpha = 1 - (k % 1) * 0.6
    drawOutlinedText(ctx, '?', x + side * s * 0.38, ground - s * 1.02 - rise, '#FFFFFF', Math.max(4, s * 0.03))
    ctx.restore()
  }
}

function triangle(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): void {
  ctx.beginPath()
  ctx.moveTo(ax, ay)
  ctx.lineTo(bx, by)
  ctx.lineTo(cx, cy)
  ctx.closePath()
  ctx.fill()
}
