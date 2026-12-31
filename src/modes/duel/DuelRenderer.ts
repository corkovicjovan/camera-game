import { coverRect, type BodyLayers } from '../../renderer/body'
import { clipReach, playerLayers, sideSlot } from '../../renderer/playerLayers'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { drawPlayerMark } from '../../renderer/playerMarks'
import { calm, particles, textScale } from '../../game/access'
import { Scene } from '../../game/art'
import { BACK_BOTTOM, BACK_RIGHT, beginHud, createGlow, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, NO_INSETS, Shake, type Viewport } from '../../renderer/canvas'
import { drawHills, drawSprite, type SpriteName } from '../../renderer/sprites'
import { FINAL_MS, type Balloon, type DuelState } from './DuelState'
import { playerName } from '../../i18n'
import { t } from './text'

export const BLUE = '#4FA3FF'
export const PINK = '#FF7EB6'
export const COLORS = [BLUE, PINK] as const
const DEEP = ['#2569C9', '#D9407F'] as const
export const NAMES = ['Blue', 'Pink'] as const
const ICE = '#8FE3FF'
const GOLD = '#FFC93C'
const RAINBOW = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF', '#FF7EB6']
// No purple: it looks too much like pink and like the spiky balloon
const NEUTRAL_SPRITES: SpriteName[] = ['balloon-green', 'balloon-orange']
const NEUTRAL_COLORS = ['#3DDC97', '#FF8A1C']
const OWN_SPRITES: SpriteName[] = ['balloon-blue', 'balloon-pink']

/** Balloon sprites: the round body is 2/3 of the sprite wide and sits a bit above its center. */
const SPRITE_PER_RADIUS = 3
const BODY_OFFSET = 0.04
const KNOT_OFFSET = 0.44

const MAX_PARTICLES = 320
const MAX_RINGS = 16
const MAX_POPUPS = 16

// The HUD fonts: beginHud already makes them bigger with "Bigger text"
const SCORE_FONT = `800 34px ${FONT_FAMILY}`
const TIMER_FONT = `800 44px ${FONT_FAMILY}`
const LABEL_FONT = `800 22px ${FONT_FAMILY}`

/** A font for popups and banners outside the HUD, bigger with "Bigger text". */
function font(px: number): string {
  return `800 ${Math.round(px * textScale())}px ${FONT_FAMILY}`
}
const POPUP_PX = 40
const BANNER_PX = 54
const SMALL_BANNER_PX = 30

/** Shapes of particles. */
const SHARD = 0
const CONFETTI = 1
const SPARKLE = 2

interface Particle {
  active: boolean
  shape: number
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

interface Ring {
  active: boolean
  x: number
  y: number
  r: number
  color: string
  start: number
}

interface Popup {
  active: boolean
  x: number
  y: number
  text: string
  color: string
  size: number
  start: number
}

interface Banner {
  text: string
  color: string
  start: number
  duration: number
}

const POINT_TEXT: Record<number, string> = { 1: '+1', 2: '+2', 5: '+5' }

export function balloonColor(b: Balloon): string {
  switch (b.kind) {
    case 'own': return COLORS[b.side]
    case 'neutral': return NEUTRAL_COLORS[b.variant]
    case 'gold': return GOLD
    case 'ice': return ICE
    case 'spiky': return '#6E4FA8'
  }
}

function balloonSprite(b: Balloon): SpriteName {
  switch (b.kind) {
    case 'own': return OWN_SPRITES[b.side]
    case 'neutral': return NEUTRAL_SPRITES[b.variant]
    case 'gold': return 'balloon-gold'
    case 'ice': return 'balloon-ice'
    case 'spiky': return 'balloon-spiky'
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

export class DuelRenderer {
  private width = 0
  private height = 0
  /** The fair picture, a little lighter so the blue and pink balloons stand out on it. */
  private readonly scene = new Scene('duel-fair', null, { wash: 'rgba(255, 248, 234, 0.25)' })
  private view: Viewport = { width: 0, height: 0, dpr: 1, safe: NO_INSETS }
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly handGlows = [createGlow('rgba(79, 163, 255, 0.85)'), createGlow('rgba(255, 126, 182, 0.85)')]
  private readonly iceGlow = createGlow('rgba(143, 227, 255, 0.9)')
  private readonly grayGlow = createGlow('rgba(200, 200, 215, 0.8)')
  private readonly goldGlow = createGlow('rgba(255, 210, 60, 0.75)')

  private readonly particles: Particle[] = []
  private readonly rings: Ring[] = []
  private readonly popups: Popup[] = []
  /** Left side, right side, whole screen. */
  private readonly banners: Banner[] = [0, 1, 2].map(() => ({ text: '', color: 'white', start: -Infinity, duration: 0 }))
  /** Set when the round is over: the winning side (0, 1), or 2 for a tie. */
  private winner: 0 | 1 | 2 | undefined
  private winnerStart = 0

  /** Sides on screen: 2, or 1 in solo, where Blue has the whole screen. */
  private readonly count: number

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number,
    private readonly solo = false
  ) {
    this.count = solo ? 1 : 2
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, shape: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, size: 0, color: '', life: 0, max: 1 })
    }
    for (let i = 0; i < MAX_RINGS; i++) this.rings.push({ active: false, x: 0, y: 0, r: 0, color: '', start: 0 })
    for (let i = 0; i < MAX_POPUPS; i++) this.popups.push({ active: false, x: 0, y: 0, text: '', color: '', size: 1, start: 0 })
  }

  /** Left edge of a side: half the screen, or the whole screen in solo. */
  private sideX(side: number): number {
    return this.solo ? 0 : side * (this.width / 2)
  }

  private get sideW(): number {
    return this.solo ? this.width : this.width / 2
  }

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.scene.setLayer(view, (ctx, width, height) => {
      const half = width / 2
      const art = this.scene.paint(ctx, 0, 0, width, height, 0.6)
      if (!art) {
        // One warm sky for both sides, so blue and pink balloons stand out on it
        const sky = ctx.createLinearGradient(0, 0, 0, height)
        sky.addColorStop(0, '#FFE2A0')
        sky.addColorStop(0.6, '#FFF1D2')
        sky.addColorStop(1, '#FFF8EA')
        ctx.fillStyle = sky
        ctx.fillRect(0, 0, width, height)
      }
      // Each side gets a soft band of its color along the outer edge
      const band = Math.min(width * 0.12, 120)
      const sides = this.solo ? ['rgba(79, 163, 255, ', 'rgba(79, 163, 255, '] : ['rgba(79, 163, 255, ', 'rgba(255, 126, 182, ']
      for (let i = 0; i < 2; i++) {
        const edge = i === 0 ? 0 : width
        const g = ctx.createLinearGradient(edge, 0, i === 0 ? band : width - band, 0)
        g.addColorStop(0, sides[i] + '0.55)')
        g.addColorStop(1, sides[i] + '0)')
        ctx.fillStyle = g
        ctx.fillRect(i === 0 ? 0 : width - band, 0, band, height)
        const t = ctx.createLinearGradient(0, 0, 0, height * 0.3)
        t.addColorStop(0, sides[i] + '0.3)')
        t.addColorStop(1, sides[i] + '0)')
        ctx.fillStyle = t
        ctx.fillRect(i * half, 0, half, height * 0.3)
      }
      if (!art) {
        // Soft clouds
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
        const puffs = [[0.12, 0.3], [0.36, 0.48], [0.62, 0.26], [0.86, 0.44]]
        for (const [px, py] of puffs) {
          const cx = px * width
          const cy = py * height
          const s = Math.min(width, height) * 0.06
          ctx.beginPath()
          ctx.arc(cx - s, cy, s * 0.8, 0, Math.PI * 2)
          ctx.arc(cx, cy - s * 0.4, s, 0, Math.PI * 2)
          ctx.arc(cx + s, cy, s * 0.75, 0, Math.PI * 2)
          ctx.fill()
        }
        drawHills(ctx, width, height, Math.min(height * 0.16, width * 0.3))
      }
      if (this.solo) return

      // Middle line between the two sides
      ctx.save()
      ctx.strokeStyle = 'rgba(43, 45, 91, 0.3)'
      ctx.lineWidth = 6
      ctx.setLineDash([18, 16])
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(half, 0)
      ctx.lineTo(half, height)
      ctx.stroke()
      ctx.restore()
    }, { margin: 20, opaque: true })
  }

  // ------------------------------------------------------------------ effects

  shakeScreen(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  burst(b: Balloon, color: string, big: boolean): void {
    const now = performance.now()
    const ring = this.rings.find((r) => !r.active)
    if (ring) {
      ring.active = true
      ring.x = b.x
      ring.y = b.y
      ring.r = b.r
      ring.color = color
      ring.start = now
    }
    const shards = particles(big ? 16 : 10)
    for (let i = 0; i < shards; i++) {
      const a = (i / shards) * Math.PI * 2 + Math.random() * 0.5
      const v = 4 + Math.random() * 5
      this.emit(SHARD, b.x + Math.cos(a) * b.r * 0.5, b.y + Math.sin(a) * b.r * 0.5,
        Math.cos(a) * v, Math.sin(a) * v - 1.5, 7 + Math.random() * 7, color, 35 + Math.random() * 15)
    }
    const confetti = particles(big ? 22 : 9)
    for (let i = 0; i < confetti; i++) {
      const a = Math.random() * Math.PI * 2
      const v = 2 + Math.random() * (big ? 9 : 6)
      this.emit(CONFETTI, b.x, b.y, Math.cos(a) * v, Math.sin(a) * v - 4, 6 + Math.random() * 5,
        RAINBOW[i % RAINBOW.length], 60 + Math.random() * 30)
    }
    if (big) {
      for (let i = 0, n = particles(10); i < n; i++) {
        const a = Math.random() * Math.PI * 2
        const v = 2 + Math.random() * 6
        this.emit(SPARKLE, b.x, b.y, Math.cos(a) * v, Math.sin(a) * v, 10 + Math.random() * 8, 'white', 40)
      }
    }
  }

  snowBurst(b: Balloon): void {
    for (let i = 0, n = particles(18); i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const v = 2 + Math.random() * 6
      this.emit(SPARKLE, b.x, b.y, Math.cos(a) * v, Math.sin(a) * v, 8 + Math.random() * 8, i % 2 ? 'white' : ICE, 55)
    }
  }

  popup(x: number, y: number, points: number, color: string, big: boolean): void {
    const p = this.popups.find((p) => !p.active)
    if (!p) return
    p.active = true
    p.x = x
    p.y = y
    p.text = POINT_TEXT[points] ?? `+${points}`
    p.color = color
    p.size = big ? 1.5 : 1
    p.start = performance.now()
  }

  /** Big text on one side (0, 1) or across the middle (2). */
  banner(slot: 0 | 1 | 2, text: string, color: string, duration: number): void {
    const b = this.banners[slot]
    b.text = text
    b.color = color
    b.start = performance.now()
    b.duration = duration
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    for (const r of this.rings) r.active = false
    for (const p of this.popups) p.active = false
    for (const b of this.banners) b.start = -Infinity
    this.winner = undefined
  }

  /** Round over: every balloon left pops and the winner's side throws a party. */
  celebrate(state: DuelState, winner: 0 | 1 | 2): void {
    this.winner = winner
    this.winnerStart = performance.now()
    for (const b of state.balloons) {
      if (!b.active) continue
      b.active = false
      this.burst(b, balloonColor(b), false)
    }
  }

  private emit(shape: number, x: number, y: number, vx: number, vy: number, size: number, color: string, life: number): void {
    const p = this.particles.find((p) => !p.active)
    if (!p) return
    p.active = true
    p.shape = shape
    p.x = x
    p.y = y
    p.vx = vx
    p.vy = vy
    p.rot = Math.random() * Math.PI
    p.vr = (Math.random() - 0.5) * 0.4
    p.size = size
    p.color = color
    p.life = life
    p.max = life
  }

  // ------------------------------------------------------------------ frame

  render(state: DuelState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    const { width, height } = this
    const half = width / 2

    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)

    const background = this.scene.layer
    if (background) drawLayer(ctx, background, -20, -20)

    if (this.winner !== undefined) this.drawRays(now)

    // The line between the kids is only a fallback when there are no separate masks.
    const rect = coverRect(width, height, this.cameraAspect())
    const [blue, pink] = state.players
    const tracked = !Number.isNaN(blue.centerX) && !Number.isNaN(pink.centerX)
    const split = this.solo ? width : tracked ? (blue.centerX + pink.centerX) / 2 : half
    const leftPlayer = tracked && blue.centerX > pink.centerX ? 1 : 0
    for (let i = 0; i < this.count; i++) {
      const side = i === 0 ? leftPlayer : 1 - leftPlayer
      const person = state.bySide[side]
      const slot = sideSlot(this.body, side, person)
      const own = this.solo ? null : playerLayers(this.body, slot)
      ctx.save()
      if (own) clipReach(ctx, rect, person)
      else {
        ctx.beginPath()
        if (i === 0) ctx.rect(-40, -40, split + 40, height + 80)
        else ctx.rect(split, -40, width - split + 40, height + 80)
        ctx.clip()
      }
      drawGroundedPlayer(ctx, own ?? this.body, rect.x + rect.width / 2, rect.y, rect.height, COLORS[side],
        { light: '#FFE0A1', floor: 'standing', slot })
      ctx.restore()
    }

    this.drawBalloons(state, now, debug)
    this.drawRings(now)
    this.drawParticles(f)

    for (let i = 0; i < 2; i++) {
      const side = i as 0 | 1
      if (state.isFrozen(side)) this.drawFrozen(side, state, now)
    }
    if (state.inFinal && !state.finished) this.drawFinalGlow(now)
    for (let i = 0; i < this.count; i++) this.drawHands(state, i as 0 | 1, now, debug)
    this.drawPopups(now)
    if (this.winner !== undefined) this.drawWinner(state, now)

    for (let i = 0; i < this.count; i++) {
      const side = i as 0 | 1
      const presence = state.players[i].presence
      if (state.running && !state.finished && presence < 0.99) this.drawAway(side, presence, state.isCrossed(side, now))
    }

    ctx.restore()

    this.drawHud(state, now)
    this.drawBanners(now)
  }

  private drawBalloons(state: DuelState, now: number, debug: boolean): void {
    const ctx = this.ctx
    const t = now / 1000

    // All strings in one path
    ctx.beginPath()
    for (const b of state.balloons) {
      if (!b.active || b.kind === 'spiky') continue
      const s = b.r * SPRITE_PER_RADIUS
      const x0 = b.x - Math.sin(b.tilt) * s * KNOT_OFFSET
      const y0 = b.y + s * KNOT_OFFSET
      const sway = Math.sin(t * 3 + b.phase) * b.r * 0.35
      ctx.moveTo(x0, y0)
      ctx.quadraticCurveTo(x0 + sway, y0 + s * 0.3, x0 - sway * 0.4, y0 + s * 0.55)
      ctx.quadraticCurveTo(x0 - sway, y0 + s * 0.75, x0 + sway * 0.3, y0 + s * 0.95)
    }
    ctx.strokeStyle = 'rgba(43, 45, 91, 0.45)'
    ctx.lineWidth = 2
    ctx.stroke()

    for (const b of state.balloons) {
      if (!b.active) continue
      const s = b.r * SPRITE_PER_RADIUS
      if (b.kind === 'gold' || b.kind === 'ice') {
        const g = s * (1.25 + Math.sin(t * 6 + b.phase) * 0.1)
        ctx.drawImage(b.kind === 'gold' ? this.goldGlow : this.iceGlow, b.x - g / 2, b.y - g / 2, g, g)
      }
      if (b.kind === 'spiky') {
        drawSprite(ctx, 'balloon-spiky', b.x, b.y, s, t * 1.5 + b.phase)
      } else {
        drawSprite(ctx, balloonSprite(b), b.x, b.y + s * BODY_OFFSET, s, b.tilt)
        // A balloon of a player's color also shows the player's shape, so a kid who sees
        // blue and pink alike can still find their own
        if (b.kind === 'own') drawPlayerMark(ctx, b.side, b.x, b.y, b.r * 0.42, 'white', DEEP[b.side])
      }
      if (debug) {
        ctx.strokeStyle = 'red'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
  }

  private drawRings(now: number): void {
    const ctx = this.ctx
    for (const r of this.rings) {
      if (!r.active) continue
      const k = (now - r.start) / 300
      if (k >= 1) {
        r.active = false
        continue
      }
      ctx.globalAlpha = 1 - k
      ctx.strokeStyle = r.color
      ctx.lineWidth = 10 * (1 - k) + 2
      ctx.beginPath()
      ctx.arc(r.x, r.y, r.r * (1 + k * 1.4), 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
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
      const drag = p.shape === CONFETTI ? 0.96 : 0.94
      p.vx *= Math.pow(drag, f)
      p.vy = p.vy * Math.pow(drag, f) + (p.shape === CONFETTI ? 0.12 : p.shape === SHARD ? 0.35 : 0.05) * f
      p.x += p.vx * f
      p.y += p.vy * f
      p.rot += p.vr * f
      const a = Math.min(1, (p.life / p.max) * 2)
      ctx.globalAlpha = a
      ctx.fillStyle = p.color
      if (p.shape === SPARKLE) {
        const s = p.size * a
        ctx.fillRect(p.x - s / 2, p.y - 1.5, s, 3)
        ctx.fillRect(p.x - 1.5, p.y - s / 2, 3, s)
        continue
      }
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      if (p.shape === CONFETTI) {
        // Flutter: the paper turns, so its width changes
        ctx.scale(Math.cos(p.rot * 3), 1)
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      } else {
        ctx.beginPath()
        ctx.ellipse(0, 0, p.size * 0.6, p.size * 0.35, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private drawHands(state: DuelState, i: 0 | 1, now: number, debug: boolean): void {
    const ctx = this.ctx
    const p = state.players[i]
    const frozen = state.isFrozen(i)
    const stunned = state.isStunned(i)
    const glow = frozen ? this.iceGlow : stunned ? this.grayGlow : this.handGlows[i]
    const color = frozen ? ICE : stunned ? '#A8A8BC' : COLORS[i]
    const pulse = 1 + Math.sin(now / 160 + i) * 0.06

    for (let k = 0; k < 2; k++) {
      const pt = p.points[k]
      if (!pt.visible) continue
      // A dizzy shake of the hand rings; none with calm effects
      const wobble = stunned && !calm() ? Math.sin(now / 40 + k) * 5 : 0
      const x = pt.x + wobble
      const r = pt.radius * pulse
      ctx.drawImage(glow, x - r * 1.9, pt.y - r * 1.9, r * 3.8, r * 3.8)
      ctx.lineWidth = 7
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.arc(x, pt.y, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = 'white'
      ctx.beginPath()
      ctx.arc(x, pt.y, r - 5, 0, Math.PI * 2)
      ctx.stroke()
      if (frozen) this.drawFlake(x, pt.y, r * 0.55, now / 900)
      // The shape of the player in the hand, as on the balloons to pop
      else if (!this.solo) drawPlayerMark(ctx, i, x, pt.y, r * 0.38, color)
    }

    const head = p.points[2]
    if (stunned && head.visible) {
      // Dizzy stars around the head
      for (let s = 0; s < 3; s++) {
        const a = now / 180 + (s * Math.PI * 2) / 3
        drawSprite(ctx, 'star', head.x + Math.cos(a) * head.radius * 1.3,
          head.y - head.radius * 1.1 + Math.sin(a) * head.radius * 0.35, head.radius * 0.7)
      }
    }

    if (debug) {
      ctx.strokeStyle = 'lime'
      ctx.lineWidth = 2
      for (const pt of p.points) {
        if (!pt.visible) continue
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
  }

  private drawFlake(x: number, y: number, r: number, rot: number): void {
    const ctx = this.ctx
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (let a = 0; a < 3; a++) {
      const ang = rot + (a * Math.PI) / 3
      const dx = Math.cos(ang) * r
      const dy = Math.sin(ang) * r
      ctx.moveTo(x - dx, y - dy)
      ctx.lineTo(x + dx, y + dy)
    }
    ctx.stroke()
  }

  private drawFrozen(i: 0 | 1, state: DuelState, now: number): void {
    const ctx = this.ctx
    const half = this.width / 2
    const x0 = i * half
    const left = (state.players[i].frozenUntil - state.clock) / 1000
    const fade = Math.min(1, left * 2)
    ctx.globalAlpha = fade
    ctx.fillStyle = 'rgba(170, 230, 255, 0.3)'
    ctx.fillRect(x0, 0, half, this.height)
    // Frosty edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
    ctx.lineWidth = 18
    ctx.strokeRect(x0 + 9, 9, half - 18, this.height - 18)
    // Falling snow, worked out from the time so it needs no state
    const sec = now / 1000
    for (let k = 0; k < 16; k++) {
      const fx = x0 + ((k * 0.618 + Math.sin(sec + k) * 0.03) % 1) * half
      const fy = ((k * 0.37 + sec * (0.12 + (k % 4) * 0.03)) % 1) * this.height
      this.drawFlake(fx, fy, 7 + (k % 3) * 3, sec + k)
    }
    ctx.font = font(SMALL_BANNER_PX)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const frozen = t('frozen', { n: Math.ceil(left) })
    const fit = Math.min(1, (half * 0.9) / ctx.measureText(frozen).width)
    ctx.save()
    ctx.translate(x0 + half / 2, this.height * 0.3)
    ctx.scale(fit, fit)
    drawOutlinedText(ctx, frozen, 0, 0, ICE, 7)
    ctx.restore()
    ctx.globalAlpha = 1
  }

  private drawFinalGlow(now: number): void {
    const ctx = this.ctx
    // Pulses about once a second; steady with calm effects
    const pulse = calm() ? 0 : Math.sin(now / 120) * 0.12
    ctx.strokeStyle = `rgba(255, 70, 70, ${0.25 + pulse})`
    ctx.lineWidth = 26
    ctx.strokeRect(0, 0, this.width, this.height)
  }

  private drawAway(i: 0 | 1, presence: number, crossed: boolean): void {
    const ctx = this.ctx
    const half = this.sideW
    const x0 = this.sideX(i)
    ctx.globalAlpha = 1 - presence
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.fillRect(x0, 0, half, this.height)
    ctx.font = font(SMALL_BANNER_PX)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // A kid who walked over to the other side is asked back to their own side
    const text = crossed ? t('standHere', { name: playerName(i) }) : t('comeBack')
    const scale = Math.min(1, (half * 0.9) / ctx.measureText(text).width)
    ctx.save()
    ctx.translate(x0 + half / 2, this.height * 0.62)
    ctx.scale(scale, scale)
    drawOutlinedText(ctx, text, 0, 0, COLORS[i], 7)
    ctx.restore()
    ctx.globalAlpha = 1
  }

  /** Slowly turning golden rays behind the winner. */
  private drawRays(now: number): void {
    const ctx = this.ctx
    const half = this.sideW
    const fade = Math.min(1, (now - this.winnerStart) / 500)
    const reach = Math.hypot(half, this.height)
    for (let s = 0; s < this.count; s++) {
      if (this.winner !== 2 && this.winner !== s) continue
      const cx = this.sideX(s) + half / 2
      const cy = this.height * 0.3
      ctx.save()
      ctx.beginPath()
      ctx.rect(this.sideX(s), 0, half, this.height)
      ctx.clip()
      ctx.globalAlpha = 0.28 * fade
      ctx.fillStyle = '#FFD23F'
      ctx.beginPath()
      const turn = now / 4000
      for (let k = 0; k < 12; k++) {
        const a = turn + (k / 12) * Math.PI * 2
        ctx.moveTo(cx, cy)
        ctx.arc(cx, cy, reach, a, a + Math.PI / 12)
        ctx.closePath()
      }
      ctx.fill()
      ctx.restore()
    }
  }

  /** "Winner!" over the winning side, a star over the winner's head and confetti rain. */
  private drawWinner(state: DuelState, now: number): void {
    const ctx = this.ctx
    const half = this.sideW
    const elapsed = now - this.winnerStart
    for (let s = 0; s < this.count; s++) {
      const side = s as 0 | 1
      const won = this.winner === 2 || this.winner === side
      const x0 = this.sideX(s)
      if (won && elapsed < 7000 && Math.random() < (calm() ? 0.2 : 0.7)) {
        const colors = [COLORS[side], GOLD, 'white', DEEP[side]]
        this.emit(CONFETTI, x0 + Math.random() * half, -12, (Math.random() - 0.5) * 2, 1 + Math.random() * 2,
          8 + Math.random() * 6, colors[Math.floor(Math.random() * colors.length)], 200)
      }

      const head = state.players[side].points[2]
      if (won && head.visible) {
        const bob = Math.sin(now / 220 + s) * head.radius * 0.15
        // Stays on screen when the head is near the top
        const y = Math.max(head.y - head.radius * 2, head.radius * 1.3) + bob
        drawSprite(ctx, 'star', head.x, y, head.radius * 2.2, Math.sin(now / 400) * 0.15)
      }

      const grow = elapsed < 350 ? 0.4 + (elapsed / 350) * 0.6 : 1 + Math.sin(now / 260 + s) * 0.05
      const text = this.solo ? t('result.timesUp') : won ? t('winner') : t('result.greatTry')
      ctx.font = font(won ? BANNER_PX : SMALL_BANNER_PX)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const fit = Math.min(1, (half * 0.85) / ctx.measureText(text).width)
      ctx.save()
      ctx.translate(x0 + half / 2, this.height * 0.3)
      ctx.scale(grow * fit, grow * fit)
      drawOutlinedText(ctx, text, 0, 0, won ? COLORS[side] : 'white', 8)
      ctx.restore()
    }
  }

  private drawPopups(now: number): void {
    const ctx = this.ctx
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = font(POPUP_PX)
    for (const p of this.popups) {
      if (!p.active) continue
      const k = (now - p.start) / 800
      if (k >= 1) {
        p.active = false
        continue
      }
      const grow = k < 0.15 ? k / 0.15 : 1
      ctx.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3
      ctx.save()
      ctx.translate(p.x, p.y - k * 70)
      ctx.scale(p.size * grow, p.size * grow)
      drawOutlinedText(ctx, p.text, 0, 0, p.color, 7)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private drawHud(state: DuelState, now: number): void {
    const ctx = this.ctx
    const { width, height, scale } = beginHud(ctx, this.view)
    const badgeR = 34
    const tr = 42
    // The score badges sit right of the Back button (the right badge as far in from its edge)
    // while the timer, or a tug-of-war bar of 240, still fits between them; else below Back
    const backRight = BACK_RIGHT / scale
    const beside = this.solo
      ? backRight + badgeR * 2 + 8 < width / 2 - tr - 8
      : width - 2 * (backRight + badgeR * 2 + 14) >= 240
    const inset = beside ? backRight : 16
    const top = beside ? 16 + badgeR : BACK_BOTTOM / scale + 8 + badgeR
    const barH = 30
    const barW = Math.min(width - 2 * (inset + badgeR * 2 + 14), 760)
    const barX = (width - barW) / 2

    // Tug-of-war bar, only with two players
    if (!this.solo) this.drawTug(state, barX, barW, top, barH)

    // Score badges
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < this.count; i++) {
      const x = i === 0 ? inset + badgeR : width - inset - badgeR
      const leading = state.players[i].score > state.players[1 - i].score
      const r = badgeR * (leading ? 1 + Math.sin(now / 200) * 0.04 : 1)
      ctx.beginPath()
      ctx.arc(x, top, r, 0, Math.PI * 2)
      ctx.fillStyle = COLORS[i]
      ctx.fill()
      ctx.lineWidth = 5
      ctx.strokeStyle = 'white'
      ctx.stroke()
      ctx.lineWidth = 3
      ctx.strokeStyle = DEEP[i]
      ctx.beginPath()
      ctx.arc(x, top, r + 4, 0, Math.PI * 2)
      ctx.stroke()
      ctx.font = SCORE_FONT
      drawOutlinedText(ctx, String(state.players[i].score), x, top + 2, 'white', 6)
      // The player's shape on the badge, at the outer side (the inner side faces the bar)
      if (!this.solo) drawPlayerMark(ctx, i, x + (i === 0 ? -1 : 1) * badgeR * 0.8, top + badgeR * 0.8, 12, COLORS[i], 'white')
    }

    // A landscape phone has no second HUD row above the kids. Keep the clock down
    // by the feet there, or when a head moves into its usual spot on a bigger screen.
    const usual = this.solo ? 16 + tr : top + barH / 2 + 12 + tr
    const crowded = height < 420 || state.players.some(({ points }) => {
      const head = points[2]
      return head.visible && Math.hypot(head.x - this.view.safe.left - width * scale / 2,
        head.y - this.view.safe.top - usual * scale) < head.radius * 1.5 + tr * 1.2 * scale
    })
    const ty = crowded ? height - tr - 12 : usual

    // "Pop blue!" labels while the kids learn the game. On a narrow screen they go below the
    // timer, and one below the other when they do not fit side by side.
    const labelAlpha = state.clock < 6000 ? 1 : Math.max(0, 1 - (state.clock - 6000) / 800)
    if (labelAlpha > 0) {
      ctx.globalAlpha = labelAlpha
      ctx.font = LABEL_FONT
      for (let i = 0; i < this.count; i++) {
        const text = t(i === 0 ? 'popBlue' : 'popPink')
        const w = ctx.measureText(text).width + 64
        const x = i === 0 ? 16 : width - 16 - w
        const besideTimer = 16 + w < width / 2 - tr - 8
        const sideBySide = 16 + w < width - 16 - w - 8
        const y = crowded && besideTimer ? height - 82 / scale - 40
          : besideTimer ? top + badgeR + 14 : usual + tr + 14 + (sideBySide ? 0 : i * 48)
        roundRect(ctx, x, y, w, 40, 20)
        ctx.fillStyle = COLORS[i]
        ctx.fill()
        ctx.lineWidth = 4
        ctx.strokeStyle = 'white'
        ctx.stroke()
        drawSprite(ctx, OWN_SPRITES[i], x + 22, y + 20, 40)
        drawPlayerMark(ctx, i, x + 22, y + 19, 6, 'white', DEEP[i])
        ctx.textAlign = 'left'
        drawOutlinedText(ctx, text, x + 42, y + 21, 'white', 5)
      }
      ctx.globalAlpha = 1
    }

    const remaining = state.running ? state.remaining : state.roundMs
    const final = state.inFinal
    const tx = width / 2
    const pop = final ? 1 + Math.max(0, Math.sin(now / 1000 * Math.PI * 2)) * 0.12 : 1
    ctx.save()
    ctx.translate(tx, ty)
    ctx.scale(pop, pop)
    ctx.beginPath()
    ctx.arc(0, 0, tr, 0, Math.PI * 2)
    ctx.fillStyle = final ? '#FF4D4D' : 'white'
    ctx.fill()
    ctx.lineWidth = 5
    ctx.strokeStyle = INK
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, tr - 8, -Math.PI / 2, -Math.PI / 2 + (remaining / state.roundMs) * Math.PI * 2)
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.strokeStyle = final ? 'white' : remaining <= FINAL_MS * 2 ? '#FF9F1C' : '#3DDC97'
    ctx.stroke()
    ctx.font = TIMER_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = final ? 'white' : INK
    ctx.fillText(String(Math.ceil(remaining / 1000)), 0, 2)
    ctx.restore()
    ctx.restore()
  }

  private drawTug(state: DuelState, barX: number, barW: number, top: number, barH: number): void {
    const ctx = this.ctx
    const split = barX + barW * state.share
    roundRect(ctx, barX - 4, top - barH / 2 - 4, barW + 8, barH + 8, barH / 2 + 4)
    ctx.fillStyle = INK
    ctx.fill()
    ctx.save()
    roundRect(ctx, barX, top - barH / 2, barW, barH, barH / 2)
    ctx.clip()
    ctx.fillStyle = BLUE
    ctx.fillRect(barX, top - barH / 2, split - barX, barH)
    ctx.fillStyle = PINK
    ctx.fillRect(split, top - barH / 2, barX + barW - split, barH)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.fillRect(barX, top - barH / 2 + 4, barW, barH * 0.28)
    // Each end shows the shape of its player
    drawPlayerMark(ctx, 0, barX + barH * 0.55, top, barH * 0.36, 'white', DEEP[0])
    drawPlayerMark(ctx, 1, barX + barW - barH * 0.55, top, barH * 0.36, 'white', DEEP[1])
    ctx.restore()
    // The knot of the rope
    ctx.beginPath()
    ctx.arc(split, top, barH * 0.62, 0, Math.PI * 2)
    ctx.fillStyle = 'white'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = INK
    ctx.stroke()
    drawSprite(ctx, 'star', split, top, barH * 1.05)
  }

  private drawBanners(now: number): void {
    const ctx = this.ctx
    const half = this.sideW
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let slot = 0; slot < 3; slot++) {
      const b = this.banners[slot]
      const k = (now - b.start) / b.duration
      if (!(k >= 0 && k < 1)) continue
      const x = slot === 2 ? this.width / 2 : this.sideX(slot) + half / 2
      const y = slot === 2 ? this.height * 0.42 : this.height * 0.4
      ctx.globalAlpha = k < 0.75 ? 1 : (1 - k) / 0.25
      ctx.font = font(slot === 2 ? BANNER_PX : SMALL_BANNER_PX)
      // Bigger text must still fit its side
      const fit = Math.min(1, ((slot === 2 ? this.width : half) * 0.9) / ctx.measureText(b.text).width)
      const grow = (k < 0.12 ? 0.6 + (k / 0.12) * 0.4 : 1) * fit
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(grow, grow)
      drawOutlinedText(ctx, b.text, 0, 0, b.color, 8)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }
}
