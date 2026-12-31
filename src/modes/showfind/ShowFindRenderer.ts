import { coverRect, type BodyLayers } from '../../renderer/body'
import { beginHud, createLayer, drawLayer, drawOutlinedText, FrameClock, INK, type Viewport } from '../../renderer/canvas'
import { drawPlayer } from '../../renderer/player'
import type { SeenObject, ViewPoint } from '../../pose/objects'
import { boxOnScreen, Confetti, drawSticker, drawThingFrame, toScreen } from './draw'
import { FOUND_MS, type ShowFindState } from './ShowFindState'
import { SKIP_RADIUS } from './rules'
import { t } from './text'

/** The green of a find: the frame around a held thing fills with it. */
const FIND_COLOR = '#3DDC97'

/**
 * Draws Show and Find: a bright playroom, the kids, a frame around the asked thing when a kid
 * holds it up, the skip arrow, and at the top the thing to find and the stickers of the finds.
 */
export class ShowFindRenderer {
  private width = 0
  private height = 0
  private view: Viewport | null = null
  private background: HTMLCanvasElement | null = null
  private readonly confetti = new Confetti()
  private readonly clock = new FrameClock()
  /** Where the found thing was on the screen, so its sticker flies from there to its place. */
  private foundAt: { x: number; y: number } | null = null

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {}

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.background = createLayer(view, paintRoom, { opaque: true })
  }

  clear(): void {
    this.confetti.clear()
    this.foundAt = null
  }

  /** A find: confetti bursts from the thing, and its sticker flies from there. */
  celebrate(object: SeenObject): void {
    const box = boxOnScreen(object, coverRect(this.width, this.height, this.cameraAspect()))
    this.foundAt = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    this.confetti.burst(this.foundAt.x, this.foundAt.y, Math.min(this.width, this.height), 60)
  }

  /** `skip`: the skip arrow in view coordinates, or null when no kid is in view. */
  render(state: ShowFindState, skip: ViewPoint | null, now: number): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    if (this.background) drawLayer(ctx, this.background, 0, 0)
    const rect = coverRect(this.width, this.height, this.cameraAspect())
    drawPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, 'rgba(255, 255, 255, 0.9)',
      { light: '#FFE0B2', floor: this.height * 0.97 })

    if (state.phase === 'ask') {
      if (state.held) drawThingFrame(ctx, boxOnScreen(state.held, rect), FIND_COLOR, state.holdProgress, now)
      if (skip) this.drawSkip(toScreen(skip, rect), SKIP_RADIUS * rect.height, state.skipProgress, now)
    }
    this.confetti.draw(ctx, f, this.height)
    this.drawHud(state, now)
  }

  /** The skip arrow: a round button with ⏭, and a ring that fills while a hand is on it. */
  private drawSkip(at: { x: number; y: number }, r: number, progress: number, now: number): void {
    const ctx = this.ctx
    const pulse = progress > 0 ? 1.08 : 1 + Math.sin(now / 400) * 0.03
    ctx.save()
    ctx.translate(at.x, at.y)
    ctx.scale(pulse, pulse)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.strokeStyle = INK
    ctx.lineWidth = Math.max(3, r * 0.06)
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    // Two arrow heads and a bar: "next"
    ctx.fillStyle = INK
    const s = r * 0.36
    for (const dx of [-s * 0.9, 0]) {
      ctx.beginPath()
      ctx.moveTo(dx - s * 0.5, -s)
      ctx.lineTo(dx + s * 0.6, 0)
      ctx.lineTo(dx - s * 0.5, s)
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillRect(s * 0.7, -s, s * 0.3, s * 2)
    if (progress > 0) {
      ctx.strokeStyle = '#FFC93C'
      ctx.lineWidth = Math.max(6, r * 0.16)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(0, 0, r * 1.1, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()
    ctx.font = `800 ${Math.round(r * 0.42)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, t('skip'), at.x, at.y + r * 1.45, 'white', 5)
  }

  private drawHud(state: ShowFindState, now: number): void {
    const ctx = this.ctx
    if (!this.view) return
    const hud = beginHud(ctx, this.view)
    const scale = hud.scale
    // The sticker row: one place per thing of the game, the finds filled in
    const size = 44
    const gap = size * 1.25
    const left = hud.width / 2 - (gap * (state.goal - 1)) / 2
    const rowY = 22 + size / 2
    for (let i = 0; i < state.goal; i++) {
      const x = left + i * gap
      const thing = state.found[i]
      const flying = state.phase === 'found' && i === state.found.length - 1
      if (thing && !flying) {
        drawSticker(ctx, thing, x, rowY, size, Math.sin(i * 1.7) * 0.15)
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

    // The thing to find, big, with its line
    const lineY = rowY + size / 2 + 40
    let line = ''
    if (state.phase === 'ask') line = state.held ? t('holdUp') : t(state.thing.text)
    else if (state.phase === 'found') line = t('found')
    else if (state.phase === 'next') line = t('next')
    if (state.phase === 'ask') {
      const bob = Math.sin(now / 350) * 4
      drawSticker(ctx, state.thing, hud.width / 2, lineY + 52 + bob, 84)
    }
    if (line) {
      ctx.font = `800 ${state.phase === 'found' ? 54 : 38}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, line, hud.width / 2, lineY, 'white', 8)
    }

    // The sticker of a find flies from the thing to its place in the row
    if (state.phase === 'found' && this.foundAt) {
      const thing = state.found[state.found.length - 1]
      const k = Math.min(1, (now - state.phaseAt) / (FOUND_MS * 0.6))
      const ease = 1 - (1 - k) ** 3
      const from = { x: (this.foundAt.x - this.view.safe.left) / scale, y: (this.foundAt.y - this.view.safe.top) / scale }
      const to = { x: left + (state.found.length - 1) * gap, y: rowY }
      const x = from.x + (to.x - from.x) * ease
      const y = from.y + (to.y - from.y) * ease - Math.sin(ease * Math.PI) * 60
      drawSticker(ctx, thing, x, y, size * (2.2 - 1.2 * ease), (1 - ease) * 0.6)
    }
    ctx.restore()
  }
}

/** A bright playroom: a warm wall with dots and a wooden floor. */
function paintRoom(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const wall = ctx.createLinearGradient(0, 0, 0, height)
  wall.addColorStop(0, '#FFF1C9')
  wall.addColorStop(0.75, '#FFE0B2')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, width, height)
  const unit = Math.min(width, height)
  const dots = ['#FFB3C7', '#A8E6CF', '#9AD7FF', '#FFD97A']
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = dots[i % dots.length]
    ctx.globalAlpha = 0.5
    ctx.beginPath()
    ctx.arc(((i * 0.37) % 1) * width, ((i * 0.61) % 0.75) * height, unit * 0.018, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = '#D9A066'
  ctx.fillRect(0, height * 0.82, width, height * 0.18)
  ctx.strokeStyle = 'rgba(120, 72, 32, 0.35)'
  ctx.lineWidth = Math.max(1, unit * 0.004)
  for (let x = 0; x < width; x += unit * 0.16) {
    ctx.beginPath()
    ctx.moveTo(x, height * 0.82)
    ctx.lineTo(x - unit * 0.06, height)
    ctx.stroke()
  }
}
