import { coverRect, type BodyLayers, type Rect } from '../../renderer/body'
import { drawPlayer } from '../../renderer/player'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { Scene } from '../../game/art'
import { beginHud, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, NO_INSETS, type Viewport } from '../../renderer/canvas'
import { calm, particles, textScale } from '../../game/access'
import { drawPlayerMark, PLAYER_COLORS } from '../../renderer/playerMarks'
import { drawSprite } from '../../renderer/sprites'
import { drawDancer, JOINT_COUNT, layoutFigure } from '../dance/figure'
import { L_FORE, L_SHIN, L_THIGH, L_UPPER, PART_COUNT, R_FORE, R_SHIN, R_THIGH, R_UPPER, TORSO } from '../../pose/poseMatch'
import { playerName } from '../../i18n'
import { FIGURES, MOVE_IDS, MOVES, type MoveId } from './moves'
import { LIVES, ROUNDS, SPEED_EVERY, type Player, type SimonState } from './SimonState'
import { t } from './text'
import { callRow, headBox, stageGap, type Head } from '../freeze/CallRenderer'

/**
 * English player names for the voice, in the order of the player numbers. Purple and Yellow
 * (Party mode, players 5 and 6) have no recorded lines: the voice says no name for them (index.ts).
 */
export const NAMES = ['Blue', 'Pink', 'Green', 'Orange'] as const

const GREEN = '#3DDC97'
const OOPS = '#FF9AB8'
const YELLOW = '#FFD23F'
const OUT_GREY = '#8A8FA8'
const GLOW = '#FFFFFF'
const CONFETTI = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF', '#FF7EB6']

const MARGIN = 20
const MAX_PARTICLES = 160
/** Size of the hearts on the player cards, and the card text. */
const CARD_HEART = 28
const CARD_FONT = `800 24px ${FONT_FAMILY}`
/** Size of the name markers over the heads, before "Bigger text". */
const MARK_SIZE = 20
/** How fast the markers over the heads follow, per 60 Hz frame. */
const MARK_FOLLOW = 0.35
/** Shirt color of the coach figure: yellow for a Simon move, grey-blue for a trick. */
const SIMON_SHIRT = '#FFB020'
const TRICK_SHIRT = '#7C8CA8'

const DEG = Math.PI / 180

/** Part angles of the coach figure for each move, from FIGURES (as the tour coach does it). */
const FIGURE_ANGLES = new Map<MoveId, Float32Array>(MOVE_IDS.map((id) => {
  const { arms, legs = [8, 0, 8, 0], lean = 0 } = FIGURES[id]
  const angles = new Float32Array(PART_COUNT)
  // The left side is on the left of the screen: outward is the negative screen direction
  const parts = [L_UPPER, L_FORE, R_UPPER, R_FORE, L_THIGH, L_SHIN, R_THIGH, R_SHIN]
  const degrees = [-arms[0], -arms[1], arms[2], arms[3], -legs[0], -legs[1], legs[2], legs[3]]
  for (let i = 0; i < parts.length; i++) angles[parts[i]] = degrees[i] * DEG
  angles[TORSO] = Math.PI - lean * DEG
  return [id, angles]
}))

interface Particle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  size: number
  color: string
  life: number
}

function easeOutBack(k: number): number {
  const c = 1.7
  const t = k - 1
  return 1 + (c + 1) * t * t * t + c * t * t
}

/** Draws the stage, the players, the move card with the coach, the player cards and the marks over the heads. */
export class SimonRenderer {
  private width = 0
  private height = 0
  private readonly scene = new Scene('dance-stage', 'dance-stage-portrait', { wash: 'rgba(30, 20, 80, 0.3)' })
  private view: Viewport = { width: 0, height: 0, dpr: 1, safe: NO_INSETS }
  private readonly clock = new FrameClock()
  private readonly particles: Particle[] = []
  private readonly marks = new Map<Player, { x: number; y: number }>()
  private readonly joints = new Float32Array(JOINT_COUNT * 2)
  private rect: Rect = { x: 0, y: 0, width: 0, height: 0 }

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, size: 0, color: '', life: 0 })
    }
  }

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.scene.setLayer(view, (ctx, width, height) => {
      if (!this.scene.paint(ctx, 0, 0, width, height)) paintStage(ctx, width, height)
    }, { margin: MARGIN, opaque: true })
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    this.marks.clear()
  }

  /** Confetti over the head of a player with a green tick. */
  confetti(player: Player): void {
    const { x, y } = this.screen(player.head.x, player.head.y)
    for (let i = 0, n = particles(18); i < n; i++) {
      const p = this.particles.find((p) => !p.active)
      if (!p) return
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2
      const v = 4 + Math.random() * 6
      p.active = true
      p.x = x
      p.y = y
      p.vx = Math.cos(a) * v
      p.vy = Math.sin(a) * v
      p.rot = Math.random() * Math.PI
      p.size = 8 + Math.random() * 6
      p.color = CONFETTI[i % CONFETTI.length]
      p.life = 50 + Math.random() * 25
    }
  }

  /** View coordinates (like landmarks) to screen pixels. */
  private screen(x: number, y: number): { x: number; y: number } {
    const r = this.rect
    return { x: r.x + x * r.width, y: r.y + y * r.height }
  }

  render(state: SimonState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    this.rect = coverRect(this.width, this.height, this.cameraAspect())
    const r = this.rect
    const background = this.scene.layer
    if (background) drawLayer(ctx, background, -MARGIN, -MARGIN)
    const heads = state.players.filter(p => state.present(p, now)).map(p => headBox(p, r))
    this.drawCoach(state, now, heads)
    drawGroundedPlayer(ctx, this.body, r.x + r.width / 2, r.y, r.height, GLOW, { light: '#DE9EFF', floor: 'standing' })
    // A player with a tick glows green: their part of the picture again, with a green glow
    for (const p of state.players) {
      if (p.mark !== 'right' || !state.present(p, now)) continue
      const a = this.screen(p.box.left, p.box.top)
      const b = this.screen(p.box.right, p.box.bottom)
      const pad = p.torso * r.height * 0.5
      ctx.save()
      ctx.beginPath()
      ctx.rect(a.x - pad, a.y - pad, b.x - a.x + pad * 2, b.y - a.y + pad * 2)
      ctx.clip()
      drawPlayer(ctx, this.body, r.x + r.width / 2, r.y, r.height, GREEN, { light: '#DE9EFF' })
      ctx.restore()
    }
    this.drawParticles(f)
    this.drawCards(state, now)
    const top = this.drawCall(state, now, heads)
    for (const p of state.players) {
      if (state.present(p, now)) this.drawMarks(state, p, now, f, top)
    }
    this.drawRound(state)
    if (debug) this.drawDebug(state, now)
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
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += 0.3 * f
      p.rot += 0.15 * f
      ctx.globalAlpha = Math.min(1, p.life / 20)
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillStyle = p.color
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  /**
   * One card per player just above the round number: shape and name (with friends), hearts
   * and the right moves. Leave the top row for the move.
   */
  private drawCards(state: SimonState, now: number): void {
    const players = state.players
    if (players.length === 0) return
    const ctx = this.ctx
    const hearts = state.tuning.loseHearts ? LIVES : 0
    const heart = CARD_HEART
    const pad = heart * 0.35
    const h = heart * 1.4
    const gap = 12
    ctx.font = CARD_FONT
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    const widths = players.map((p) => {
      const nameW = state.solo ? 0 : heart * 0.8 + ctx.measureText(playerName(p.slot)).width + pad
      const right = Math.max(heart, ctx.measureText(p.lives === 0 ? t('out') : String(state.solo ? p.streak : p.score)).width)
      return pad * 3 + nameW + hearts * heart * 1.02 + (state.solo ? heart : 0) + right
    })
    const total = widths.reduce((sum, w) => sum + w + gap, -gap)
    const hud = beginHud(ctx, this.view)
    const scale = Math.min(1, (hud.width - 24) / total)
    const left = (hud.width - total * scale) / 2
    const y = hud.height - 64 / hud.scale - h * scale
    ctx.translate(left, y)
    ctx.scale(scale, scale)
    let x = 0
    players.forEach((p, i) => {
      const w = widths[i]
      const out = p.lives === 0
      ctx.globalAlpha = state.present(p, now) ? 1 : 0.5
      ctx.beginPath()
      ctx.roundRect(x, 0, w, h, h / 2)
      ctx.fillStyle = out ? OUT_GREY : state.solo ? '#5B47D6' : PLAYER_COLORS[p.slot]
      ctx.fill()
      ctx.lineWidth = 4
      ctx.strokeStyle = INK
      ctx.stroke()
      let cx = x + pad
      if (!state.solo) {
        drawPlayerMark(ctx, p.slot, cx + heart * 0.35, h / 2, heart * 0.38, 'white', INK)
        cx += heart * 0.8
        drawOutlinedText(ctx, playerName(p.slot), cx, h / 2, 'white', 5)
        cx += ctx.measureText(playerName(p.slot)).width + pad
      }
      const alpha = ctx.globalAlpha
      for (let k = 0; k < hearts; k++) {
        ctx.globalAlpha = alpha * (k < p.lives ? 1 : 0.25)
        drawSprite(ctx, 'heart', cx + heart * 0.5 + k * heart * 1.02, h / 2, heart)
      }
      ctx.globalAlpha = alpha
      cx += hearts * heart * 1.02 + pad
      if (state.solo) {
        // Alone: the streak, with a star
        drawSprite(ctx, 'star', cx + heart * 0.45, h / 2, heart)
        cx += heart
      }
      drawOutlinedText(ctx, out ? t('out') : String(state.solo ? p.streak : p.score), cx, h / 2, 'white', 5)
      x += w + gap
    })
    ctx.globalAlpha = 1
    ctx.restore()
    ctx.textBaseline = 'alphabetic'
  }

  /**
   * Over each player: the name with friends, and over it a green tick, a soft "Oops!", "OUT",
   * or while the move runs a ring that fills while the player holds it.
   */
  private drawMarks(state: SimonState, p: Player, now: number, f: number, minY: number): void {
    const ctx = this.ctx
    const head = this.screen(p.head.x, p.head.y)
    let mark = this.marks.get(p)
    if (!mark) {
      mark = { ...head }
      this.marks.set(p, mark)
    }
    const k = Math.min(1, MARK_FOLLOW * f)
    mark.x += (head.x - mark.x) * k
    mark.y += (head.y - mark.y) * k
    const ts = textScale()
    const size = Math.max(34, Math.min(70, p.torso * this.rect.height * 0.5)) * ts
    const above = Math.min(head.y, mark.y) - size - (state.solo ? 0 : 30 * ts + 10)
    const start = above >= minY ? above : Math.max(minY, head.y + p.torso * this.rect.height)
    const y = start + size * 0.5
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const out = p.lives === 0

    // On a short screen the name is already on the score card immediately below.
    // Keep the shape inside the hold ring instead of drawing a second pill on the card.
    const compact = start + size + 4 + 30 * ts > this.height - this.view.safe.bottom - 64 - 60 * ts
    if (!state.solo && compact && !out && p.mark === 'none') {
      drawPlayerMark(ctx, p.slot, mark.x, y, size * 0.2, PLAYER_COLORS[p.slot], INK)
    } else if (!state.solo && !compact) {
      // A pill with the shape and the name, so the markers do not rely on color
      ctx.font = `800 ${Math.round(MARK_SIZE * ts)}px ${FONT_FAMILY}`
      const name = playerName(p.slot)
      const h = 30 * ts
      const markW = h * 0.7
      const w = ctx.measureText(name).width + 24 + markW
      const x = Math.max(8, Math.min(this.width - w - 8, mark.x - w / 2))
      const top = start + size + 4
      ctx.fillStyle = out ? OUT_GREY : PLAYER_COLORS[p.slot]
      ctx.beginPath()
      ctx.roundRect(x, top, w, h, h / 2)
      ctx.fill()
      drawPlayerMark(ctx, p.slot, x + 12 + markW * 0.4, top + h / 2, h * 0.3, 'white', INK)
      drawOutlinedText(ctx, name, x + (w + markW) / 2, top + h / 2 + 1, 'white', 5)
    }

    const grow = Math.min(1, (now - p.markAt) / 300)
    const pop = calm() ? 1 : Math.max(0, easeOutBack(grow))
    if (out && p.mark === 'none') {
      ctx.font = `900 ${Math.round(size * 0.55)}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, t('out'), mark.x, y, OUT_GREY, 8)
    } else if (p.mark === 'right') {
      ctx.save()
      ctx.translate(mark.x, y)
      ctx.scale(pop, pop)
      drawTick(ctx, size)
      ctx.restore()
    } else if (p.mark === 'wrong') {
      ctx.save()
      ctx.translate(mark.x, y)
      ctx.scale(pop, pop)
      ctx.rotate(-0.08)
      ctx.font = `900 ${Math.round(size * 0.55)}px ${FONT_FAMILY}`
      const w = ctx.measureText(t('oops')).width + size * 0.6
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.beginPath()
      ctx.roundRect(-w / 2, -size * 0.42, w, size * 0.84, size * 0.42)
      ctx.fill()
      ctx.lineWidth = 4
      ctx.strokeStyle = OOPS
      ctx.stroke()
      drawOutlinedText(ctx, t('oops'), 0, 2, OOPS, 6)
      ctx.restore()
    } else if (state.phase === 'move' && state.playing(p) && state.simon) {
      // The hold ring: fills while the player holds the move
      const need = MOVES[state.move].holdMs * state.tuning.holdScale
      const fill = need > 0 ? Math.min(1, p.held / need) : 0
      const r = size * 0.34
      ctx.lineWidth = Math.max(5, size * 0.12)
      ctx.strokeStyle = 'rgba(43, 45, 91, 0.45)'
      ctx.beginPath()
      ctx.arc(mark.x, y, r, 0, Math.PI * 2)
      ctx.stroke()
      if (fill > 0.02) {
        ctx.strokeStyle = GREEN
        ctx.beginPath()
        ctx.arc(mark.x, y, r, -Math.PI / 2, -Math.PI / 2 + fill * Math.PI * 2)
        ctx.stroke()
      }
    }
    ctx.textBaseline = 'alphabetic'
  }

  /** Stand in the space between players, behind their arms even if they reach across. */
  private drawCoach(state: SimonState, now: number, heads: Head[]): void {
    if (state.phase !== 'move' && state.phase !== 'result') return
    const gap = stageGap(heads, 8, this.width - 8)
    const group = heads.length > 2
    const figure = Math.min(this.height * (group ? 0.33 : 0.46), Math.max(gap.width, this.height * 0.24))
    const x = Math.max(figure / 2, Math.min(this.width - figure / 2, gap.x))
    const hop = FIGURES[state.move].hop && !calm() ? Math.abs(Math.sin(now / 200)) * figure * 0.15 : 0
    const floor = Math.min(this.height * (group ? 0.67 : 0.8), this.height - 118 - this.view.safe.bottom)
    layoutFigure(this.joints, FIGURE_ANGLES.get(state.move)!, figure, x, floor - hop)
    drawDancer(this.ctx, this.joints, figure, state.simon ? SIMON_SHIRT : TRICK_SHIRT)
  }

  /** The move, the time left and then how it went. Keep the coach bigger than the words. */
  private drawCall(state: SimonState, now: number, heads: Head[]): number {
    if (state.phase === 'wait') return 0
    const ctx = this.ctx
    const ts = textScale()
    const prefix = state.phase === 'move' && state.simon ? t('simonSays').toUpperCase() + ' ' : ''
    const faster = state.phase === 'result' && state.round % SPEED_EVERY === 0 && state.round < ROUNDS
    const stacked = prefix !== '' && this.width < 600
    const { x: cx, width: textWidth, top, size } = callRow(this.view, heads, now - state.phaseStart,
      Math.min(this.height * 0.1, 54) * ts, Math.min(this.height * 0.065, 36) * ts, stacked ? 2.3 : faster ? 2 : 1.3)
    const y = top + size * (stacked ? 1.62 : 0.62)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (state.phase === 'move') {
      const grow = calm() ? 1 : Math.max(0, easeOutBack(Math.min(1, (now - state.phaseStart) / 300)))
      const move = t(`move.${state.move}`)
      ctx.save()
      ctx.translate(cx, y)
      ctx.scale(grow, grow)
      fitFont(ctx, stacked ? move : prefix + move, size, textWidth / 1.1)
      if (prefix) drawOutlinedText(ctx, prefix, stacked ? 0 : -ctx.measureText(move).width / 2, stacked ? -size : 0, YELLOW, 7)
      drawOutlinedText(ctx, move, stacked ? 0 : ctx.measureText(prefix).width / 2, 0, 'white', 7)
      ctx.restore()
      // The bar of the time left
      const left = Math.max(0, Math.min(1, (state.phaseEnd - now) / (state.phaseEnd - state.phaseStart)))
      const barW = Math.min(textWidth * 0.7, 420)
      const bx = cx - barW / 2
      const by = y + size * 0.65
      ctx.fillStyle = 'rgba(43, 45, 91, 0.6)'
      ctx.beginPath()
      ctx.roundRect(bx - 3, by - 3, barW + 6, 15, 8)
      ctx.fill()
      ctx.fillStyle = state.simon ? YELLOW : '#B8C2D8'
      ctx.beginPath()
      ctx.roundRect(bx, by, Math.max(9, barW * left), 9, 5)
      ctx.fill()
    } else {
      const line = resultLine(state)
      if (line) {
        const grow = calm() ? 1 : Math.max(0, easeOutBack(Math.min(1, (now - state.phaseStart) / 300)))
        ctx.save()
        ctx.translate(cx, y)
        ctx.scale(grow, grow)
        fitFont(ctx, line, size, textWidth)
        drawOutlinedText(ctx, line, 0, 0, state.lastWrong.length > 0 ? OOPS : GREEN, 10)
        ctx.restore()
      }
      if (faster) {
        ctx.font = `900 ${Math.round(size * 0.7)}px ${FONT_FAMILY}`
        drawOutlinedText(ctx, t('faster').toUpperCase(), cx, y + size, YELLOW, 8)
      }
    }
    ctx.textBaseline = 'alphabetic'
    return y + size * (faster ? 1.5 : 0.65) + 15
  }

  /** "Move 3 of 20" at the bottom, between the Back and the sound buttons. */
  private drawRound(state: SimonState): void {
    if (state.phase === 'wait') return
    const ctx = this.ctx
    ctx.font = `800 ${Math.round(26 * textScale())}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const n = Math.min(ROUNDS, state.round + (state.phase === 'move' ? 1 : 0))
    drawOutlinedText(ctx, t('round', { n: Math.max(1, n), total: ROUNDS }), this.width / 2, this.height - 42 - this.view.safe.bottom, 'white', 6)
    ctx.textBaseline = 'alphabetic'
  }

  /** D key: each player's box, hold time and baseline, to tune the checks on a real camera. */
  private drawDebug(state: SimonState, now: number): void {
    const ctx = this.ctx
    ctx.font = `700 18px ${FONT_FAMILY}`
    ctx.textAlign = 'left'
    for (const p of state.players) {
      if (!state.present(p, now)) continue
      const a = this.screen(p.box.left, p.box.top)
      const b = this.screen(p.box.right, p.box.bottom)
      ctx.strokeStyle = p.mark === 'right' ? GREEN : 'white'
      ctx.lineWidth = 2
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y)
      ctx.fillStyle = 'white'
      // i18n-ignore
      ctx.fillText(`id ${p.id} held ${Math.round(p.held)} base ${p.base.valid ? p.base.hipY.toFixed(3) : '-'}`, a.x, b.y + 20)
    }
  }
}

/** The line after a move: everyone right, a trick that caught someone, good listening, or nothing. */
export function resultLine(state: SimonState): string | null {
  const { lastRight, lastWrong, simon } = state
  if (!simon) return lastWrong.length > 0 ? t('didntSay') : lastRight.length > 0 ? t('goodListening') : null
  if (lastWrong.length > 0) return state.solo ? t('missed') : null
  if (lastRight.length === 0) return null
  return t(state.solo ? 'gotIt' : 'everyoneGotIt')
}

/** Sets a bold font of `size`, smaller when `text` would be wider than `width`. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, size: number, width: number): void {
  ctx.font = `900 ${size}px ${FONT_FAMILY}`
  const w = ctx.measureText(text).width
  if (w > width) ctx.font = `900 ${Math.floor((size * width) / w)}px ${FONT_FAMILY}`
}

/** A green disc with a white tick, `size` across, around (0, 0). */
function drawTick(ctx: CanvasRenderingContext2D, size: number): void {
  const r = size * 0.42
  ctx.fillStyle = GREEN
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = Math.max(3, size * 0.07)
  ctx.strokeStyle = INK
  ctx.stroke()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = size * 0.11
  ctx.strokeStyle = 'white'
  ctx.beginPath()
  ctx.moveTo(-r * 0.45, r * 0.02)
  ctx.lineTo(-r * 0.1, r * 0.35)
  ctx.lineTo(r * 0.5, -r * 0.35)
  ctx.stroke()
}

/** A party stage in code, for while the picture loads or when it cannot load. */
function paintStage(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const wall = ctx.createLinearGradient(0, 0, 0, height)
  wall.addColorStop(0, '#2A1B6B')
  wall.addColorStop(0.65, '#5B3DB0')
  wall.addColorStop(1, '#3A2380')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, width, height)
  // Big soft dots, like stage lights
  for (let i = 0; i < 7; i++) {
    const x = ((i + 0.5) / 7) * width
    const y = height * (0.12 + (i % 2) * 0.08)
    const g = ctx.createRadialGradient(x, y, 0, x, y, height * 0.18)
    g.addColorStop(0, `${CONFETTI[i]}66`)
    g.addColorStop(1, 'transparent')
    ctx.fillStyle = g
    ctx.fillRect(x - height * 0.18, y - height * 0.18, height * 0.36, height * 0.36)
  }
}
