import { particles, textScale } from '../../game/access'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { BACK_BOTTOM, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, type Viewport } from '../../renderer/canvas'
import { drawPlayer } from '../../renderer/player'
import { drawSprite } from '../../renderer/sprites'
import { drawToy } from './cutout'
import { COUNT_MS, type ToyState } from './ToyState'
import { t } from './text'

const COLORS = ['#FF5D8F', '#FFC93C', '#3DDC97', '#5EC8F2', '#B57BFF']
const CONFETTI = 90
/** The toy pops in over this long. */
const POP_MS = 450
/** Light rays behind the toy. */
const RAYS = 12

interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  spin: number
  color: string
  life: number
}

/** Draws Toy Hero: a party stage, the kid, the hold ring, the magic and the "Wow!" toy. */
export class ToyRenderer {
  private width = 0
  private height = 0
  private top = BACK_BOTTOM
  private background: HTMLCanvasElement | null = null
  private readonly bits: Bit[] = []
  private readonly clock = new FrameClock()

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {}

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.top = view.safe.top + BACK_BOTTOM
    this.background = createLayer(view, paintStage, { opaque: true })
  }

  clear(): void {
    this.bits.length = 0
  }

  /** Confetti from the middle of the screen, for the "Wow!". */
  burst(): void {
    for (let i = 0, n = particles(CONFETTI); i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const speed = 4 + Math.random() * 9
      this.bits.push({
        x: this.width / 2, y: this.height * 0.45, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 4,
        spin: Math.random() * 6, color: COLORS[i % COLORS.length], life: 1
      })
    }
  }

  render(state: ToyState<HTMLCanvasElement>, now: number): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    if (this.background) drawLayer(ctx, this.background, 0, 0)
    const rect = coverRect(this.width, this.height, this.cameraAspect())
    const elapsed = now - state.phaseAt
    const wow = state.phase === 'wow' && state.toy

    // The kid, faint behind the toy once it is cut
    ctx.globalAlpha = wow ? 0.3 : 1
    drawPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, 'rgba(61, 220, 151, 0.9)', { light: '#FFC7DA' })
    ctx.globalAlpha = 1

    const aim = state.aim
    const x = aim ? rect.x + aim.point.x * rect.width : this.width / 2
    const y = aim ? rect.y + aim.point.y * rect.height : this.height / 2
    const r = rect.height * 0.11
    if (state.phase === 'hold') {
      this.drawRing(x, y, r, elapsed / (3 * COUNT_MS), now)
      ctx.font = this.font(Math.max(48, r * 1.1))
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, String(state.count), x, Math.max(this.top + r, y - r * 1.9), '#FFE27A', 10)
      this.drawBanner(t('still'))
    } else if (state.phase === 'cut') {
      this.drawRing(x, y, r, 1, now)
      for (let i = 0; i < 6; i++) {
        const a = now / 260 + (i * Math.PI * 2) / 6
        drawSprite(ctx, 'star', x + Math.cos(a) * r * 1.4, y + Math.sin(a) * r * 1.4, r * 0.5, a)
      }
      this.drawBanner(t('magic'))
    } else if (wow) {
      this.drawWow(state.toy!, elapsed, now)
      this.drawBanner(t('wow'), 1.6)
    } else if (state.phase === 'miss') {
      this.drawBanner(t('miss'))
    } else {
      this.drawBanner(t('raise'))
      ctx.font = this.font(18)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      drawOutlinedText(ctx, t('tap'), this.width / 2, this.height - 16, 'white', 5)
    }
    this.drawBits(f)
  }

  private font(size: number): string {
    return `800 ${Math.round(size * textScale())}px ${FONT_FAMILY}`
  }

  /** A ring around the toy that fills with the count; `part` is 0 to 1. */
  private drawRing(x: number, y: number, r: number, part: number, now: number): void {
    const ctx = this.ctx
    ctx.lineWidth = Math.max(6, r * 0.12)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = COLORS[Math.floor(now / 250) % COLORS.length]
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, part) * Math.PI * 2)
    ctx.stroke()
    ctx.lineCap = 'butt'
  }

  /** The toy in the middle: it pops in over light rays and wobbles a little. */
  private drawWow(toy: HTMLCanvasElement, elapsed: number, now: number): void {
    const ctx = this.ctx
    const cx = this.width / 2
    const cy = this.height * 0.5
    const size = Math.min(this.width, this.height) * 0.55
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(now / 3000)
    ctx.fillStyle = 'rgba(255, 236, 140, 0.35)'
    for (let i = 0; i < RAYS; i++) {
      ctx.rotate((Math.PI * 2) / RAYS)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(size, -size * 0.12)
      ctx.lineTo(size, size * 0.12)
      ctx.fill()
    }
    ctx.restore()
    const k = Math.min(1, elapsed / POP_MS)
    // Overshoots a little, then settles (an ease out with a bounce)
    const pop = k < 1 ? 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2) : 1 + Math.sin(elapsed / 300) * 0.03
    drawToy(ctx, toy, cx, cy, size * pop, Math.sin(elapsed / 500) * 0.08)
  }

  private drawBanner(text: string, big = 1): void {
    const ctx = this.ctx
    const size = Math.min(56, this.width * 0.075) * big
    ctx.font = this.font(size)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, text, this.width / 2, this.top + size * 0.9, 'white', 9)
  }

  private drawBits(f: number): void {
    const ctx = this.ctx
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]
      b.x += b.vx * f
      b.y += b.vy * f
      b.vy += 0.25 * f
      b.spin += 0.2 * f
      b.life -= 0.012 * f
      if (b.life <= 0 || b.y > this.height + 20) {
        this.bits.splice(i, 1)
        continue
      }
      ctx.globalAlpha = Math.min(1, b.life * 2)
      ctx.fillStyle = b.color
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.rotate(b.spin)
      ctx.fillRect(-6, -3, 12, 6)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }
}

/** A toy theater stage: a warm curtain red to plum, and a soft spotlight in the middle. */
function paintStage(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const back = ctx.createLinearGradient(0, 0, 0, height)
  back.addColorStop(0, '#5B2A86')
  back.addColorStop(1, '#C2477A')
  ctx.fillStyle = back
  ctx.fillRect(0, 0, width, height)
  const spot = ctx.createRadialGradient(width / 2, height * 0.45, 0, width / 2, height * 0.45, Math.max(width, height) * 0.6)
  spot.addColorStop(0, 'rgba(255, 240, 200, 0.35)')
  spot.addColorStop(1, 'rgba(255, 240, 200, 0)')
  ctx.fillStyle = spot
  ctx.fillRect(0, 0, width, height)
}
