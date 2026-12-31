import { particles } from '../../game/access'
import { Scene } from '../../game/art'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { beginHud, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, type Viewport } from '../../renderer/canvas'
import { drawPlayer } from '../../renderer/player'
import { PLAYER_COLORS } from '../../renderer/playerMarks'
import { drawSprite } from '../../renderer/sprites'
import { CALM_MS, SEATS, type FunnyState } from './FunnyState'
import type { MoveId } from './moves'
import { t } from './text'

const CONFETTI = ['#FF5D8F', '#FFC93C', '#3DDC97', '#5EC8F2', '#B57BFF', '#FF7A59']
const MAX_PARTICLES = 120
/** The ring around a kid's face, in screen heights. */
const RING = 0.075

interface Particle {
  active: boolean
  star: boolean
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

interface Point {
  x: number
  y: number
}

/**
 * Draws Funny Faces: a stage with curtains, the kids, a ring around each kid's face that
 * fills while the kid holds the face, and at the top the face to make, as a cartoon face drawn
 * in code.
 */
export class FunnyRenderer {
  private width = 0
  private height = 0
  private view: Viewport | null = null
  private readonly scene = new Scene('puppets-backdrop')
  private readonly particles: Particle[] = []
  private readonly clock = new FrameClock()
  /** The head of each kid on the screen, or null while out of view. */
  private readonly heads: (Point | null)[] = Array(SEATS).fill(null)

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, star: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, rot: 0, spin: 0, color: '', life: 0 })
    }
  }

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.scene.setLayer(view, (ctx, w, h) => {
      if (!this.scene.paint(ctx, 0, 0, w, h)) paintStage(ctx, w, h)
    }, { opaque: true })
  }

  clear(): void {
    for (const p of this.particles) p.active = false
  }

  /** The heads of the kids, by seat, in mirrored 0-1 view coordinates (null: out of view). */
  setHeads(heads: readonly (Point | null)[]): void {
    const rect = coverRect(this.width, this.height, this.cameraAspect())
    heads.forEach((head, seat) => {
      this.heads[seat] = head && { x: rect.x + head.x * rect.width, y: rect.y + head.y * rect.height }
    })
  }

  /** Kid `seat` made the face: stars and confetti fly out of the face. */
  celebrate(seat: number): void {
    const head = this.heads[seat] ?? { x: this.width / 2, y: this.height * 0.4 }
    const unit = Math.min(this.width, this.height)
    for (let i = 0, n = particles(14); i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const speed = unit * (0.008 + Math.random() * 0.006)
      this.spawn(true, head.x, head.y, Math.cos(a) * speed, Math.sin(a) * speed - unit * 0.004, unit * (0.04 + Math.random() * 0.03), '')
    }
    for (let i = 0, n = particles(30); i < n; i++) {
      this.spawn(false, head.x, head.y, (Math.random() - 0.5) * unit * 0.02, -Math.random() * unit * 0.018,
        unit * (0.01 + Math.random() * 0.012), CONFETTI[i % CONFETTI.length])
    }
  }

  render(state: FunnyState, now: number): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    const stage = this.scene.layer
    if (stage) drawLayer(ctx, stage, 0, 0)
    const rect = coverRect(this.width, this.height, this.cameraAspect())
    drawPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, 'rgba(255, 255, 255, 0.9)', { light: '#FFD9A8' })
    const two = this.heads.every((head) => head !== null)
    this.heads.forEach((head, seat) => {
      if (head && state.phase === 'ask') this.drawRing(head, state, seat, two, now)
    })
    this.drawParticles(f)
    this.drawHud(state, now)
  }

  /** The ring around a kid's face: it fills while the kid holds the face, and a star shows once made. */
  private drawRing(head: Point, state: FunnyState, seat: number, two: boolean, now: number): void {
    const ctx = this.ctx
    const r = this.height * RING
    const color = two ? PLAYER_COLORS[seat] : '#FFE066'
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(4, r * 0.14)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.beginPath()
    ctx.arc(head.x, head.y, r, 0, Math.PI * 2)
    ctx.stroke()
    // How close the face is to the face asked: a thin arc, then the hold fills the ring
    const toward = Math.max(0, Math.min(1, state.level[seat]))
    const fill = state.made[seat] ? 1 : Math.max(toward * 0.25, state.hold[seat])
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.arc(head.x, head.y, r, -Math.PI / 2, -Math.PI / 2 + fill * Math.PI * 2)
    ctx.stroke()
    ctx.restore()
    if (state.made[seat]) drawSprite(ctx, 'star', head.x, head.y - r * 1.5 + Math.sin(now / 180) * r * 0.08, r * 1.1)
  }

  private drawHud(state: FunnyState, now: number): void {
    const ctx = this.ctx
    if (!this.view) return
    const hud = beginHud(ctx, this.view)
    // One circle per face of the game: a star for a face a kid made, a dot for one that passed
    const r = 18
    const gap = r * 2.6
    const left = hud.width / 2 - (gap * (state.goal - 1)) / 2
    const y = 20 + r
    for (let i = 0; i < state.goal; i++) {
      const cx = left + i * gap
      const current = i === state.asked - 1 && state.phase === 'ask'
      ctx.fillStyle = 'rgba(43, 45, 91, 0.45)'
      ctx.strokeStyle = current ? 'white' : 'rgba(255, 255, 255, 0.5)'
      ctx.lineWidth = current ? 4 : 2
      ctx.beginPath()
      ctx.arc(cx, y, r * (current ? 1 + Math.sin(now / 200) * 0.08 : 1), 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      const done = state.results[i]
      if (done) drawSprite(ctx, 'star', cx, y, r * 2.3)
      else if (done === false) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
        ctx.beginPath()
        ctx.arc(cx, y, r * 0.3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    // The face to make, and its words
    const face: MoveId | 'calm' | 'happy' | null = state.phase === 'calm' ? 'calm'
      : state.phase === 'ask' ? state.move
        : state.phase === 'cheer' ? 'happy' : null
    if (face) {
      const size = Math.min(150, hud.height * 0.24)
      // Leave the middle clear when a solo kid is copying the example there.
      const heads = this.heads.filter(head => head !== null)
      const fx = heads.length === 1 && hud.width > 500
        ? hud.width * (heads[0].x < this.width * 0.6 ? 0.75 : 0.25) : hud.width / 2
      const fy = y + r + 18 + size / 2
      const pop = state.phase === 'ask' ? Math.min(1, (now - state.phaseAt) / 250) : 1
      drawToonFace(ctx, fx, fy, (size / 2) * (0.7 + 0.3 * pop), face, now)
      const text = state.phase === 'calm' ? t('calm')
        : state.phase === 'ask' ? t(state.move)
          : state.results[state.results.length - 1] ? t('great') : t('next')
      ctx.font = `800 36px ${FONT_FAMILY}`
      const room = 2 * Math.min(fx, hud.width - fx) - 16
      const label = ctx.measureText(text).width
      if (label > room) ctx.font = `800 ${Math.floor(36 * room / label)}px ${FONT_FAMILY}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, text, fx, fy + size / 2 + 30, 'white', 7)
      if (state.phase === 'calm') {
        // How long the calm face still lasts
        const k = Math.min(1, (now - state.phaseAt) / CALM_MS)
        const w = 160
        ctx.fillStyle = 'rgba(43, 45, 91, 0.45)'
        ctx.fillRect(fx - w / 2, fy + size / 2 + 56, w, 10)
        ctx.fillStyle = '#FFE066'
        ctx.fillRect(fx - w / 2, fy + size / 2 + 56, w * (Number.isNaN(k) ? 0 : k), 10)
      }
    }
    ctx.restore()
  }

  private spawn(star: boolean, x: number, y: number, vx: number, vy: number, size: number, color: string): void {
    const p = this.particles.find((q) => !q.active)
    if (!p) return
    Object.assign(p, { active: true, star, x, y, vx, vy, size, color, rot: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.2, life: 1 })
  }

  private drawParticles(f: number): void {
    const ctx = this.ctx
    const gravity = this.height * 0.0004
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += gravity * f
      p.rot += p.spin * f
      p.life -= 0.012 * f
      if (p.life <= 0 || p.y > this.height + p.size) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 2)
      if (p.star) {
        drawSprite(ctx, 'star', p.x, p.y, p.size, p.rot)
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

/** A small stage: a warm wall, red curtains at the sides and a wooden floor. */
function paintStage(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const wall = ctx.createLinearGradient(0, 0, 0, height)
  wall.addColorStop(0, '#FFD9A8')
  wall.addColorStop(1, '#FFB977')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#C8823F'
  ctx.fillRect(0, height * 0.86, width, height * 0.14)
  const curtain = width * 0.09
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : width - curtain
    ctx.fillStyle = '#D93A4A'
    ctx.fillRect(x0, 0, curtain, height)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)'
    for (let i = 1; i < 4; i++) ctx.fillRect(x0 + (curtain * i) / 4 - 2, 0, 4, height)
  }
  ctx.fillStyle = '#B02A3A'
  ctx.fillRect(0, 0, width, height * 0.05)
}

/**
 * A round cartoon face, `r` in radius, centered on x, y: 'calm', 'happy' (after a face), or
 * the face of a move, so a kid who cannot read sees what to do.
 */
function drawToonFace(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, face: MoveId | 'calm' | 'happy', now: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const line = Math.max(3, r * 0.07)
  const puff = face === 'puff'
  // Head, wider with puffed cheeks
  ctx.fillStyle = '#FFD84D'
  ctx.strokeStyle = '#E0A400'
  ctx.lineWidth = line
  ctx.beginPath()
  ctx.ellipse(0, 0, r * (puff ? 1.12 : 1), r, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  // Cheeks
  ctx.fillStyle = 'rgba(255, 125, 160, 0.55)'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(side * r * (puff ? 0.62 : 0.55), r * 0.25, r * (puff ? 0.28 : 0.16), r * (puff ? 0.22 : 0.1), 0, 0, Math.PI * 2)
    ctx.fill()
  }
  // Eyebrows: high for brows and surprise
  const high = face === 'brows' || face === 'surprise'
  ctx.strokeStyle = INK
  ctx.lineWidth = line
  for (const side of [-1, 1]) {
    const bx = side * r * 0.36
    const by = high ? -r * 0.68 + Math.sin(now / 160) * r * 0.03 : -r * 0.5
    ctx.beginPath()
    ctx.moveTo(bx - r * 0.16, by + (high ? r * 0.04 : 0))
    ctx.quadraticCurveTo(bx, by - r * 0.1, bx + r * 0.16, by + (high ? r * 0.04 : 0))
    ctx.stroke()
  }
  // Eyes: closed lines for eyes and happy, round for the others, big for a surprise
  for (const side of [-1, 1]) {
    const ex = side * r * 0.36
    const ey = -r * 0.22
    if (face === 'eyes' || face === 'happy' || face === 'smile') {
      ctx.beginPath()
      if (face === 'eyes') {
        ctx.moveTo(ex - r * 0.14, ey)
        ctx.quadraticCurveTo(ex, ey + r * 0.1, ex + r * 0.14, ey)
      } else {
        ctx.moveTo(ex - r * 0.13, ey + r * 0.04)
        ctx.quadraticCurveTo(ex, ey - r * 0.12, ex + r * 0.13, ey + r * 0.04)
      }
      ctx.stroke()
      continue
    }
    const big = high ? 1.25 : 1
    ctx.fillStyle = 'white'
    ctx.beginPath()
    ctx.arc(ex, ey, r * 0.15 * big, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.arc(ex, ey, r * 0.08 * big, 0, Math.PI * 2)
    ctx.fill()
  }
  // Mouth
  ctx.strokeStyle = INK
  ctx.fillStyle = '#C0392B'
  const my = r * 0.42
  switch (face) {
    case 'mouth':
    case 'surprise': {
      const open = face === 'mouth' ? 0.3 + Math.abs(Math.sin(now / 300)) * 0.05 : 0.24
      ctx.beginPath()
      ctx.ellipse(0, my, r * 0.22, r * open, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      break
    }
    case 'smile':
    case 'happy':
      ctx.beginPath()
      ctx.moveTo(-r * 0.42, my - r * 0.1)
      ctx.quadraticCurveTo(0, my + r * 0.5, r * 0.42, my - r * 0.1)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = 'white'
      ctx.fillRect(-r * 0.3, my - r * 0.08, r * 0.6, r * 0.1)
      break
    case 'puff':
      // Round lips that blow
      ctx.beginPath()
      ctx.arc(0, my, r * 0.1, 0, Math.PI * 2)
      ctx.stroke()
      break
    default:
      ctx.beginPath()
      ctx.moveTo(-r * 0.22, my)
      ctx.lineTo(r * 0.22, my)
      ctx.stroke()
  }
  ctx.restore()
}
