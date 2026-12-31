import type { ViewPoint } from '../../pose/objects'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { beginHud, createLayer, drawLayer, drawOutlinedText, FrameClock, INK, type Viewport } from '../../renderer/canvas'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { drawSprite } from '../../renderer/sprites'
import { boxOnScreen, Confetti, drawSticker, drawThingFrame, toScreen } from '../showfind/draw'
import { thingOf } from '../showfind/things'
import { CHEW_MS, type MonsterState } from './MonsterState'
import { t } from './text'

const MONSTER = '#8FD16A'
const MONSTER_DARK = '#4E9A2E'
const MOUTH = '#7A2E4D'

/** A point on the screen. */
interface Point {
  x: number
  y: number
}

/**
 * Draws Feed the Monster: a green meadow at dusk, the kid, the friendly monster beside the kid
 * with its mouth where the fruit must go, a frame around a fruit the kid holds up, and the bites.
 */
export class MonsterRenderer {
  private width = 0
  private height = 0
  private view: Viewport | null = null
  private background: HTMLCanvasElement | null = null
  private readonly confetti = new Confetti()
  private readonly clock = new FrameClock()

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {}

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.background = createLayer(view, paintMeadow, { opaque: true })
  }

  clear(): void {
    this.confetti.clear()
  }

  /** A bite: crumbs and confetti fly from the mouth. */
  celebrate(mouth: ViewPoint): void {
    const at = toScreen(mouth, coverRect(this.width, this.height, this.cameraAspect()))
    this.confetti.burst(at.x, at.y, Math.min(this.width, this.height), 40)
  }

  /** `mouth`: the middle of the mouth in view coordinates, or null before a kid is in view. */
  render(state: MonsterState, mouth: ViewPoint | null, now: number): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    if (this.background) drawLayer(ctx, this.background, 0, 0)
    const rect = coverRect(this.width, this.height, this.cameraAspect())
    drawGroundedPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, 'rgba(255, 255, 255, 0.9)',
      { light: '#FFC6E0', floor: 'standing' })

    const fruit = state.fruit
    const fruitBox = fruit ? boxOnScreen(fruit, rect) : null
    if (mouth) {
      const at = toScreen(mouth, rect)
      const r = state.mouthRadius * rect.height
      const look = fruitBox ? { x: fruitBox.x + fruitBox.width / 2, y: fruitBox.y + fruitBox.height / 2 } : null
      drawMonster(ctx, at, r, state, look, now)
    }
    if (fruitBox && state.phase === 'hungry') drawThingFrame(ctx, fruitBox, '#FFC93C', state.biteProgress, now)
    this.confetti.draw(ctx, f, this.height)
    this.drawHud(state, now)
  }

  private drawHud(state: MonsterState, now: number): void {
    const ctx = this.ctx
    if (!this.view) return
    const hud = beginHud(ctx, this.view)
    // One place per bite; each bite shows the fruit it was
    const size = 44
    const gap = size * 1.25
    const left = hud.width / 2 - (gap * (state.goal - 1)) / 2
    const rowY = 22 + size / 2
    for (let i = 0; i < state.goal; i++) {
      const x = left + i * gap
      const label = state.eaten[i]
      if (label) {
        drawSticker(ctx, thingOf(label), x, rowY, size, Math.sin(i * 1.7) * 0.15)
        continue
      }
      ctx.fillStyle = 'rgba(43, 45, 91, 0.35)'
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(x, rowY, size / 2, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    const lineY = rowY + size / 2 + 40
    const line = state.phase === 'eat' ? t('yum')
      : state.phase === 'hungry' ? (state.fruit && state.biteProgress === 0 ? t('closer') : state.bites > 0 ? t('more') : t('hungry'))
        : ''
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (line) {
      ctx.font = `800 ${state.phase === 'eat' ? 54 : 38}px system-ui, sans-serif`
      drawOutlinedText(ctx, line, hud.width / 2, lineY, 'white', 8)
    }
    if (state.phase === 'hungry') {
      // The three fruits it eats, bobbing, with their names
      const names = ['slice-banana', 'slice-apple', 'slice-orange'] as const
      names.forEach((name, i) => drawSprite(ctx, name, hud.width / 2 + (i - 1) * 64, lineY + 56 + Math.sin(now / 300 + i) * 4, 56))
      ctx.font = '700 22px system-ui, sans-serif'
      drawOutlinedText(ctx, t('fruits'), hud.width / 2, lineY + 104, 'white', 5)
    }
    ctx.restore()
  }
}

/**
 * The monster: a round green body under its mouth, two little horns, big eyes that follow the
 * fruit, and a mouth `r` wide. Hungry, the mouth is open wide and it bounces softly; eating, it
 * chomps; full, it smiles with closed eyes.
 */
function drawMonster(ctx: CanvasRenderingContext2D, mouth: Point, r: number, state: MonsterState, look: Point | null, now: number): void {
  const s = r * 1.3
  const eating = state.phase === 'eat'
  const full = state.phase === 'done'
  const chew = eating ? (now - state.phaseAt) / CHEW_MS : 0
  const bounce = eating ? Math.abs(Math.sin(now / 120)) * s * 0.06 : Math.sin(now / 500) * s * 0.03
  // The middle of the face: the eyes above it, the mouth below it, at the mouth spot
  const cx = mouth.x
  const cy = mouth.y - s * 0.25 - bounce
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  // Feet and body
  ctx.fillStyle = MONSTER_DARK
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(cx + side * s * 0.5, cy + s * 1.2, s * 0.28, s * 0.14, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = MONSTER
  ctx.strokeStyle = MONSTER_DARK
  ctx.lineWidth = Math.max(3, s * 0.04)
  ctx.beginPath()
  ctx.ellipse(cx, cy + s * 0.15, s * 1.1, s * 1.05, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  // Spots
  ctx.fillStyle = 'rgba(78, 154, 46, 0.45)'
  for (const [dx, dy, rr] of [[-0.85, 0.5, 0.1], [0.85, 0.45, 0.09], [0.55, 0.95, 0.08], [-0.45, 1.0, 0.09]] as const) {
    ctx.beginPath()
    ctx.arc(cx + dx * s, cy + dy * s, rr * s, 0, Math.PI * 2)
    ctx.fill()
  }
  // Horns
  ctx.fillStyle = '#FFE08A'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(cx + side * s * 0.45, cy - s * 0.78)
    ctx.quadraticCurveTo(cx + side * s * 0.62, cy - s * 1.2, cx + side * s * 0.8, cy - s * 1.15)
    ctx.quadraticCurveTo(cx + side * s * 0.74, cy - s * 0.9, cx + side * s * 0.76, cy - s * 0.62)
    ctx.closePath()
    ctx.fill()
  }

  // Eyes: look at the fruit; closed and happy when full or chewing
  const eyeY = cy - s * 0.62
  for (const side of [-1, 1]) {
    const ex = cx + side * s * 0.32
    if (full || (eating && chew > 0.15)) {
      ctx.strokeStyle = INK
      ctx.lineWidth = Math.max(3, s * 0.05)
      ctx.beginPath()
      ctx.moveTo(ex - s * 0.12, eyeY + s * 0.03)
      ctx.quadraticCurveTo(ex, eyeY - s * 0.1, ex + s * 0.12, eyeY + s * 0.03)
      ctx.stroke()
      continue
    }
    let lx = 0
    let ly = 0
    if (look) {
      const d = Math.hypot(look.x - ex, look.y - eyeY) || 1
      lx = (look.x - ex) / d
      ly = (look.y - eyeY) / d
    }
    ctx.fillStyle = 'white'
    ctx.beginPath()
    ctx.arc(ex, eyeY, s * 0.17, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.arc(ex + lx * s * 0.06, eyeY + ly * s * 0.06, s * 0.08, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'white'
    ctx.beginPath()
    ctx.arc(ex + lx * s * 0.06 - s * 0.025, eyeY + ly * s * 0.06 - s * 0.03, s * 0.025, 0, Math.PI * 2)
    ctx.fill()
  }

  // Mouth: wide open when hungry, chomping when it eats, a smile when full
  const my = mouth.y - bounce
  if (full) {
    ctx.strokeStyle = MOUTH
    ctx.lineWidth = Math.max(4, s * 0.06)
    ctx.beginPath()
    ctx.arc(cx, my - r * 0.4, r * 0.8, Math.PI * 0.15, Math.PI * 0.85)
    ctx.stroke()
  } else {
    const open = eating ? 0.15 + 0.85 * Math.abs(Math.sin(chew * Math.PI * 6)) * (1 - chew) : 0.85 + Math.sin(now / 250) * 0.08
    ctx.fillStyle = MOUTH
    ctx.beginPath()
    ctx.ellipse(cx, my, r, Math.max(r * 0.08, r * open), 0, 0, Math.PI * 2)
    ctx.fill()
    // Teeth and a tongue
    ctx.fillStyle = 'white'
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(cx + side * r * 0.5, my - r * open * 0.95)
      ctx.lineTo(cx + side * r * 0.25, my - r * open * 0.95)
      ctx.lineTo(cx + side * r * 0.37, my - r * open * 0.55)
      ctx.closePath()
      ctx.fill()
    }
    if (open > 0.4) {
      ctx.fillStyle = '#FF8FA3'
      ctx.beginPath()
      ctx.ellipse(cx, my + r * open * 0.55, r * 0.45, r * open * 0.3, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    // A dashed ring: put the fruit here
    if (state.phase === 'hungry') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
      ctx.lineWidth = Math.max(3, r * 0.06)
      ctx.setLineDash([r * 0.2, r * 0.15])
      ctx.lineDashOffset = -now / 50
      ctx.beginPath()
      ctx.arc(cx, my, r * 1.15, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
    }
  }
  // Cheeks
  ctx.fillStyle = 'rgba(255, 125, 160, 0.5)'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(cx + side * s * 0.8, cy - s * 0.2, s * 0.12, s * 0.07, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/** A green meadow under a pink evening sky. */
function paintMeadow(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#FFC6E0')
  sky.addColorStop(0.7, '#FFF0D6')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#9BE07A'
  ctx.beginPath()
  ctx.moveTo(0, height)
  ctx.lineTo(0, height * 0.8)
  ctx.quadraticCurveTo(width * 0.3, height * 0.72, width * 0.6, height * 0.8)
  ctx.quadraticCurveTo(width * 0.85, height * 0.86, width, height * 0.78)
  ctx.lineTo(width, height)
  ctx.closePath()
  ctx.fill()
}
