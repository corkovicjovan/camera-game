import { coverRect, type BodyLayers } from '../../renderer/body'
import { Scene } from '../../game/art'
import { textScale } from '../../game/access'
import { BACK_BOTTOM, drawLayer, drawOutlinedText, FONT_FAMILY, INK, NO_INSETS, type Viewport } from '../../renderer/canvas'
import { displayShowsCamera } from '../../renderer/player'
import { PLAYER_COLORS } from '../../renderer/playerMarks'
import { drawSprite } from '../../renderer/sprites'
import { playerName } from '../../i18n'
import { REVEAL_MS, type RpsState } from './RpsState'
import { THROWS, WINS_NEEDED, type Throw } from './rules'
import { t } from './text'

/** The pictures of the three hands. They are emojis, so every device draws them in its own style. */
export const THROW_ICON: Readonly<Record<Throw, string>> = { rock: '✊', paper: '✋', scissors: '✌️' }
/** The robot of Robot Boxing, its first and friendliest one. */
export const ROBOT_SPRITE = 'boxing-robot-1'
const ROBOT_COLOR = '#4FD8B0'
/** The face screen of the robot sprite, in robot sizes from the sprite center (as in Robot Boxing). */
const FACE = { y: -0.2, w: 0.276, h: 0.208 }
const EYE = '#7FF5FF'
const GOLD = '#FFD23F'
/** How strong the hands cut out of the camera picture show over the arena. */
const HANDS_ALPHA = 0.55
const BUBBLE_FILL = 'rgba(255, 255, 255, 0.9)'
/** The word of each beat of the count, as index.ts says it. */
const BEAT_TEXT = ['beat.0', 'beat.1', 'beat.2', 'beat.3'] as const

function font(size: number): string {
  return `800 ${Math.round(size * textScale())}px ${FONT_FAMILY}`
}

/** Where things go: the hand bubble of each seat (the robot's is seat 1 alone), the robot. */
interface Layout {
  seatX: [number, number]
  bubbleY: number
  r: number
  robotX: number
  robotY: number
  robotSize: number
}

/**
 * Draws the arena, the kids' hands from the camera, the robot (solo) or the two halves (two
 * players), a bubble with the throw of each side, the count, the result and the score.
 */
export class RpsRenderer {
  private view: Viewport = { width: 0, height: 0, dpr: 1, safe: NO_INSETS }
  private readonly scene = new Scene('boxing-arena', null, { wash: 'rgba(27, 20, 70, 0.45)', blur: 2 })

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {}

  resize(view: Viewport): void {
    this.view = view
    this.scene.setLayer(view, (ctx, width, height) => {
      if (!this.scene.paint(ctx, 0, 0, width, height, 0.35)) paintBackdrop(ctx, width, height)
    }, { opaque: true })
  }

  render(state: RpsState, now: number): void {
    const ctx = this.ctx
    const { width, height } = this.view
    const backdrop = this.scene.layer
    if (backdrop) drawLayer(ctx, backdrop, 0, 0)
    else paintBackdrop(ctx, width, height)
    // Even a faint camera cut-out gives away a throw before the reveal.
    if (state.solo) this.drawHands()

    const layout = this.layout(state.solo)
    if (state.solo) this.drawRobot(state, layout)
    else this.drawDivider()
    this.drawBubbles(state, layout, now)
    if (state.solo && state.tuning.bigPictures && state.phase !== 'reveal' && state.phase !== 'over') this.drawPictures(state)
    this.drawCenter(state, layout, now)
    this.drawHud(state)
  }

  private layout(solo: boolean): Layout {
    const { width: w, height: h } = this.view
    if (w >= h) {
      return {
        seatX: solo ? [w * 0.24, w * 0.57] : [w * 0.25, w * 0.75],
        bubbleY: h * 0.53,
        r: Math.min(w * 0.1, h * 0.13),
        robotX: w * 0.8,
        robotY: h * 0.47,
        robotSize: Math.min(h * 0.5, w * 0.26)
      }
    }
    return {
      seatX: [w * 0.27, w * 0.73],
      bubbleY: h * 0.6,
      r: Math.min(w * 0.2, h * 0.1),
      robotX: w * 0.73,
      robotY: h * 0.38,
      robotSize: Math.min(w * 0.42, h * 0.22)
    }
  }

  /**
   * The mirrored hands, cut out of the camera picture (vision/layerPlan), as in Puppet Show,
   * so a kid sees that the camera sees the hand. Display modes without the camera show none.
   */
  private drawHands(): void {
    const canvas = this.body.bodyCanvas
    if (canvas.width === 0 || !displayShowsCamera()) return
    const rect = coverRect(this.view.width, this.view.height, this.cameraAspect())
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = HANDS_ALPHA
    ctx.translate(rect.x + rect.width, rect.y)
    ctx.scale(-1, 1)
    ctx.drawImage(canvas, 0, 0, rect.width, rect.height)
    ctx.restore()
  }

  /** A bounce on each beat of the count: 0 at a beat, up in between. */
  private pump(state: RpsState): number {
    if (state.phase !== 'count') return 0
    const beat = (state.clock - state.phaseAt) / state.tuning.beatMs
    return beat >= 3 ? 0 : Math.sin((beat % 1) * Math.PI)
  }

  private drawRobot(state: RpsState, l: Layout): void {
    const ctx = this.ctx
    const s = l.robotSize
    const y = l.robotY - this.pump(state) * s * 0.04 + Math.sin(state.clock / 400) * s * 0.01
    drawSprite(ctx, ROBOT_SPRITE, l.robotX, y, s)
    // Eyes on the face screen: happy arcs when the robot won the throw, a blink now and then
    const eyeY = y + FACE.y * s
    const dx = FACE.w * s * 0.24
    const happy = state.phase === 'reveal' && state.lastWinner === 1
    const blink = state.clock % 3200 < 140
    ctx.save()
    ctx.strokeStyle = EYE
    ctx.fillStyle = EYE
    ctx.lineWidth = Math.max(3, s * 0.02)
    ctx.lineCap = 'round'
    for (const side of [-1, 1]) {
      const ex = l.robotX + side * dx
      ctx.beginPath()
      if (happy) {
        ctx.arc(ex, eyeY + FACE.h * s * 0.08, FACE.h * s * 0.16, Math.PI * 1.15, Math.PI * 1.85)
        ctx.stroke()
      } else {
        ctx.ellipse(ex, eyeY, FACE.w * s * 0.08, blink ? 1.5 : FACE.h * s * 0.2, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  private drawDivider(): void {
    const ctx = this.ctx
    const { width, height } = this.view
    ctx.save()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.lineWidth = 4
    ctx.setLineDash([14, 12])
    ctx.beginPath()
    ctx.moveTo(width / 2, BACK_BOTTOM + this.view.safe.top)
    ctx.lineTo(width / 2, height)
    ctx.stroke()
    ctx.restore()
  }

  /**
   * The bubble of each side. Only solo shows fists during the count. In the throw: alone, the
   * kid's bubble shows what the camera sees now (faint) and the throw once it is in; with two
   * players, a tick only, so the second player cannot copy the first. The robot shows its pick
   * only at the reveal.
   */
  private drawBubbles(state: RpsState, l: Layout, now: number): void {
    const pump = this.pump(state) * l.r * 0.25
    const reveal = state.phase === 'reveal' || state.phase === 'over'
    const pop = reveal ? Math.max(0, 1 - (state.clock - state.phaseAt) / 350) : 0
    for (const seat of [0, 1]) {
      const robot = state.solo && seat === 1
      const color = robot ? ROBOT_COLOR : PLAYER_COLORS[seat]
      const x = l.seatX[seat]
      const pick = state.picks[seat]
      let icon: string | null = null
      let alpha = 1
      let check = false
      if (reveal && pick) {
        icon = THROW_ICON[pick]
      } else if (state.solo && (state.phase === 'count' || robot)) {
        icon = THROW_ICON.rock
      } else if (!state.solo && state.phase === 'wait') {
        check = state.seen[seat]
      } else if (pick) {
        if (state.solo) icon = THROW_ICON[pick]
        else check = true
      } else if (state.solo && state.live[seat]) {
        icon = THROW_ICON[state.live[seat]!]
        alpha = 0.45
      }
      const won = reveal && state.lastWinner === seat
      const lost = reveal && state.lastWinner >= 0 && !won
      const missing = state.missing.includes(seat)
      const scale = won ? 1.12 + pop * 0.15 : 1
      this.drawBubble(x, l.bubbleY - pump, l.r * scale, won ? GOLD : color, icon, lost ? 0.45 : alpha, check, missing, now)
      const ctx = this.ctx
      ctx.font = font(26)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const label = robot ? t('robot') : state.solo ? t('you') : playerName(seat)
      drawOutlinedText(ctx, label, x, l.bubbleY - l.r * scale - 24 * textScale(), color, 6)
      // i18n-ignore: a key of the text table
      if (reveal && pick) drawOutlinedText(ctx, t(`throw.${pick}`), x, l.bubbleY + l.r * scale + 26 * textScale(), 'white', 6)
    }
  }

  private drawBubble(
    x: number, y: number, r: number, ring: string, icon: string | null, alpha: number, check: boolean, missing: boolean, now: number
  ): void {
    const ctx = this.ctx
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = BUBBLE_FILL
    ctx.fill()
    ctx.lineWidth = Math.max(4, r * 0.09)
    ctx.strokeStyle = ring
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (icon) {
      ctx.globalAlpha = alpha
      ctx.font = `${Math.round(r * 1.15)}px ${FONT_FAMILY}`
      ctx.fillStyle = INK
      ctx.fillText(icon, x, y + r * 0.06)
    } else if (check) {
      ctx.font = `900 ${Math.round(r * 1.1)}px ${FONT_FAMILY}`
      ctx.fillStyle = '#3DDC97'
      ctx.fillText('✓', x, y + r * 0.06)
    } else {
      // No hand or no throw yet: a waving hand when the game asks for it, else a question mark
      const wave = missing ? Math.sin(now / 160) * 0.25 : 0
      ctx.translate(x, y)
      ctx.rotate(wave)
      ctx.font = missing ? `${Math.round(r * 1.1)}px ${FONT_FAMILY}` : `900 ${Math.round(r * 1.1)}px ${FONT_FAMILY}`
      ctx.fillStyle = 'rgba(43, 45, 91, 0.55)'
      ctx.fillText(missing ? '👋' : '?', 0, r * 0.06)
    }
    ctx.restore()
  }

  /**
   * Solo Easy: big pictures of the hands. The one the camera sees lights up.
   */
  private drawPictures(state: RpsState): void {
    const ctx = this.ctx
    const { width, height } = this.view
    const size = Math.min(width * 0.16, height * 0.17)
    const gap = size * 0.25
    const y = height - this.view.safe.bottom - size * 0.75
    const lit = state.live[0]
    THROWS.forEach((pick, i) => {
      const x = width / 2 + (i - 1) * (size + gap)
      ctx.save()
      ctx.fillStyle = pick === lit ? 'rgba(255, 210, 63, 0.95)' : 'rgba(255, 255, 255, 0.82)'
      ctx.beginPath()
      ctx.roundRect(x - size / 2, y - size * 0.6, size, size * 1.05, size * 0.16)
      ctx.fill()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `${Math.round(size * 0.58)}px ${FONT_FAMILY}`
      ctx.fillStyle = INK
      ctx.fillText(THROW_ICON[pick], x, y - size * 0.15)
      ctx.font = `800 ${Math.round(size * 0.17)}px ${FONT_FAMILY}`
      ctx.fillText(t(`throw.${pick}`), x, y + size * 0.3) // i18n-ignore: a key of the text table
      ctx.restore()
    })
  }

  /** The middle: the word of each beat, "Show me your hand!", or who won the throw and why. */
  private drawCenter(state: RpsState, l: Layout, now: number): void {
    const ctx = this.ctx
    const { width, height } = this.view
    const x = state.solo && width >= height ? (l.seatX[0] + l.seatX[1]) / 2 : width / 2
    const y = height * (width >= height ? 0.27 : 0.22)
    const big = Math.min(width, height) * 0.11
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const t0 = state.clock - state.phaseAt
    if (state.phase === 'count' || state.phase === 'throw') {
      const beat = state.phase === 'throw' ? 3 : Math.min(3, Math.floor(t0 / state.tuning.beatMs))
      const since = state.phase === 'throw' ? t0 : t0 - beat * state.tuning.beatMs
      const pop = 1 + Math.max(0, 1 - since / 220) * 0.35
      // "Shoot!" fades out while the kids show their hands
      ctx.globalAlpha = state.phase === 'throw' ? Math.max(0.35, 1 - t0 / 900) : 1
      ctx.translate(x, y)
      ctx.scale(pop, pop)
      ctx.font = `900 ${Math.round(big * textScale())}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, t(BEAT_TEXT[beat]), 0, 0, beat === 3 ? GOLD : 'white', 10)
    } else if (state.phase === 'reveal') {
      const winner = state.lastWinner
      const text = winner < 0 ? t('tie') : state.solo ? t(winner === 0 ? 'youWin' : 'robotWins') : t('point', { name: playerName(winner) })
      const color = winner < 0 ? 'white' : state.solo ? (winner === 0 ? GOLD : ROBOT_COLOR) : PLAYER_COLORS[winner]
      const pop = 1 + Math.max(0, 1 - t0 / 300) * 0.3
      ctx.globalAlpha = Math.min(1, (REVEAL_MS - t0) / 300)
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(pop, pop)
      ctx.font = `900 ${Math.round(big * 0.85 * textScale())}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, text, 0, 0, color, 10)
      ctx.restore()
      const winning = winner >= 0 ? state.picks[winner] : null
      if (winning) {
        ctx.font = font(Math.min(34, big * 0.4))
        // i18n-ignore: a key of the text table
        drawOutlinedText(ctx, t(`beats.${winning}`), x, y + big * 0.85, 'white', 6)
      }
    } else if (state.phase === 'wait' && state.missing.length > 0) {
      ctx.font = `900 ${Math.round(big * 0.7 * textScale())}px ${FONT_FAMILY}`
      const bob = Math.sin(now / 250) * 4
      drawOutlinedText(ctx, t('showHand'), x, y + bob, 'white', 9)
      ctx.font = font(Math.min(28, big * 0.32))
      drawOutlinedText(ctx, t('sitClose'), x, y + big * 0.8, 'white', 6)
    } else if (state.solo && state.phase === 'wait' && state.seats.some((seat) => state.seen[seat] && !state.live[seat])) {
      // A hand, but no throw yet: say what to show
      ctx.font = font(Math.min(36, big * 0.42))
      drawOutlinedText(ctx, t('makeThrow'), x, y, 'white', 7)
    }
    ctx.restore()
  }

  /** Score: three dots per side for "first to 3", the names, and the solo win streak. */
  private drawHud(state: RpsState): void {
    const ctx = this.ctx
    const { width } = this.view
    const s = textScale()
    const top = this.view.safe.top + BACK_BOTTOM + 8
    const names = state.solo ? [t('you'), t('robot')] : [playerName(0), playerName(1)]
    const colors = state.solo ? [PLAYER_COLORS[0], ROBOT_COLOR] : [PLAYER_COLORS[0], PLAYER_COLORS[1]]
    const gap = 150 * s
    ctx.save()
    ctx.textBaseline = 'middle'
    for (const seat of [0, 1]) {
      const dir = seat === 0 ? -1 : 1
      const cx = width / 2 + dir * gap
      ctx.font = font(24)
      ctx.textAlign = 'center'
      drawOutlinedText(ctx, names[seat], cx, top + 12 * s, colors[seat], 6)
      const dot = 11 * s
      for (let i = 0; i < WINS_NEEDED; i++) {
        const dx = cx + (i - (WINS_NEEDED - 1) / 2) * dot * 2.7
        ctx.beginPath()
        ctx.arc(dx, top + 44 * s, dot, 0, Math.PI * 2)
        ctx.fillStyle = i < state.wins[seat] ? colors[seat] : 'rgba(255, 255, 255, 0.35)'
        ctx.fill()
        ctx.lineWidth = 3
        ctx.strokeStyle = INK
        ctx.stroke()
      }
    }
    ctx.font = font(18)
    ctx.textAlign = 'center'
    drawOutlinedText(ctx, t('firstTo'), width / 2, top + 28 * s, 'white', 5)
    if (state.solo && state.streak > 0) drawOutlinedText(ctx, t('streak', { n: state.streak }), width / 2, top + 76 * s, GOLD, 5)
    ctx.restore()
  }
}

/** The arena while its picture loads: a dark purple sky. */
function paintBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#1B1446')
  sky.addColorStop(1, '#3E2C82')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
}
