import { playClock } from '../../game/playClock'
import { coverRect, type BodyLayers, type Rect } from '../../renderer/body'
import { drawPlayer } from '../../renderer/player'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { Scene } from '../../game/art'
import { BACK_BOTTOM, BACK_RIGHT, beginHud, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, NO_INSETS, Shake, type Viewport } from '../../renderer/canvas'
import { calm, flashAlpha, particles, textScale } from '../../game/access'
import { drawPlayerMark, PLAYER_COLORS } from '../../renderer/playerMarks'
import { drawSprite } from '../../renderer/sprites'
import { LAZY_MS, LIVES, ROUNDS, type FreezeState, type Player } from './FreezeState'
import { playerName } from '../../i18n'
import { t } from './text'

export const COLORS = PLAYER_COLORS
/**
 * The names the voice says. Purple and Yellow (Party mode, players 5 and 6) have no recorded
 * lines: the voice says a line without the name for them (index.ts).
 */
export const NAMES = ['Blue', 'Pink', 'Green', 'Orange'] as const
const DEEP = ['#2569C9', '#D9407F', '#1E9E68', '#D9760B', '#4A2BB0', '#A89C10'] as const
const RAINBOW = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF', '#FF7EB6']
const ICE = '#A8ECFF'
const RED = '#FF4D4D'
const OUT_GREY = '#8A8FA8'

const MARGIN = 20
const MAX_PARTICLES = 260
const MAX_POPUPS = 8
/** How fast the name markers follow the heads, per 60 Hz frame. */
const MARK_FOLLOW = 0.35
/** Size of the hearts on the player cards, and the card and marker text. */
const CARD_HEART = 30
const CARD_FONT = `800 24px ${FONT_FAMILY}`
/** The player cards go right of the Back button while they keep this share of their size; smaller, they go below it. */
const MIN_RIGHT_OF_BACK = 0.7
/** Size of the name markers over the heads, before "Bigger text". */
const MARK_SIZE = 20

type ParticleKind = 'confetti' | 'flake' | 'spark'

interface Particle {
  active: boolean
  kind: ParticleKind
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  vr: number
  size: number
  color: string
  life: number
  max: number
}

interface Popup {
  active: boolean
  x: number
  y: number
  text: string
  color: string
  start: number
}

function easeOutBack(k: number): number {
  const c = 1.7
  const t = k - 1
  return 1 + (c + 1) * t * t * t + c * t * t
}

/** Draws the disco stage, the players, the freeze frost, the player cards and the banners. */
export class FreezeRenderer {
  private width = 0
  private height = 0
  /** The ice palace, a little darker so the icy glow of a frozen player shows on it. */
  private readonly scene = new Scene('freeze-palace', 'freeze-palace-portrait', { wash: 'rgba(30, 40, 100, 0.22)' })
  private view: Viewport = { width: 0, height: 0, dpr: 1, safe: NO_INSETS }
  private frost: HTMLCanvasElement | null = null
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly particles: Particle[] = []
  private readonly popups: Popup[] = []
  /** Eased name marker position per player, on screen. */
  private readonly marks = new Map<Player, { x: number; y: number }>()
  private readonly cardWidths: number[] = []
  /** Eased 0-1 amounts of the dance lights and the freeze frost. */
  private lights = 0
  private frostAmount = 0
  private flashStart = -Infinity
  private lastBeat = -1
  private rect: Rect = { x: 0, y: 0, width: 0, height: 0 }

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, kind: 'spark', x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, size: 0, color: '', life: 0, max: 1 })
    }
    for (let i = 0; i < MAX_POPUPS; i++) {
      this.popups.push({ active: false, x: 0, y: 0, text: '', color: '', start: 0 })
    }
  }

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.scene.setLayer(view, (ctx, width, height) => {
      if (!this.scene.paint(ctx, 0, 0, width, height)) paintStage(ctx, width, height)
    }, { margin: MARGIN, opaque: true })
    this.frost = createLayer(view, paintFrost)
  }

  // ------------------------------------------------------------------ effects

  shakeScreen(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  flash(): void {
    this.flashStart = playClock.now()
  }

  /** A burst on a player's chest: ice flakes for a held freeze, red sparks for a move. */
  burst(player: Player, kind: 'ice' | 'caught'): void {
    const { x, y } = this.screen(player.chest.x, player.chest.y)
    const count = particles(kind === 'ice' ? 16 : 26)
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const v = kind === 'ice' ? 2 + Math.random() * 5 : 4 + Math.random() * 8
      this.emit(kind === 'ice' ? 'flake' : 'spark', x, y, Math.cos(a) * v, Math.sin(a) * v - 2,
        kind === 'ice' ? 22 + Math.random() * 18 : 8 + Math.random() * 8, kind === 'ice' ? ICE : i % 2 ? RED : '#FFD23F')
    }
  }

  /** Points that rise from a player's chest and fade. */
  popup(player: Player, text: string, color: string): void {
    const p = this.popups.find((p) => !p.active)
    if (!p) return
    const { x, y } = this.screen(player.chest.x, player.chest.y)
    p.active = true
    p.x = x
    p.y = y - 40
    p.text = text
    p.color = color
    p.start = playClock.now()
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    for (const p of this.popups) p.active = false
    this.marks.clear()
    this.flashStart = -Infinity
    this.lights = 0
    this.frostAmount = 0
  }

  private emit(kind: ParticleKind, x: number, y: number, vx: number, vy: number, size: number, color: string): void {
    const p = this.particles.find((p) => !p.active)
    if (!p) return
    p.active = true
    p.kind = kind
    p.x = x
    p.y = y
    p.vx = vx
    p.vy = vy
    p.rot = Math.random() * Math.PI
    p.vr = (Math.random() - 0.5) * 0.3
    p.size = size
    p.color = color
    p.life = p.max = 50 + Math.random() * 30
  }

  /** View coordinates (like landmarks) to screen pixels. */
  private screen(x: number, y: number): { x: number; y: number } {
    const r = this.rect
    return { x: r.x + x * r.width, y: r.y + y * r.height }
  }

  // ------------------------------------------------------------------ frame

  /** `beat`: beats since the music started, or -1 while it is silent. */
  render(state: FreezeState, now: number, beat: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    const { width, height } = this
    this.rect = coverRect(width, height, this.cameraAspect())
    const { phase } = state
    const dancing = phase === 'dance'
    const frozen = phase === 'freeze' || phase === 'result'

    this.lights += ((dancing || phase === 'wait' ? 1 : 0) - this.lights) * Math.min(1, 0.15 * f)
    this.frostAmount += ((phase === 'freeze' ? 1 : phase === 'result' ? 0.5 : 0) - this.frostAmount) * Math.min(1, 0.2 * f)
    const beatIndex = beat >= 0 ? Math.floor(beat) : 0
    const beatPulse = beat >= 0 ? Math.pow(1 - (beat % 1), 2) : 0
    if (beat >= 0 && beatIndex !== this.lastBeat) this.onBeat(state, now)
    this.lastBeat = beat >= 0 ? beatIndex : -1

    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    const background = this.scene.layer
    if (background) drawLayer(ctx, background, -MARGIN, -MARGIN)
    if (this.lights > 0.02) this.drawLights(now, beatPulse)

    // The players: a rainbow glow on the beat while dancing, icy while frozen
    const r = this.rect
    const glow = frozen ? ICE : RAINBOW[beatIndex % RAINBOW.length]
    drawGroundedPlayer(ctx, this.body, r.x + r.width / 2, r.y, r.height, glow, { light: '#95DEFF', floor: 'standing' })
    // Who moved glows red: their part of the picture again, with a red glow
    if (frozen) {
      for (const p of state.players) {
        if (!p.caught || !state.present(p, now)) continue
        const a = this.screen(p.box.left, p.box.top)
        const b = this.screen(p.box.right, p.box.bottom)
        const pad = p.torso * r.height * 0.6
        ctx.save()
        ctx.beginPath()
        ctx.rect(a.x - pad, a.y - pad, b.x - a.x + pad * 2, b.y - a.y + pad * 2)
        ctx.clip()
        drawPlayer(ctx, this.body, r.x + r.width / 2, r.y, r.height, RED, { light: '#95DEFF' })
        ctx.restore()
      }
    }
    this.drawParticles(f)
    ctx.restore()

    if (this.frost && this.frostAmount > 0.02) {
      ctx.globalAlpha = this.frostAmount
      drawLayer(ctx, this.frost, 0, 0)
      ctx.globalAlpha = 1
    }
    this.drawFlash(now)
    const rowBottom = this.drawCards(state, now)
    for (const p of state.players) {
      if (state.present(p, now)) this.drawMarks(state, p, now, f, rowBottom)
    }
    if (debug) this.drawDebug(state, now)
    this.drawBanner(state, now, beatIndex, beatPulse, rowBottom)
    this.drawRound(state)
    this.drawPopups(now)
  }

  /** On each beat, confetti flies from the hands of everyone who dances. */
  private onBeat(state: FreezeState, now: number): void {
    if (state.phase !== 'dance') return
    for (const p of state.players) {
      if (!state.present(p, now) || p.lazyMs > 300) continue
      for (const side of [p.box.left, p.box.right]) {
        const { x, y } = this.screen(side, p.box.top + (p.box.bottom - p.box.top) * 0.25)
        for (let i = 0, n = particles(2); i < n; i++) {
          this.emit('confetti', x, y, (Math.random() - 0.5) * 8, -4 - Math.random() * 5, 9 + Math.random() * 6,
            RAINBOW[Math.floor(Math.random() * RAINBOW.length)])
        }
      }
    }
  }

  /** Three colored spotlights sweep over the stage, brighter on the beat. */
  private drawLights(now: number, pulse: number): void {
    const ctx = this.ctx
    const { width, height } = this
    const colors = ['255, 126, 182', '79, 216, 255', '255, 210, 63']
    for (let i = 0; i < 3; i++) {
      const x = width * (0.2 + i * 0.3)
      const angle = Math.sin(now / 1100 + i * 2.1) * 0.45
      const reach = height * 1.15
      const spread = 0.16
      ctx.fillStyle = `rgba(${colors[i]}, ${(0.1 + pulse * 0.12) * this.lights})`
      ctx.beginPath()
      ctx.moveTo(x, -10)
      ctx.lineTo(x + Math.sin(angle - spread) * reach, Math.cos(angle - spread) * reach)
      ctx.lineTo(x + Math.sin(angle + spread) * reach, Math.cos(angle + spread) * reach)
      ctx.closePath()
      ctx.fill()
    }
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
      p.vy += (p.kind === 'flake' ? 0.08 : 0.3) * f
      p.vx *= Math.pow(0.98, f)
      p.rot += p.vr * f
      ctx.globalAlpha = Math.min(1, p.life / 20)
      if (p.kind === 'flake') {
        drawSprite(ctx, 'snowflake', p.x, p.y, p.size, p.rot)
      } else if (p.kind === 'confetti') {
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        ctx.restore()
      } else {
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  private drawFlash(now: number): void {
    const t = (now - this.flashStart) / 350
    if (t < 0 || t >= 1) return
    this.ctx.fillStyle = `rgba(225, 248, 255, ${flashAlpha(0.7 * (1 - t))})`
    this.ctx.fillRect(0, 0, this.width, this.height)
  }

  /**
   * One card per player in a row at the top: name, hearts and points in the player's color,
   * and during a freeze a shake meter that fills while the player moves. A narrow screen (a
   * phone held upright) has no room for big cards in one row: the cards go in more rows below
   * Back, as many as keep them biggest. Returns the bottom of the cards.
   */
  private drawCards(state: FreezeState, now: number): number {
    let top = 10
    const players = state.players
    if (players.length === 0) return top
    const ctx = this.ctx
    const heart = CARD_HEART
    const pad = heart * 0.35
    const h = heart * 1.4
    const gap = 12
    ctx.font = CARD_FONT
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    let total = -gap
    const widths = this.cardWidths
    widths.length = 0
    for (const p of players) {
      // Friends: the player's shape, then the name, so the cards do not rely on color
      const nameW = state.solo ? 0 : heart * 0.8 + ctx.measureText(playerName(p.slot)).width + pad
      const right = ctx.measureText(p.lives === 0 ? t('out') : String(p.score)).width
      const w = pad * 3 + nameW + LIVES * heart * 1.02 + Math.max(right, heart)
      widths.push(w)
      total += w + gap
    }
    const hud = beginHud(ctx, this.view)
    let perRow = players.length
    let scale = Math.min(1, (hud.width - 24) / total)
    let left = hud.width / 2 - (total * scale) / 2
    // Clear of the Back button: right of it while the cards stay big enough, else below it
    const backRight = BACK_RIGHT / hud.scale
    if (hud.compact) {
      // Fewer cards per row while that makes them bigger; the widest row sets the size
      top = BACK_BOTTOM / hud.scale + 6
      for (let n = players.length - 1; n >= 1; n--) {
        let widest = 0
        for (let from = 0; from < players.length; from += n) widest = Math.max(widest, rowWidth(widths, from, from + n, gap))
        const fit = Math.min(1, (hud.width - 24) / widest)
        if (fit > scale + 0.01) {
          scale = fit
          perRow = n
        }
      }
    } else if (left < backRight) {
      const room = hud.width - backRight - 12
      if (room / total >= MIN_RIGHT_OF_BACK) {
        scale = Math.min(1, room / total)
        left = backRight + (room - total * scale) / 2
      } else {
        top = BACK_BOTTOM / hud.scale + 6
      }
    }
    const judging = state.phase === 'freeze' && now >= state.judgeFrom
    // One row: the shake meter under the cards; more rows: the next row below it
    const rowH = h + 20
    const rows = Math.ceil(players.length / perRow)
    let x = 0
    players.forEach((p, i) => {
      if (i % perRow === 0) {
        if (i > 0) ctx.restore()
        if (hud.compact) left = hud.width / 2 - (rowWidth(widths, i, i + perRow, gap) * scale) / 2
        ctx.save()
        ctx.translate(left, top + (i / perRow) * rowH * scale)
        ctx.scale(scale, scale)
        x = 0
      }
      const w = widths[i]
      const out = p.lives === 0
      const caught = p.caught && (state.phase === 'freeze' || state.phase === 'result')
      // A caught card jumps for a moment; not with calm effects
      const jolt = caught && !calm() ? Math.max(0, 1 - (now - p.caughtAt) / 300) * Math.sin(now / 25) * 6 : 0
      ctx.globalAlpha = state.present(p, now) ? 1 : 0.5
      ctx.beginPath()
      ctx.roundRect(x + jolt, 0, w, h, h / 2)
      ctx.fillStyle = out ? OUT_GREY : COLORS[p.slot]
      ctx.fill()
      ctx.lineWidth = caught ? 6 : 4
      ctx.strokeStyle = caught ? RED : out ? '#5B6078' : DEEP[p.slot]
      ctx.stroke()
      let cx = x + jolt + pad
      if (!state.solo) {
        drawPlayerMark(ctx, p.slot, cx + heart * 0.35, h / 2, heart * 0.38, 'white', INK)
        cx += heart * 0.8
        drawOutlinedText(ctx, playerName(p.slot), cx, h / 2, 'white', 5)
        cx += ctx.measureText(playerName(p.slot)).width + pad
      }
      const alpha = ctx.globalAlpha
      for (let k = 0; k < LIVES; k++) {
        ctx.globalAlpha = alpha * (k < p.lives ? 1 : 0.25)
        drawSprite(ctx, 'heart', cx + heart * 0.5 + k * heart * 1.02, h / 2, heart)
      }
      ctx.globalAlpha = alpha
      drawOutlinedText(ctx, out ? t('out') : String(p.score), cx + LIVES * heart * 1.02 + pad, h / 2, 'white', 5)
      if (judging && !p.caught && !out && state.present(p, now)) {
        const barW = w * 0.8
        const bx = x + (w - barW) / 2
        ctx.fillStyle = 'rgba(43, 45, 91, 0.6)'
        ctx.beginPath()
        ctx.roundRect(bx, h + 5, barW, 10, 5)
        ctx.fill()
        if (p.wobble > 0.01) {
          ctx.fillStyle = p.wobble > 0.6 ? RED : '#FFD23F'
          ctx.beginPath()
          ctx.roundRect(bx, h + 5, Math.max(10, barW * p.wobble), 10, 5)
          ctx.fill()
        }
      }
      x += w + gap
    })
    ctx.restore()
    ctx.restore()
    ctx.textBaseline = 'alphabetic'
    return this.view.safe.top + (top + ((rows - 1) * rowH + h + 16) * scale) * hud.scale
  }

  /**
   * On each player: a name marker over the head when friends play, and "MOVED!" (a move
   * during the freeze) or "Dance!" (standing still while the music plays) on the chest.
   */
  private drawMarks(state: FreezeState, p: Player, now: number, f: number, minY: number): void {
    const ctx = this.ctx
    const head = this.screen(p.head.x, p.head.y)
    const chest = this.screen(p.chest.x, p.chest.y)
    const torsoPx = p.torso * this.rect.height
    const out = p.lives === 0
    let mark = this.marks.get(p)
    if (!mark) {
      mark = { ...head }
      this.marks.set(p, mark)
    }
    const k = Math.min(1, MARK_FOLLOW * f)
    mark.x += (head.x - mark.x) * k
    mark.y += (head.y - mark.y) * k
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    if (!state.solo) {
      // A pill with the name and a little point down to the head, kept under the cards
      // with the player's shape before the name, so the markers do not rely on color
      const ts = textScale()
      ctx.font = `800 ${Math.round(MARK_SIZE * ts)}px ${FONT_FAMILY}`
      const name = playerName(p.slot)
      const h = 30 * ts
      const markW = h * 0.7
      const w = ctx.measureText(name).width + 24 + markW
      const x = Math.max(8, Math.min(this.width - w - 8, mark.x - w / 2))
      const y = Math.max(minY, mark.y - h - 10)
      ctx.fillStyle = out ? OUT_GREY : COLORS[p.slot]
      ctx.beginPath()
      ctx.roundRect(x, y, w, h, h / 2)
      ctx.moveTo(x + w / 2 - 8, y + h - 1)
      ctx.lineTo(x + w / 2, y + h + 9)
      ctx.lineTo(x + w / 2 + 8, y + h - 1)
      ctx.fill()
      drawPlayerMark(ctx, p.slot, x + 12 + markW * 0.4, y + h / 2, h * 0.3, 'white', INK)
      drawOutlinedText(ctx, name, x + (w + markW) / 2, y + h / 2 + 1, 'white', 5)
    }

    if ((state.phase === 'freeze' || state.phase === 'result') && p.caught) {
      // "MOVED!" stamps down on the player who moved
      const grow = Math.min(1, (now - p.caughtAt) / 350)
      const scale = Math.max(0, easeOutBack(grow)) * (1 + (1 - grow) * 0.6)
      const size = Math.round(Math.max(34, Math.min(80, torsoPx * 0.55)))
      ctx.save()
      ctx.translate(chest.x, chest.y)
      ctx.rotate(-0.12)
      ctx.scale(scale, scale)
      ctx.font = `900 ${size}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, t('moved').toUpperCase(), 0, 0, RED, 10)
      ctx.restore()
    } else if (state.phase === 'dance' && p.lazyMs >= LAZY_MS && !out) {
      // Standing still while the music plays: a wiggling reminder
      const size = Math.round(Math.max(28, Math.min(60, torsoPx * 0.42)))
      ctx.save()
      ctx.translate(chest.x, chest.y)
      ctx.rotate(Math.sin(now / 110) * 0.15)
      ctx.font = `900 ${size}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, t('dance'), 0, 0, '#FFD23F', 8)
      ctx.restore()
    }
    ctx.textBaseline = 'alphabetic'
  }

  /** Under the cards: "DANCE!" on the beat, "FREEZE!" with the time left, or who moved. */
  private drawBanner(state: FreezeState, now: number, beatIndex: number, pulse: number, top: number): void {
    const ctx = this.ctx
    const { width } = this
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (state.phase === 'dance') {
      const size = Math.round(Math.min(width * 0.09, 84))
      const y = top + size * 0.55
      ctx.font = `900 ${size}px ${FONT_FAMILY}`
      const text = t('dance').toUpperCase()
      const total = ctx.measureText(text).width
      let x = width / 2 - total / 2
      ctx.textAlign = 'left'
      for (let i = 0; i < text.length; i++) {
        const letter = text[i]
        const lw = ctx.measureText(letter).width
        // Each letter hops on its own beat
        const hop = (beatIndex + i) % 2 === 0 ? pulse * size * 0.18 : 0
        drawOutlinedText(ctx, letter, x, y - hop, RAINBOW[(i + beatIndex) % RAINBOW.length], 10)
        x += lw
      }
    } else if (state.phase === 'freeze') {
      const grow = Math.min(1, (now - state.phaseStart) / 300)
      const scale = Math.max(0, easeOutBack(grow))
      const size = Math.round(Math.min(width * 0.12, 110))
      const y = top + size * 0.55
      ctx.save()
      ctx.translate(width / 2, y)
      ctx.scale(scale, scale)
      ctx.font = `900 ${size}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, t('freeze').toUpperCase(), 0, 0, '#E3F9FF', 12)
      ctx.restore()
      // The ice bar melts away as the freeze runs out
      const left = Math.max(0, Math.min(1, (state.phaseEnd - now) / (state.phaseEnd - state.judgeFrom)))
      const barW = Math.min(width * 0.4, 420)
      const bx = width / 2 - barW / 2
      const by = y + size * 0.6
      ctx.fillStyle = 'rgba(43, 45, 91, 0.6)'
      ctx.beginPath()
      ctx.roundRect(bx - 4, by - 4, barW + 8, 26, 13)
      ctx.fill()
      ctx.fillStyle = ICE
      ctx.beginPath()
      ctx.roundRect(bx, by, Math.max(18, barW * left), 18, 9)
      ctx.fill()
    } else if (state.phase === 'result' || state.phase === 'over') {
      let size = Math.round(Math.min(width * 0.075, 70) * textScale())
      const y = top + size * 0.6
      ctx.font = `900 ${size}px ${FONT_FAMILY}`
      // A long line ("Blue and Pink moved!") shrinks to fit the screen
      const lineWidth = ctx.measureText(resultLine(state)).width
      if (lineWidth > width - 32) {
        size = Math.floor(size * (width - 32) / lineWidth)
        ctx.font = `900 ${size}px ${FONT_FAMILY}`
      }
      const t = Math.min(1, (now - state.phaseStart) / 300)
      ctx.save()
      ctx.translate(width / 2, y)
      const scale = Math.max(0, easeOutBack(t))
      ctx.scale(scale, scale)
      drawOutlinedText(ctx, resultLine(state), 0, 0, state.lastCaught.length > 0 ? '#FF9A9A' : ICE, 10)
      ctx.restore()
    }
    ctx.textBaseline = 'alphabetic'
  }

  /** "Round 3 of 10" at the bottom, between the Back and the sound buttons. */
  private drawRound(state: FreezeState): void {
    if (state.phase === 'wait') return
    const ctx = this.ctx
    ctx.font = `800 ${Math.round(26 * textScale())}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const round = Math.min(ROUNDS, state.round + (state.phase === 'dance' || state.phase === 'freeze' ? 1 : 0))
    drawOutlinedText(ctx, t('round', { n: Math.max(1, round), total: ROUNDS }), this.width / 2, this.height - 42 - this.view.safe.bottom, 'white', 6)
    ctx.textBaseline = 'alphabetic'
  }

  private drawPopups(now: number): void {
    const ctx = this.ctx
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 ${Math.round(48 * textScale())}px ${FONT_FAMILY}`
    for (const p of this.popups) {
      if (!p.active) continue
      const t = (now - p.start) / 1100
      if (t >= 1) {
        p.active = false
        continue
      }
      ctx.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3
      drawOutlinedText(ctx, p.text, p.x, p.y - t * 60, p.color, 8)
    }
    ctx.globalAlpha = 1
    ctx.textBaseline = 'alphabetic'
  }

  /** D key: each player's box, motion and wobble, to tune the thresholds on a real camera. */
  private drawDebug(state: FreezeState, now: number): void {
    const ctx = this.ctx
    ctx.font = `700 18px ${FONT_FAMILY}`
    ctx.textAlign = 'left'
    for (const p of state.players) {
      if (!state.present(p, now)) continue
      const a = this.screen(p.box.left, p.box.top)
      const b = this.screen(p.box.right, p.box.bottom)
      ctx.strokeStyle = p.motion > state.tuning.stillMotion ? RED : '#3DDC97'
      ctx.lineWidth = 2
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y)
      ctx.fillStyle = 'white'
      // i18n-ignore
      ctx.fillText(`id ${p.id} motion ${p.motion.toFixed(2)} wobble ${p.wobble.toFixed(2)}`, a.x, b.y + 20)
    }
  }
}

/** The banner after a freeze: who moved, or praise when nobody did. */
export function resultLine(state: FreezeState): string {
  const caught = state.lastCaught
  if (caught.length === 0) return t(state.solo ? 'greatFreeze' : 'everyoneFroze')
  if (state.solo) return t('youMoved')
  const names = caught.map((p) => playerName(p.slot))
  if (names.length === 1) return t('nameMoved', { name: names[0] })
  return t('namesMoved', { names: names.slice(0, -1).join(', '), last: names[names.length - 1] })
}

/** A disco stage: dark purple wall with string lights, a glowing tiled floor. */
function paintStage(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const horizon = height * 0.66
  const wall = ctx.createLinearGradient(0, 0, 0, horizon)
  wall.addColorStop(0, '#1E1247')
  wall.addColorStop(1, '#432486')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, width, horizon)
  const floor = ctx.createLinearGradient(0, horizon, 0, height)
  floor.addColorStop(0, '#5B2D96')
  floor.addColorStop(1, '#25124D')
  ctx.fillStyle = floor
  ctx.fillRect(0, horizon, width, height - horizon)

  // Floor tiles in perspective, toward a point above the middle
  const vx = width / 2
  const vy = horizon - height * 0.5
  const rows = 6
  const cols = 14
  const tile = ['rgba(255, 126, 182, 0.28)', 'rgba(79, 216, 255, 0.24)', 'rgba(255, 210, 63, 0.22)']
  const rowY = (k: number) => horizon + (height - horizon) * Math.pow(k / rows, 1.6)
  const colX = (c: number, y: number) => {
    const bottomX = (c / cols) * width * 2.2 - width * 0.6
    return vx + (bottomX - vx) * ((y - vy) / (height - vy))
  }
  for (let k = 0; k < rows; k++) {
    const y0 = rowY(k)
    const y1 = rowY(k + 1)
    for (let c = 0; c < cols; c++) {
      if ((k + c) % 2 === 1) continue
      ctx.fillStyle = tile[(k + c) % tile.length]
      ctx.beginPath()
      ctx.moveTo(colX(c, y0), y0)
      ctx.lineTo(colX(c + 1, y0), y0)
      ctx.lineTo(colX(c + 1, y1), y1)
      ctx.lineTo(colX(c, y1), y1)
      ctx.closePath()
      ctx.fill()
    }
  }

  // Two strings of party lights along the wall
  for (let s = 0; s < 2; s++) {
    const top = height * (0.07 + s * 0.1)
    const sag = height * 0.05
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let x = 0; x <= width; x += 8) {
      const y = top + Math.sin((x / width) * Math.PI * 3 + s) * sag * 0.5 + sag * 0.5
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
    const count = Math.round(width / 46)
    for (let i = 0; i <= count; i++) {
      const x = (i / count) * width
      const y = top + Math.sin((x / width) * Math.PI * 3 + s) * sag * 0.5 + sag * 0.5 + 6
      const color = RAINBOW[(i + s * 3) % RAINBOW.length]
      const g = ctx.createRadialGradient(x, y, 0, x, y, 16)
      g.addColorStop(0, color)
      g.addColorStop(1, 'transparent')
      ctx.fillStyle = g
      ctx.fillRect(x - 16, y - 16, 32, 32)
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/** Icy edges and snowflakes in the corners, faded in while everyone freezes. */
function paintFrost(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const r = Math.hypot(width, height) / 2
  const g = ctx.createRadialGradient(width / 2, height / 2, r * 0.45, width / 2, height / 2, r)
  g.addColorStop(0, 'rgba(168, 236, 255, 0)')
  g.addColorStop(0.7, 'rgba(168, 236, 255, 0.35)')
  g.addColorStop(1, 'rgba(235, 251, 255, 0.85)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = `rgba(168, 236, 255, 0.12)`
  ctx.fillRect(0, 0, width, height)
  const size = Math.min(width, height) * 0.16
  const corners: [number, number, number][] = [
    [size * 0.55, size * 0.75, 0.2], [width - size * 0.55, size * 0.55, -0.3],
    [size * 0.5, height - size * 0.5, 0.5], [width - size * 0.6, height - size * 0.6, 0.1]
  ]
  for (const [x, y, rot] of corners) drawSprite(ctx, 'snowflake', x, y, size, rot)
  // Corner flakes are big; smaller ones scatter along the edges
  for (let i = 0; i < 10; i++) {
    const t = (i * 0.618) % 1
    const edge = i % 4
    const x = edge === 0 ? t * width : edge === 1 ? width - 18 : edge === 2 ? t * width : 18
    const y = edge === 0 ? 18 : edge === 1 ? t * height : edge === 2 ? height - 18 : t * height
    drawSprite(ctx, 'snowflake', x, y, size * 0.35, i)
  }
}

/** Width of the cards `from` up to `to` (not included, cut at the last card) in one row, with their gaps. */
function rowWidth(widths: readonly number[], from: number, to: number, gap: number): number {
  let width = -gap
  for (let i = from; i < Math.min(to, widths.length); i++) width += widths[i] + gap
  return width
}
