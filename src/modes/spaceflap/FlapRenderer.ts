import { particles, textScale } from '../../game/access'
import { artReady, loadArt } from '../../game/art'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { BACK_BOTTOM, createGlow, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, Shake, type Viewport } from '../../renderer/canvas'
import { drawPlayer } from '../../renderer/player'
import { drawSprite } from '../../renderer/sprites'
import { drawToy } from '../toyhero/cutout'
import { GROUND, ROUND_MS, type Bird, type FlapState, type Thing } from './FlapState'
import { t } from './text'

const MARGIN = 20
/** The bird body is drawn this big once and scaled down. */
const BIRD_SPRITE = 240
const MAX_PARTICLES = 160
const MAX_POPUPS = 6
/** Far stars that drift past, for the feeling of flight. */
const DUST = 60
/** A hint banner shows after this long on the ground without a flap. */
const BANNER_MS = 2500
const BIRD_BLUE = '#5EC8F2'
const WING = '#B57BFF'

/** Text sizes, px, before "Bigger text" (textScale). */
const SCORE_SIZE = 56
const SMALL_SIZE = 22
const POPUP_SIZE = 38

function font(size: number): string {
  return `800 ${Math.round(size * textScale())}px ${FONT_FAMILY}`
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
  /** Stars twinkle as stars, flame puffs are round. */
  star: boolean
}

interface Popup {
  active: boolean
  x: number
  y: number
  text: string
  color: string
  life: number
}

/** Draws space, the player, the stars and rocks, the rocket bird, the effects and the HUD. */
export class FlapRenderer {
  private width = 0
  /** The top of the score: below the Back button, in CSS pixels. */
  private hudTop = BACK_BOTTOM + 8
  private height = 0
  private background: HTMLCanvasElement | null = null
  private readonly birdBody = makeBirdBody()
  /** The kid's own toy from Toy Hero (game/toyBox): it flies in place of the bird body. */
  toy: HTMLCanvasElement | null = null
  /** The Nano Banana space rock; the Blender rock until it loads. */
  private readonly meteorArt = loadArt('objects/flap-meteor.webp')
  private readonly starGlow = createGlow('rgba(255, 220, 90, 0.9)', 96)
  private readonly bigGlow = createGlow('rgba(255, 120, 200, 0.9)', 96)
  private readonly particles: Particle[] = []
  private readonly popups: Popup[] = []
  private readonly dust: { x: number; y: number; size: number; speed: number }[] = []
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, color: '', life: 0, star: false })
    }
    for (let i = 0; i < MAX_POPUPS; i++) this.popups.push({ active: false, x: 0, y: 0, text: '', color: '', life: 0 })
    for (let i = 0; i < DUST; i++) {
      this.dust.push({ x: Math.random(), y: Math.random() * (1 - GROUND), size: 1 + Math.random() * 2.5, speed: 0.3 + Math.random() * 0.7 })
    }
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.hudTop = view.safe.top + BACK_BOTTOM + 8
    this.background = createLayer(view, paintSpace, { margin: MARGIN, opaque: true })
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    for (const p of this.popups) p.active = false
  }

  /** Sparkles and a "+1" where a star was caught. */
  catchStar(t: Thing, points: number): void {
    const big = t.kind === 'big'
    const count = particles(big ? 28 : 12)
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4
      const speed = 2.5 + Math.random() * (big ? 5 : 3.5)
      this.emit(t.x, t.y, Math.cos(a) * speed, Math.sin(a) * speed, 4 + Math.random() * 5,
        big ? ['#FF5D8F', '#FFC93C', '#3DDC97', '#5EC8F2', '#B57BFF'][i % 5] : i % 2 ? '#FFE27A' : 'white', true)
    }
    this.popup(t.x, t.y - t.r * 1.3, `+${points}`, big ? '#FF9BD2' : '#FFE27A')
    if (big) this.shake.trigger(5, 160)
  }

  /** A soft bump with a rock. */
  bump(bird: Bird): void {
    this.shake.trigger(6, 220)
    for (let i = 0, n = particles(8); i < n; i++) {
      const a = Math.random() * Math.PI * 2
      this.emit(bird.x, bird.y, Math.cos(a) * 3, Math.sin(a) * 3, 4 + Math.random() * 4, '#C9B8A6', false)
    }
  }

  private emit(x: number, y: number, vx: number, vy: number, size: number, color: string, star: boolean): void {
    const p = this.particles.find((p) => !p.active)
    if (!p) return
    Object.assign(p, { active: true, x, y, vx, vy, size, color, life: 1, star })
  }

  private popup(x: number, y: number, text: string, color: string): void {
    const p = this.popups.find((p) => !p.active) ?? this.popups[0]
    Object.assign(p, { active: true, x, y: Math.max(110, y), text, color, life: 1 })
  }

  render(state: FlapState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    if (this.background) drawLayer(ctx, this.background, -MARGIN, -MARGIN)
    this.drawDust(state, f)

    // The player, faint behind the stars, so the kid sees the flaps but the bird is the star
    const rect = coverRect(this.width, this.height, this.cameraAspect())
    ctx.globalAlpha = 0.6
    drawPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, 'rgba(181, 123, 255, 0.9)', { light: '#B198FF' })
    ctx.globalAlpha = 1

    this.drawThings(state, now)
    this.drawFlame(state, f)
    this.drawBird(state, now)
    this.drawEffects(f)
    if (debug) this.drawDebug(state)
    ctx.restore()

    this.drawBanner(state, now)
    this.drawHud(state)
  }

  /** Small far stars that drift left, faster while the round runs. */
  private drawDust(state: FlapState, f: number): void {
    const ctx = this.ctx
    const speed = state.presence * (0.0012 + state.level * 0.0004) * f
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
    for (const d of this.dust) {
      d.x -= speed * d.speed
      if (d.x < -0.01) d.x += 1.02
      ctx.fillRect(d.x * this.width, d.y * this.height, d.size, d.size)
    }
  }

  private drawThings(state: FlapState, now: number): void {
    const ctx = this.ctx
    for (const t of state.things) {
      if (!t.active) continue
      if (t.kind === 'rock') {
        if (artReady(this.meteorArt)) {
          const s = t.r * 2.3
          ctx.save()
          ctx.translate(t.x, t.y)
          ctx.rotate(t.spin)
          ctx.drawImage(this.meteorArt, -s / 2, -s / 2, s, s)
          ctx.restore()
        } else {
          drawSprite(ctx, 'rock', t.x, t.y, t.r * 2.3, t.spin)
        }
        continue
      }
      const big = t.kind === 'big'
      const pulse = 1 + Math.sin(now / (big ? 130 : 220) + t.phase) * (big ? 0.12 : 0.06)
      const g = t.r * 3.4 * pulse
      ctx.globalCompositeOperation = 'lighter'
      ctx.drawImage(big ? this.bigGlow : this.starGlow, t.x - g / 2, t.y - g / 2, g, g)
      ctx.globalCompositeOperation = 'source-over'
      if (big) {
        // A rainbow ring around the big star
        ctx.lineWidth = 5
        const colors = ['#FF5D8F', '#FFC93C', '#3DDC97', '#5EC8F2', '#B57BFF']
        for (let i = 0; i < colors.length; i++) {
          ctx.strokeStyle = colors[i]
          ctx.beginPath()
          const a = now / 600 + (i * Math.PI * 2) / colors.length
          ctx.arc(t.x, t.y, t.r * 1.35, a, a + (Math.PI * 2) / colors.length)
          ctx.stroke()
        }
      }
      drawSprite(ctx, 'star', t.x, t.y, t.r * 2.2 * pulse, Math.sin(t.spin) * 0.3)
    }
  }

  /** Rocket puffs under the bird while it flaps up. */
  private drawFlame(state: FlapState, f: number): void {
    const b = state.bird
    if (b.thrust > 0.15 && Math.random() < b.thrust * f) {
      const colors = ['#FFC93C', '#FF7A59', '#FFE27A']
      this.emit(b.x + (Math.random() - 0.5) * b.r * 0.3, b.y + b.r * 0.95, (Math.random() - 0.5) * 1.2, 2 + Math.random() * 2,
        b.r * (0.18 + Math.random() * 0.12) * (0.6 + b.thrust * 0.5), colors[Math.floor(Math.random() * colors.length)], false)
    }
  }

  /** The bird: wings that copy the player's arms, the round body, and dizzy stars after a bump. */
  private drawBird(state: FlapState, now: number): void {
    const ctx = this.ctx
    const b = state.bird
    const dizzy = state.isDizzy()
    const tilt = Math.max(-0.35, Math.min(0.35, ((b.targetX - b.x) / Math.max(1, this.width)) * 2.5))
    ctx.save()
    ctx.translate(b.x, b.y)
    ctx.rotate(dizzy ? Math.sin(now / 70) * 0.5 : tilt)
    // Wings behind the body: screen left is the player's left arm (the view is a mirror)
    for (const [side, angle] of [[-1, b.wingLeft], [1, b.wingRight]] as const) {
      const a = Math.max(0.2, Math.min(Math.PI - 0.2, angle))
      ctx.save()
      ctx.translate(side * b.r * 0.55, -b.r * 0.1)
      ctx.rotate(-side * (a - Math.PI / 2) + (side > 0 ? 0 : Math.PI))
      ctx.fillStyle = WING
      ctx.strokeStyle = INK
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.ellipse(b.r * 0.75, 0, b.r * 0.85, b.r * 0.36, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
      ctx.beginPath()
      ctx.ellipse(b.r * 1.1, -b.r * 0.08, b.r * 0.4, b.r * 0.14, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    const s = b.r * 2.3
    // A toy has a face of its own: no bird eyes on it
    if (this.toy) drawToy(ctx, this.toy, 0, 0, s * 1.1)
    else ctx.drawImage(this.birdBody, -s / 2, -s / 2, s, s)
    // Closed happy eyes while dizzy, else big round eyes that look where the bird goes
    const look = Math.max(-1, Math.min(1, (b.targetX - b.x) / (b.r * 3)))
    for (const ex of this.toy ? [] : [-0.32, 0.32]) {
      const x = ex * b.r
      const y = -b.r * 0.2
      if (dizzy) {
        ctx.strokeStyle = INK
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(x, y, b.r * 0.12, Math.PI * 1.1, Math.PI * 1.9)
        ctx.stroke()
        continue
      }
      ctx.fillStyle = 'white'
      ctx.beginPath()
      ctx.arc(x, y, b.r * 0.22, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = INK
      ctx.beginPath()
      ctx.arc(x + look * b.r * 0.07, y + b.r * 0.02, b.r * 0.11, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'white'
      ctx.beginPath()
      ctx.arc(x + look * b.r * 0.07 - b.r * 0.04, y - b.r * 0.04, b.r * 0.04, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
    if (dizzy) {
      // Little stars circle the head
      ctx.fillStyle = '#FFE27A'
      for (let i = 0; i < 3; i++) {
        const a = now / 200 + (i * Math.PI * 2) / 3
        drawStar(ctx, b.x + Math.cos(a) * b.r * 0.9, b.y - b.r * 1.05 + Math.sin(a) * b.r * 0.25, b.r * 0.18)
      }
    }
  }

  private drawEffects(f: number): void {
    const ctx = this.ctx
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vx *= Math.pow(0.97, f)
      p.vy *= Math.pow(0.97, f)
      p.life -= (p.star ? 0.022 : 0.05) * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 1.5)
      ctx.fillStyle = p.color
      if (p.star) {
        drawStar(ctx, p.x, p.y, p.size * (0.6 + p.life * 0.5))
      } else {
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (0.4 + p.life * 0.6), 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.font = font(POPUP_SIZE)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of this.popups) {
      if (!p.active) continue
      p.life -= 0.022 * f
      p.y -= 1.1 * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 2)
      drawOutlinedText(ctx, p.text, p.x, p.y, p.color, 7)
    }
    ctx.globalAlpha = 1
  }

  /** "Flap your arms!" ("Puff your cheeks!") with a bouncing arrow while the bird sits on the ground. */
  private drawBanner(state: FlapState, now: number): void {
    const b = state.bird
    if (!b.onGround || state.clock - state.lastFlapAt < BANNER_MS || state.clock - state.groundSince < BANNER_MS) return
    const ctx = this.ctx
    const size = Math.round(Math.min(52, this.width * 0.08) * textScale())
    ctx.font = `800 ${size}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const y = this.height * 0.3
    const bounce = Math.abs(Math.sin(now / 220)) * 10
    drawOutlinedText(ctx, t(state.puff ? 'bannerPuff' : 'banner'), this.width / 2, y, '#FFE27A', 10)
    // An up arrow over the bird
    ctx.fillStyle = '#FFE27A'
    ctx.strokeStyle = INK
    ctx.lineWidth = 4
    const ax = b.x
    const ay = b.y - b.r * 2.2 - bounce
    const u = b.r * 0.5
    ctx.beginPath()
    ctx.moveTo(ax, ay - u * 1.4)
    ctx.lineTo(ax + u, ay - u * 0.2)
    ctx.lineTo(ax + u * 0.4, ay - u * 0.2)
    ctx.lineTo(ax + u * 0.4, ay + u)
    ctx.lineTo(ax - u * 0.4, ay + u)
    ctx.lineTo(ax - u * 0.4, ay - u * 0.2)
    ctx.lineTo(ax - u, ay - u * 0.2)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }

  private drawHud(state: FlapState): void {
    const ctx = this.ctx
    const narrow = this.width < 600
    const big = textScale()
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    ctx.font = font(SCORE_SIZE)
    // Top left, below the Back button
    drawOutlinedText(ctx, String(state.score), 20, this.hudTop, '#FFE27A', 8)
    ctx.font = font(SMALL_SIZE)
    drawOutlinedText(ctx, t('level', { n: state.level }), 20, this.hudTop + 62 * big, 'white', 5)
    if (state.combo >= 5) drawOutlinedText(ctx, t('combo', { n: state.combo }), 20, this.hudTop + 88 * big, '#FFE27A', 5)
    // Time left, top right
    const seconds = Math.ceil(state.remaining / 1000)
    const barW = narrow ? 70 : 120
    const right = this.width - 20
    ctx.textAlign = 'right'
    drawOutlinedText(ctx, `${seconds}s`, right, 18, seconds <= 5 ? '#FF7A59' : 'white', 5)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)'
    ctx.beginPath()
    const barY = 18 + 32 * big
    ctx.roundRect(right - barW, barY, barW, 14, 7)
    ctx.fill()
    ctx.fillStyle = seconds <= 5 ? '#FF7A59' : '#3DDC97'
    ctx.beginPath()
    ctx.roundRect(right - barW, barY, Math.max(14, barW * (state.remaining / ROUND_MS)), 14, 7)
    ctx.fill()
  }

  private drawDebug(state: FlapState): void {
    const ctx = this.ctx
    const b = state.bird
    ctx.strokeStyle = '#3DDC97'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r * 0.8, 0, Math.PI * 2)
    ctx.moveTo(b.targetX, 0)
    ctx.lineTo(b.targetX, this.height)
    ctx.stroke()
    for (const t of state.things) {
      if (!t.active) continue
      ctx.strokeStyle = t.kind === 'rock' ? '#FF7A59' : '#FFE27A'
      ctx.beginPath()
      ctx.arc(t.x, t.y, t.r * 0.75, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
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
 * Friendly space: a navy to lavender sky with soft clouds of color, a ringed planet and a small
 * moon near the edges, and a moon ground at the bottom. Calm in the lower middle for the player.
 */
function paintSpace(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#2B2D5B')
  sky.addColorStop(0.6, '#4B3C8C')
  sky.addColorStop(1, '#7B5BC4')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)
  const unit = Math.min(width, height)
  // Soft colored clouds
  for (const [x, y, r, color] of [
    [0.12, 0.25, 0.35, 'rgba(255, 93, 143, 0.18)'], [0.85, 0.55, 0.4, 'rgba(61, 220, 151, 0.12)'], [0.55, 0.12, 0.3, 'rgba(94, 200, 242, 0.15)']
  ] as const) {
    const g = ctx.createRadialGradient(x * width, y * height, 0, x * width, y * height, r * Math.max(width, height))
    g.addColorStop(0, color)
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, width, height)
  }
  // Fixed small stars
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
  for (let i = 0; i < 90; i++) {
    const s = 1 + rand() * 2
    ctx.fillRect(rand() * width, rand() * height * 0.88, s, s)
  }
  // A ringed planet, top right
  const px = width * 0.88
  const py = height * 0.24
  const pr = unit * 0.09
  ctx.fillStyle = '#FF7A59'
  ctx.beginPath()
  ctx.arc(px, py, pr, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 201, 60, 0.6)'
  ctx.beginPath()
  ctx.arc(px - pr * 0.3, py - pr * 0.35, pr * 0.45, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#FFC93C'
  ctx.lineWidth = pr * 0.14
  ctx.beginPath()
  ctx.ellipse(px, py, pr * 1.7, pr * 0.42, -0.35, 0, Math.PI * 2)
  ctx.stroke()
  // A small mint moon, top left
  ctx.fillStyle = '#3DDC97'
  ctx.beginPath()
  ctx.arc(width * 0.1, height * 0.42, unit * 0.04, 0, Math.PI * 2)
  ctx.fill()
  // The moon ground
  const top = height * (1 - GROUND)
  ctx.fillStyle = '#C9BFEA'
  ctx.beginPath()
  ctx.moveTo(0, top + height * 0.02)
  ctx.quadraticCurveTo(width * 0.25, top - height * 0.02, width * 0.5, top)
  ctx.quadraticCurveTo(width * 0.75, top + height * 0.02, width, top - height * 0.01)
  ctx.lineTo(width, height)
  ctx.lineTo(0, height)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(123, 91, 196, 0.35)'
  for (const [x, w] of [[0.15, 0.05], [0.42, 0.03], [0.7, 0.06], [0.9, 0.025]]) {
    ctx.beginPath()
    ctx.ellipse(x * width, top + height * 0.05, w * width, height * 0.012, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** The round body of the rocket bird with its belly, beak, tuft and rocket pack; drawn once. */
function makeBirdBody(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = BIRD_SPRITE
  const ctx = canvas.getContext('2d')!
  const c = BIRD_SPRITE / 2
  const r = BIRD_SPRITE / 2.3
  ctx.lineWidth = 5
  ctx.strokeStyle = INK
  // Rocket pack under the body
  ctx.fillStyle = '#FF7A59'
  ctx.beginPath()
  ctx.roundRect(c - r * 0.28, c + r * 0.55, r * 0.56, r * 0.42, r * 0.12)
  ctx.fill()
  ctx.stroke()
  // Tuft
  ctx.fillStyle = '#FFC93C'
  ctx.beginPath()
  ctx.ellipse(c - r * 0.1, c - r * 0.95, r * 0.12, r * 0.25, -0.4, 0, Math.PI * 2)
  ctx.ellipse(c + r * 0.12, c - r * 0.92, r * 0.1, r * 0.22, 0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  // Body
  const fill = ctx.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.1, c, c, r)
  fill.addColorStop(0, '#B8EBFF')
  fill.addColorStop(1, BIRD_BLUE)
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(c, c, r * 0.82, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  // Belly
  ctx.fillStyle = '#FFF2C2'
  ctx.beginPath()
  ctx.ellipse(c, c + r * 0.35, r * 0.5, r * 0.38, 0, 0, Math.PI * 2)
  ctx.fill()
  // Beak
  ctx.fillStyle = '#FF9F1C'
  ctx.beginPath()
  ctx.moveTo(c - r * 0.16, c + r * 0.02)
  ctx.lineTo(c + r * 0.16, c + r * 0.02)
  ctx.lineTo(c, c + r * 0.26)
  ctx.closePath()
  ctx.fill()
  ctx.lineWidth = 3
  ctx.stroke()
  // Cheeks
  ctx.fillStyle = 'rgba(255, 93, 143, 0.45)'
  for (const x of [-0.5, 0.5]) {
    ctx.beginPath()
    ctx.arc(c + x * r, c + r * 0.08, r * 0.1, 0, Math.PI * 2)
    ctx.fill()
  }
  return canvas
}
