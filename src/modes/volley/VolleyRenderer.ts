import { playClock } from '../../game/playClock'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { clipReach, playerLayers, sideSlot } from '../../renderer/playerLayers'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { drawPlayerMark } from '../../renderer/playerMarks'
import { calm, particles, textScale } from '../../game/access'
import { Scene } from '../../game/art'
import { BACK_BOTTOM, BACK_RIGHT, createGlow, drawOutlinedText, FONT_FAMILY, FrameClock, INK, Shake, type Viewport } from '../../renderer/canvas'
import { drawSprite, getSprite } from '../../renderer/sprites'
import { FINAL_MS, WIN_POINTS, type Ball, type VolleyState } from './VolleyState'
import { t } from './text'

export const BLUE = '#4FA3FF'
export const PINK = '#FF7EB6'
export const COLORS = [BLUE, PINK] as const
const DEEP = ['#2569C9', '#D9407F'] as const
const RAINBOW = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF', '#FF7EB6']
const SAND = ['#F4D58D', '#EBC676', '#FFE7B0']
const GOLD = '#FFD23F'
const GOLD_DEEP = '#E0A100'

/** Ball sprites fill their square edge to edge: the sprite is 2.04 ball radii wide. */
const BALL_SPRITE = 2.04

const MAX_PARTICLES = 320
const MAX_RINGS = 16
const MAX_POPUPS = 12

// The HUD fonts; drawHud scales the whole HUD with "Bigger text"
const SCORE_FONT = `800 36px ${FONT_FAMILY}`
const TIMER_FONT = `800 40px ${FONT_FAMILY}`
const RALLY_FONT = `800 30px ${FONT_FAMILY}`

/** A font for popups and banners outside the HUD, bigger with "Bigger text". */
function font(px: number): string {
  return `800 ${Math.round(px * textScale())}px ${FONT_FAMILY}`
}
const POPUP_PX = 44
const BANNER_PX = 60
const SMALL_BANNER_PX = 34

/** Shapes of particles. */
const PUFF = 0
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
  start: number
}

interface Banner {
  text: string
  color: string
  start: number
  duration: number
}

export class VolleyRenderer {
  private width = 0
  private height = 0
  /** The sea and sky picture behind the drawn sand. */
  private readonly scene = new Scene('volley-beach')
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly handGlows = [createGlow('rgba(79, 163, 255, 0.85)'), createGlow('rgba(255, 126, 182, 0.85)')]
  private readonly partyGlow = createGlow('rgba(255, 210, 60, 0.7)')

  private readonly particles: Particle[] = []
  private readonly rings: Ring[] = []
  private readonly popups: Popup[] = []
  /** Left side, right side, whole screen. */
  private readonly banners: Banner[] = [0, 1, 2].map(() => ({ text: '', color: 'white', start: -Infinity, duration: 0 }))

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, shape: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, size: 0, color: '', life: 0, max: 1 })
    }
    for (let i = 0; i < MAX_RINGS; i++) this.rings.push({ active: false, x: 0, y: 0, r: 0, color: '', start: 0 })
    for (let i = 0; i < MAX_POPUPS; i++) this.popups.push({ active: false, x: 0, y: 0, text: '', color: '', start: 0 })
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.scene.setLayer(view, (ctx, width, height) => {
      const horizon = height * 0.5
      const shore = height * 0.78
      // The picture's beach, 87 % down, meets the drawn sand
      const art = this.scene.paint(ctx, 0, 0, width, shore / 0.87 + 4, 0.87)
      if (!art) this.paintSeaAndSky(ctx, width, height, horizon, shore)

      // Sand with a foamy edge and little speckles
      ctx.fillStyle = '#F4D58D'
      ctx.beginPath()
      ctx.moveTo(0, shore)
      for (let x = 0; x <= width; x += 40) ctx.lineTo(x, shore + Math.sin(x * 0.02) * 6)
      ctx.lineTo(width, height)
      ctx.lineTo(0, height)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.lineWidth = 6
      ctx.beginPath()
      for (let x = 0; x <= width; x += 40) ctx.lineTo(x, shore + Math.sin(x * 0.02) * 6)
      ctx.stroke()
      ctx.fillStyle = 'rgba(190, 140, 70, 0.35)'
      for (let k = 0; k < 140; k++) {
        // R2 low-discrepancy sequence: even speckles without a visible pattern
        const sx = ((0.5 + k * 0.7548777) % 1) * width
        const sy = shore + 12 + ((0.5 + k * 0.5698403) % 1) * (height - shore - 12)
        ctx.fillRect(sx, sy, 3, 3)
      }

      // Palm trees at both edges; the picture has its own
      if (art) return
      const palm = getSprite('volley-palm')
      const ph = height * 0.72
      ctx.drawImage(palm, -ph * 0.28, height * 0.84 - ph, ph, ph)
      ctx.save()
      ctx.translate(width + ph * 0.28, 0)
      ctx.scale(-1, 1)
      ctx.drawImage(palm, 0, height * 0.84 - ph, ph, ph)
      ctx.restore()
    })
  }

  /** The drawn sky and sea, while the picture loads or without it. */
  private paintSeaAndSky(ctx: CanvasRenderingContext2D, width: number, height: number, horizon: number, shore: number): void {
    const sky = ctx.createLinearGradient(0, 0, 0, horizon)
    sky.addColorStop(0, '#7FD1FF')
    sky.addColorStop(1, '#D8F3FF')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, horizon + 2)
    // Sun with soft rays
    const sunX = width * 0.8
    const sunY = height * 0.26
    const sunR = Math.min(width, height) * 0.07
    const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.8, sunX, sunY, sunR * 3)
    halo.addColorStop(0, 'rgba(255, 236, 140, 0.8)')
    halo.addColorStop(1, 'rgba(255, 236, 140, 0)')
    ctx.fillStyle = halo
    ctx.fillRect(sunX - sunR * 3, sunY - sunR * 3, sunR * 6, sunR * 6)
    ctx.fillStyle = '#FFD23F'
    ctx.beginPath()
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2)
    ctx.fill()

    // Clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
    for (const [px, py] of [[0.16, 0.2], [0.42, 0.13], [0.62, 0.3]]) {
      const cx = px * width
      const cy = py * height
      const s = Math.min(width, height) * 0.045
      ctx.beginPath()
      ctx.arc(cx - s, cy, s * 0.8, 0, Math.PI * 2)
      ctx.arc(cx, cy - s * 0.4, s, 0, Math.PI * 2)
      ctx.arc(cx + s, cy, s * 0.75, 0, Math.PI * 2)
      ctx.fill()
    }

    // Sea, with white wave lines
    const sea = ctx.createLinearGradient(0, horizon, 0, shore)
    sea.addColorStop(0, '#1E8FD8')
    sea.addColorStop(1, '#5FD3E6')
    ctx.fillStyle = sea
    ctx.fillRect(0, horizon, width, shore - horizon + 2)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    for (let row = 0; row < 4; row++) {
      const y = horizon + (shore - horizon) * (0.18 + row * 0.22)
      const wave = 30 + row * 14
      ctx.beginPath()
      for (let x = (row % 2) * wave; x < width; x += wave * 2.6) {
        ctx.moveTo(x, y)
        ctx.quadraticCurveTo(x + wave / 2, y - 6 - row, x + wave, y)
      }
      ctx.stroke()
    }
  }

  // ------------------------------------------------------------------ effects

  shakeScreen(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  /** Colored ring and sparkles where a player hits the ball. */
  hitBurst(b: Ball, color: string, power: number): void {
    this.ring(b.x, b.y, b.r, color)
    const n = particles(6 + Math.round(power * 8))
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const v = 2 + Math.random() * (3 + power * 5)
      this.emit(SPARKLE, b.x + Math.cos(a) * b.r, b.y + Math.sin(a) * b.r, Math.cos(a) * v, Math.sin(a) * v,
        10 + Math.random() * 8, i % 2 ? 'white' : color, 30)
    }
  }

  /** Sand flies up where the ball lands. */
  sandPuff(x: number, y: number, big: boolean): void {
    const n = particles(big ? 26 : 10)
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4
      const v = 2 + Math.random() * (big ? 7 : 4)
      this.emit(PUFF, x + (Math.random() - 0.5) * 30, y, Math.cos(a) * v, Math.sin(a) * v,
        8 + Math.random() * 10, SAND[i % SAND.length], 40 + Math.random() * 20)
    }
  }

  confetti(x: number, y: number, color: string): void {
    for (let i = 0, n = particles(40); i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const v = 3 + Math.random() * 9
      this.emit(CONFETTI, x, y, Math.cos(a) * v, Math.sin(a) * v - 5, 7 + Math.random() * 6,
        i % 3 === 0 ? color : RAINBOW[i % RAINBOW.length], 70 + Math.random() * 40)
    }
  }

  ring(x: number, y: number, r: number, color: string): void {
    const ring = this.rings.find((r) => !r.active)
    if (!ring) return
    ring.active = true
    ring.x = x
    ring.y = y
    ring.r = r
    ring.color = color
    ring.start = playClock.now()
  }

  popup(x: number, y: number, text: string, color: string): void {
    const p = this.popups.find((p) => !p.active)
    if (!p) return
    p.active = true
    p.x = x
    p.y = y
    p.text = text
    p.color = color
    p.start = playClock.now()
  }

  /** Big text on one side (0, 1) or across the middle (2). */
  banner(slot: 0 | 1 | 2, text: string, color: string, duration: number): void {
    const b = this.banners[slot]
    b.text = text
    b.color = color
    b.start = playClock.now()
    b.duration = duration
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    for (const r of this.rings) r.active = false
    for (const p of this.popups) p.active = false
    for (const b of this.banners) b.start = -Infinity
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

  render(state: VolleyState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    const { width, height } = this
    const half = width / 2

    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)

    const background = this.scene.layer
    if (background) ctx.drawImage(background, -20, -20, width + 40, height + 40)

    // The rim stays with the kid even when a hand reaches across the net.
    const rect = coverRect(width, height, this.cameraAspect())
    const count = state.solo ? 1 : 2
    const side = state.solo ? width + 40 : half + 40
    for (let i = 0; i < count; i++) {
      const person = state.bySide[i]
      const slot = sideSlot(this.body, i, person)
      const own = state.solo ? null : playerLayers(this.body, slot)
      ctx.save()
      if (own) clipReach(ctx, rect, person)
      else {
        ctx.beginPath()
        ctx.rect(i * half - (i === 0 ? 40 : 0), -40, side, height + 80)
        ctx.clip()
      }
      drawGroundedPlayer(ctx, own ?? this.body, rect.x + rect.width / 2, rect.y, rect.height, COLORS[i],
        { light: '#FFDF91', floor: 'standing', slot })
      ctx.restore()
    }

    if (!state.solo) this.drawNet(state)
    this.drawShadows(state)
    this.drawServeArrow(state, now)
    this.drawBalls(state, now, debug)
    this.drawRings(now)
    this.drawParticles(f)
    if (state.inFinal) this.drawFinalGlow(now)
    for (let i = 0; i < count; i++) this.drawHands(state, i as 0 | 1, now, debug)
    this.drawPopups(now)

    for (let i = 0; i < count; i++) {
      const presence = state.players[i].presence
      if (state.running && !playClock.stopped && presence < 0.99) this.drawAway(i as 0 | 1, presence, state.solo)
    }

    ctx.restore()

    this.drawHud(state, now)
    this.drawBanners(now)
  }

  /** Seen from the side: a pole with a strip of net at the top. */
  private drawNet(state: VolleyState): void {
    const ctx = this.ctx
    const cx = this.width / 2
    const top = state.netTop
    const ground = state.groundY
    const w = state.netHalf
    const meshBottom = top + this.height * 0.2

    // Pole
    ctx.fillStyle = 'white'
    ctx.strokeStyle = INK
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(cx - w * 0.55, top, w * 1.1, ground - top + this.height * 0.02, w * 0.5)
    ctx.fill()
    ctx.stroke()

    // Net strip
    ctx.fillStyle = 'rgba(43, 45, 91, 0.25)'
    ctx.fillRect(cx - w, top, w * 2, meshBottom - top)
    ctx.strokeStyle = INK
    ctx.lineWidth = 2
    ctx.beginPath()
    const cell = w
    for (let y = top; y < meshBottom; y += cell) {
      ctx.moveTo(cx - w, y)
      ctx.lineTo(cx + w, y + cell)
      ctx.moveTo(cx + w, y)
      ctx.lineTo(cx - w, y + cell)
    }
    ctx.stroke()
    ctx.strokeRect(cx - w, top, w * 2, meshBottom - top)

    // Top band and a little flag
    ctx.fillStyle = 'white'
    ctx.beginPath()
    ctx.arc(cx, top, w * 1.15, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.fillStyle = '#FF5D5D'
    ctx.beginPath()
    ctx.moveTo(cx, top - w)
    ctx.lineTo(cx, top - w - 34)
    ctx.lineTo(cx + 26, top - w - 26)
    ctx.lineTo(cx, top - w - 18)
    ctx.fill()
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(cx, top - w)
    ctx.lineTo(cx, top - w - 34)
    ctx.stroke()
  }

  private drawShadows(state: VolleyState): void {
    const ctx = this.ctx
    ctx.fillStyle = 'rgba(120, 80, 30, 0.28)'
    for (const b of state.balls) {
      if (!b.active) continue
      const k = Math.max(0.25, 1 - (state.groundY - b.y) / this.height)
      ctx.beginPath()
      ctx.ellipse(b.x, state.groundY + b.r * 0.15, b.r * 1.1 * k, b.r * 0.28 * k, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  /** A big bouncing arrow over the serve, in the server's color. */
  private drawServeArrow(state: VolleyState, now: number): void {
    if (state.phase !== 'serve') return
    const b = state.balls[0]
    if (!b.active || b.touched) return
    const ctx = this.ctx
    const bob = Math.abs(Math.sin(now / 220)) * 18
    const x = b.x
    const tip = b.y - b.r - 14 - bob
    const s = b.r * 0.7
    ctx.beginPath()
    ctx.moveTo(x, tip)
    ctx.lineTo(x - s * 0.7, tip - s * 0.7)
    ctx.lineTo(x - s * 0.28, tip - s * 0.7)
    ctx.lineTo(x - s * 0.28, tip - s * 1.4)
    ctx.lineTo(x + s * 0.28, tip - s * 1.4)
    ctx.lineTo(x + s * 0.28, tip - s * 0.7)
    ctx.lineTo(x + s * 0.7, tip - s * 0.7)
    ctx.closePath()
    ctx.fillStyle = COLORS[state.serving]
    ctx.fill()
    ctx.lineJoin = 'round'
    ctx.lineWidth = 5
    ctx.strokeStyle = 'white'
    ctx.stroke()
    // Two kids: the shape of the server over the arrow
    if (!state.solo) drawPlayerMark(ctx, state.serving, x, tip - s * 1.4 - s * 0.5, s * 0.42)
    // Pulsing ring around the ball: "hit me"
    const pulse = (now % 900) / 900
    ctx.globalAlpha = 1 - pulse
    ctx.strokeStyle = COLORS[state.serving]
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r * (1.05 + pulse * 0.5), 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  private drawBalls(state: VolleyState, now: number, debug: boolean): void {
    const ctx = this.ctx
    for (const b of state.balls) {
      if (!b.active) continue
      const s = b.r * BALL_SPRITE
      if (b.party) {
        const g = s * (1.6 + Math.sin(now / 120) * 0.12)
        ctx.drawImage(this.partyGlow, b.x - g / 2, b.y - g / 2, g, g)
      }
      const sq = b.squash * b.squash * 0.18
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.scale(1 + sq, 1 - sq)
      ctx.rotate(b.spin)
      ctx.drawImage(getSprite(b.party ? 'volley-ball-party' : 'volley-ball'), -s / 2, -s / 2, s, s)
      ctx.restore()
      if (debug) {
        ctx.strokeStyle = 'red'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
    if (debug) {
      ctx.strokeStyle = 'red'
      if (!state.solo) ctx.strokeRect(this.width / 2 - state.netHalf, state.netTop, state.netHalf * 2, state.groundY - state.netTop)
      ctx.beginPath()
      ctx.moveTo(0, state.groundY)
      ctx.lineTo(this.width, state.groundY)
      ctx.stroke()
    }
  }

  private drawRings(now: number): void {
    const ctx = this.ctx
    for (const r of this.rings) {
      if (!r.active) continue
      const k = (now - r.start) / 350
      if (k >= 1) {
        r.active = false
        continue
      }
      ctx.globalAlpha = 1 - k
      ctx.strokeStyle = r.color
      ctx.lineWidth = 10 * (1 - k) + 2
      ctx.beginPath()
      ctx.arc(r.x, r.y, r.r * (1 + k * 1.2), 0, Math.PI * 2)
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
      const drag = p.shape === CONFETTI ? 0.96 : 0.93
      p.vx *= Math.pow(drag, f)
      p.vy = p.vy * Math.pow(drag, f) + (p.shape === CONFETTI ? 0.12 : p.shape === PUFF ? 0.3 : 0.04) * f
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
      } else if (p.shape === PUFF) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (1.3 - a * 0.5), 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        // Flutter: the paper turns, so its width changes
        ctx.scale(Math.cos(p.rot * 3), 1)
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        ctx.restore()
      }
    }
    ctx.globalAlpha = 1
  }

  private drawHands(state: VolleyState, i: 0 | 1, now: number, debug: boolean): void {
    const ctx = this.ctx
    const p = state.players[i]
    const glow = this.handGlows[i]
    const pulse = 1 + Math.sin(now / 160 + i) * 0.06
    for (let k = 0; k < 2; k++) {
      const pt = p.points[k]
      if (!pt.visible) continue
      const r = pt.radius * pulse
      ctx.drawImage(glow, pt.x - r * 1.9, pt.y - r * 1.9, r * 3.8, r * 3.8)
      ctx.lineWidth = 7
      ctx.strokeStyle = COLORS[i]
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = 'white'
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, r - 5, 0, Math.PI * 2)
      ctx.stroke()
      // Two kids: the shape of the player in each hand, so the color is not the only clue
      if (!state.solo) drawPlayerMark(ctx, i, pt.x, pt.y, r * 0.38, COLORS[i])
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

  private drawFinalGlow(now: number): void {
    const ctx = this.ctx
    // Pulses about once a second; steady with calm effects
    const pulse = calm() ? 0 : Math.sin(now / 120) * 0.12
    ctx.strokeStyle = `rgba(255, 70, 70, ${0.25 + pulse})`
    ctx.lineWidth = 26
    ctx.strokeRect(0, 0, this.width, this.height)
  }

  private drawAway(i: 0 | 1, presence: number, solo: boolean): void {
    const ctx = this.ctx
    const half = solo ? this.width : this.width / 2
    ctx.globalAlpha = 1 - presence
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.fillRect(i * half, 0, half, this.height)
    ctx.font = font(SMALL_BANNER_PX)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const text = t('comeBack')
    const fit = Math.min(1, (half * 0.9) / ctx.measureText(text).width)
    ctx.save()
    ctx.translate(i * half + half / 2, this.height * 0.62)
    ctx.scale(fit, fit)
    drawOutlinedText(ctx, text, 0, 0, COLORS[i], 7)
    ctx.restore()
    ctx.globalAlpha = 1
  }

  private drawPopups(now: number): void {
    const ctx = this.ctx
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = font(POPUP_PX)
    for (const p of this.popups) {
      if (!p.active) continue
      const k = (now - p.start) / 900
      if (k >= 1) {
        p.active = false
        continue
      }
      const grow = k < 0.15 ? k / 0.15 : 1
      ctx.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3
      ctx.save()
      ctx.translate(p.x, p.y - k * 70)
      ctx.scale(grow, grow)
      drawOutlinedText(ctx, p.text, 0, 0, p.color, 7)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private drawHud(state: VolleyState, now: number): void {
    const ctx = this.ctx
    // "Bigger text": the whole HUD grows, laid out in the smaller width that leaves
    const scale = textScale()
    ctx.save()
    ctx.scale(scale, scale)
    const width = this.width / scale
    const backRight = BACK_RIGHT / scale
    const backBottom = BACK_BOTTOM / scale
    const badgeR = 38
    // The badges (and the point dots of two players) sit right of the Back button, the right
    // badge as far in from its edge, while they stay clear of the timer; else below Back
    const dots = state.solo ? 0 : 22 + WIN_POINTS * 25
    const beside = backRight + badgeR * 2 + dots + 8 < width / 2 - 40 - 8
    const inset = beside ? backRight : 20
    const top = beside ? 18 + badgeR : backBottom + 8 + badgeR

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < 2; i++) {
      const p = state.players[i]
      const x = i === 0 ? inset + badgeR : width - inset - badgeR
      // Keep-up: hits in a row on the left, the most in a row this round (gold) on the right
      const value = !state.solo ? p.score : i === 0 ? state.rally : state.bestRally
      const leading = state.solo ? i === 0 && state.rally > 0 : p.score > state.players[1 - i].score
      const gold = state.solo && i === 1
      const r = badgeR * (leading ? 1 + Math.sin(now / 200) * 0.04 : 1)
      ctx.beginPath()
      ctx.arc(x, top, r, 0, Math.PI * 2)
      ctx.fillStyle = gold ? GOLD : COLORS[i]
      ctx.fill()
      ctx.lineWidth = 5
      ctx.strokeStyle = 'white'
      ctx.stroke()
      ctx.lineWidth = 3
      ctx.strokeStyle = gold ? GOLD_DEEP : DEEP[i]
      ctx.beginPath()
      ctx.arc(x, top, r + 4, 0, Math.PI * 2)
      ctx.stroke()
      ctx.font = SCORE_FONT
      drawOutlinedText(ctx, String(value), x, top + 2, 'white', 6)
      // Two kids: the shape of the player on the badge, below the number
      if (!state.solo) drawPlayerMark(ctx, i, x, top + badgeR * 0.95, 11, COLORS[i], 'white')
      if (state.solo) {
        ctx.font = RALLY_FONT
        drawOutlinedText(ctx, t(gold ? 'hud.best' : 'hud.hits'), x, top + badgeR + 26, gold ? GOLD : BLUE, 5)
        continue
      }

      // One dot per point to win, filled as the player scores. Beside the badge toward the
      // middle; on a narrow screen (a phone held upright) the two rows would meet, so each row
      // goes under its badge, smaller
      const under = 2 * (inset + badgeR * 2 + 22 + (WIN_POINTS - 1) * 25 + 10) + 16 > width
      const dot = under ? 8 : 10
      const gap = under ? 20 : 25
      const start = under ? badgeR - dot : -badgeR - 22
      const dy = under ? top + badgeR + 22 : top
      for (let k = 0; k < WIN_POINTS; k++) {
        const dx = i === 0 ? x - start + k * gap : x + start - k * gap
        ctx.beginPath()
        ctx.arc(dx, dy, dot, 0, Math.PI * 2)
        ctx.fillStyle = k < p.score ? '#FFD23F' : 'rgba(255, 255, 255, 0.75)'
        ctx.fill()
        ctx.lineWidth = 3
        ctx.strokeStyle = INK
        ctx.stroke()
      }
    }

    // Timer bubble in the middle
    const remaining = state.running ? state.remaining : state.roundMs
    const final = state.inFinal
    const tx = width / 2
    const tr = 40
    const ty = 18 + tr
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
    ctx.fillStyle = final ? 'white' : INK
    ctx.fillText(String(Math.ceil(remaining / 1000)), 0, 2)
    ctx.restore()

    // Rally counter next to the timer: a ball and the number of times it went over
    if (state.rally >= 2 && !state.solo) {
      const ry = ty
      const rx = tx + tr + 82
      ctx.beginPath()
      ctx.roundRect(rx - 62, ry - 24, 124, 48, 24)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.fill()
      ctx.lineWidth = 4
      ctx.strokeStyle = INK
      ctx.stroke()
      drawSprite(ctx, 'volley-ball', rx - 32, ry, 36, now / 300)
      ctx.font = RALLY_FONT
      drawOutlinedText(ctx, `x${state.rally}`, rx + 18, ry + 2, '#FFD23F', 6)
    }
    ctx.restore()
  }

  private drawBanners(now: number): void {
    const ctx = this.ctx
    const half = this.width / 2
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let slot = 0; slot < 3; slot++) {
      const b = this.banners[slot]
      const k = (now - b.start) / b.duration
      if (!(k >= 0 && k < 1)) continue
      const x = slot === 2 ? this.width / 2 : slot * half + half / 2
      const y = slot === 2 ? this.height * 0.4 : this.height * 0.42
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
