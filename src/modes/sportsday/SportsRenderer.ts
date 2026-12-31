import { artReady, loadArt } from '../../game/art'
import { MAX_CADENCE } from '../../game/runInput'
import type { BodyLayers } from '../../renderer/body'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { BACK_BOTTOM, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, type Viewport } from '../../renderer/canvas'
import { ATTEMPTS, EVENTS, type SportEvent, type SportsState } from './SportsState'
import { formatNumber } from '../../i18n'
import { cue, eventName, t } from './text'
import { particles, textScale } from '../../game/access'

const TRACK = '#E8693F'
const TRACK_DARK = '#C9502C'
const SAND = '#F3D58C'
const GRASS = '#6CCB5F'
const ZONE = 'rgba(255, 225, 90, 0.55)'
const MEDAL_COLORS = ['', '#D9884A', '#C7D0DC', '#FFC93C']
/** Fastest run speed, m/s, for the speed bar. */
const TOP_SPEED = MAX_CADENCE * 2.2
/** The athlete stands this far from the left edge (share of the width). */
const ATHLETE_AT = 0.34
/** Body height in meters of the world, for the scale. */
const BODY_M = 1.8
/** Highest point of a javelin flight per meter thrown. */
const JAVELIN_ARC = 0.2

const BIG_FONT = (size: number) => `800 ${Math.round(size)}px ${FONT_FAMILY}`

/** Draws the stadium, the runway, the sand pit or the field, the athlete, the javelin and the HUD. */
export class SportsRenderer {
  private width = 0
  private height = 0
  private view: Viewport | null = null
  private background: HTMLCanvasElement | null = null
  /** The background shows the stadium picture, not the code-made sky. */
  private backgroundArt = false
  private readonly stadium = loadArt('scenes/race-stadium.webp')
  /** Medal pictures by medal (1 bronze, 2 silver, 3 gold). */
  private readonly medals = [null, loadArt('objects/medal-bronze.webp'), loadArt('objects/medal-silver.webp'), loadArt('objects/medal-gold.webp')]
  private readonly javelin = loadArt('objects/sports-javelin.webp')
  private readonly clock = new FrameClock()
  /** Camera: meters at the left edge, and px per meter; both eased. */
  private camX = 0
  private scale = 100
  private readonly particles: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = []

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {}

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.background = createLayer(view, (c, w, h) => this.paintBackground(c, w, h), { opaque: true })
  }

  /** The ground line, px. */
  private get ground(): number {
    return this.height * (this.height > this.width ? 0.7 : 0.8)
  }

  /** Body height on screen at the normal scale, px. */
  private get bodyH(): number {
    return Math.min(this.height * 0.32, this.width * 0.55)
  }

  /** Sand flies up where the jumper lands. */
  splash(x: number, color: string): void {
    for (let i = 0, n = particles(18); i < n; i++) {
      this.particles.push({
        x, y: 0, vx: (Math.random() - 0.3) * 0.12, vy: -(0.05 + Math.random() * 0.12), life: 1, color
      })
    }
  }

  render(state: SportsState, now: number): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    // Painted again once, when the stadium picture is there
    if (this.view && !this.backgroundArt && artReady(this.stadium)) this.resize(this.view)
    if (this.background) drawLayer(ctx, this.background, 0, 0)
    const event = state.current
    this.moveCamera(state, f)
    this.drawTrack(state, event)
    this.drawAthlete(state, event, now)
    if (event.id === 'javelin') this.drawJavelin(state)
    this.drawParticles(f)
    this.drawHud(state, event, now)
  }

  private paintBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const ground = height * (height > width ? 0.7 : 0.8)
    this.backgroundArt = artReady(this.stadium)
    if (this.backgroundArt) {
      // The stands fill the top, down to the track
      const img = this.stadium
      const scale = Math.max(width / img.width, (ground + height * 0.05) / (img.height * 0.82))
      const w = img.width * scale
      ctx.drawImage(img, (width - w) / 2, ground + height * 0.05 - img.height * 0.82 * scale, w, img.height * scale)
    } else {
      const sky = ctx.createLinearGradient(0, 0, 0, ground)
      sky.addColorStop(0, '#7FD3FF')
      sky.addColorStop(1, '#DDF4FF')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, width, ground)
    }
    ctx.fillStyle = GRASS
    ctx.fillRect(0, ground + height * 0.05, width, height)
  }

  /** Follows the athlete, or the javelin in the air; zooms out for a long throw. */
  private moveCamera(state: SportsState, f: number): void {
    const event = state.current
    const base = this.bodyH / BODY_M
    let focus = state.distance
    let scale = base
    if (event.id === 'javelin' && (state.phase === 'air' || state.phase === 'result')) {
      const t = state.phase === 'air' ? state.flight : 1
      focus = state.from + state.length * t
      const top = state.length * JAVELIN_ARC
      scale = Math.min(base, (this.ground - 110) / Math.max(1, top * 1.15), this.width / (state.length * 0.6 + 4))
    }
    if (state.phase === 'ready') {
      this.camX = 0 - (this.width * ATHLETE_AT) / base
      this.scale = base
      return
    }
    const k = 1 - Math.pow(0.88, f)
    this.scale += (scale - this.scale) * k
    const want = focus - (this.width * ATHLETE_AT) / this.scale
    this.camX += (want - this.camX) * (state.phase === 'run' ? 1 : k)
  }

  private sx(m: number): number {
    return (m - this.camX) * this.scale
  }

  private drawTrack(state: SportsState, event: SportEvent): void {
    const ctx = this.ctx
    const g = this.ground
    const laneH = Math.max(26, this.height * 0.06)
    const w = this.width
    // Runway
    ctx.fillStyle = TRACK
    ctx.fillRect(0, g - laneH * 0.35, w, laneH)
    ctx.fillStyle = TRACK_DARK
    ctx.fillRect(0, g + laneH * 0.65, w, 4)
    ctx.fillStyle = 'white'
    ctx.fillRect(0, g - laneH * 0.35, w, 3)
    const line = event.runway
    // Where the jump or throw counts: a yellow zone before the line
    const z0 = this.sx(line - event.zone)
    const z1 = this.sx(line)
    ctx.fillStyle = state.inZone && state.phase === 'run' ? 'rgba(255, 225, 90, 0.85)' : ZONE
    ctx.fillRect(z0, g - laneH * 0.35, z1 - z0, laneH)
    // Past the line: the sand pit or the field, with medal flags
    const reach = event.id === 'longjump' ? 9 : 60
    const p0 = this.sx(line)
    const p1 = this.sx(line + reach)
    ctx.fillStyle = event.id === 'longjump' ? SAND : GRASS
    ctx.fillRect(p0, g - laneH * 0.35, p1 - p0, laneH)
    ctx.fillStyle = 'white'
    ctx.fillRect(z1 - 5, g - laneH * 0.4, 10, laneH * 1.05)

    // Meter marks: every meter on the runway, every meter (jump) or 5 m (throw) past the line
    ctx.font = BIG_FONT(Math.min(18, laneH * 0.55))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    const step = event.id === 'longjump' ? 1 : 5
    const first = Math.ceil((this.camX - line) / step) * step
    for (let d = first; this.sx(line + d) < w + 20; d += step) {
      if (d <= 0 || d > reach) continue
      const x = this.sx(line + d)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.fillRect(x - 1.5, g - laneH * 0.35, 3, laneH)
      drawOutlinedText(ctx, `${d}`, x, g + laneH * 0.75, 'white', 4)
    }
    event.medals.forEach((m, i) => this.drawFlag(this.sx(line + m), g - laneH * 0.35, i + 1, laneH))

    // Where the last try landed
    if (state.phase === 'result' || (state.phase === 'air' && event.id === 'longjump' && state.flight >= 1)) {
      const x = this.sx(line + state.last)
      ctx.fillStyle = INK
      ctx.beginPath()
      ctx.moveTo(x, g - laneH * 0.35)
      ctx.lineTo(x - 9, g - laneH * 0.35 - 22)
      ctx.lineTo(x + 9, g - laneH * 0.35 - 22)
      ctx.fill()
    }
  }

  /** A pole with the medal that this distance wins on top. */
  private drawFlag(x: number, y: number, medal: number, laneH: number): void {
    if (x < -40 || x > this.width + 40) return
    const ctx = this.ctx
    const h = laneH * 1.8
    ctx.strokeStyle = INK
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x, y - h)
    ctx.stroke()
    this.drawMedal(medal, x, y - h - laneH * 0.3, laneH * 1.5)
  }

  private drawAthlete(state: SportsState, event: SportEvent, now: number): void {
    const ctx = this.ctx
    const run = state.run
    const zoom = this.scale / (this.bodyH / BODY_M)
    const bodyH = this.bodyH * zoom
    const x = this.sx(state.distance)
    let lift = 0
    if (state.phase === 'air' && event.id === 'longjump') lift = Math.sin(Math.PI * state.flight) * state.length * 0.25 * this.scale
    const ground = this.ground

    // Speed lines behind a fast runner
    if (state.phase === 'run' && state.speed > 3) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
      ctx.lineWidth = 5
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (let k = 0; k < Math.min(6, state.speed - 2); k++) {
        const y = ground - bodyH * (0.2 + 0.12 * k)
        const len = 30 + ((k * 37 + Math.floor(now / 60)) % 5) * 12
        const sx = x - bodyH * 0.3 - ((k * 23 + now / 6) % 40)
        ctx.moveTo(sx, y)
        ctx.lineTo(sx - len, y)
      }
      ctx.stroke()
    }

    // The kid, cut out of the camera picture, on the runway
    const headTop = run.baseShoulder - run.baseTorso * 0.85
    const scale = bodyH / Math.max(0.15, run.baseFoot - headTop)
    const frameW = this.cameraAspect() * scale
    const left = x - run.centerX * frameW
    const top = ground - run.baseFoot * scale - lift
    drawGroundedPlayer(ctx, this.body, left + frameW / 2, top, scale, state.inZone && state.phase === 'run' ? '#FFE15A' : 'white',
      { light: '#FFDEA2', floor: ground })

    // The javelin rests on the shoulder until the throw
    if (event.id === 'javelin' && (state.phase === 'ready' || state.phase === 'run')) {
      this.drawJavelinAt(x + bodyH * 0.12, ground - bodyH * 0.8 - lift, bodyH * 0.75, -0.35)
    }
  }

  private drawJavelin(state: SportsState): void {
    if (state.phase !== 'air' && state.phase !== 'result') return
    const t = state.phase === 'air' ? state.flight : 1
    const top = state.length * JAVELIN_ARC
    const h = 4 * top * t * (1 - t)
    const x = this.sx(state.from + state.length * t)
    const size = (this.bodyH / BODY_M) * 2.2 * Math.max(0.6, this.scale / (this.bodyH / BODY_M))
    const angle = t >= 1 ? 0.5 : Math.atan2(-4 * top * (1 - 2 * t), state.length)
    // Landed: stuck in the grass, tip down
    const y = this.ground - h * this.scale - (t >= 1 ? size * 0.25 : this.bodyH * 0.8 * (1 - t))
    this.drawJavelinAt(x, y, size, angle)
  }

  /** The javelin picture (tip up-left in the file), turned so its tip points at `angle` (0 right, up negative). */
  private drawJavelinAt(x: number, y: number, size: number, angle: number): void {
    const ctx = this.ctx
    const img = artReady(this.javelin) ? this.javelin : null
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle + Math.PI / 4)
    ctx.scale(-1, 1)
    if (img) {
      ctx.drawImage(img, -size / 2, -size / 2, size, size)
    } else {
      // Stand-in: a striped stick from the lower left to the tip at the upper right (flipped)
      ctx.strokeStyle = '#FF7A59'
      ctx.lineWidth = Math.max(4, size * 0.05)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(size * 0.35, size * 0.35)
      ctx.lineTo(-size * 0.35, -size * 0.35)
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawParticles(f: number): void {
    const ctx = this.ctx
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += 0.008 * f
      p.life -= 0.03 * f
      if (p.life <= 0) {
        this.particles.splice(i, 1)
        continue
      }
      ctx.globalAlpha = p.life
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(this.sx(p.x), this.ground + p.y * this.scale, 5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawMedal(medal: number, x: number, y: number, size: number): void {
    if (medal <= 0) return
    const img = this.medals[medal]
    if (img && artReady(img)) {
      this.ctx.drawImage(img, x - size / 2, y - size / 2, size, size)
      return
    }
    const ctx = this.ctx
    ctx.fillStyle = MEDAL_COLORS[medal]
    ctx.strokeStyle = INK
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(x, y, size * 0.35, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }

  private drawHud(state: SportsState, event: SportEvent, now: number): void {
    const ctx = this.ctx
    const w = this.width
    const h = this.height
    const narrow = w < 600
    // "Bigger text": the HUD fonts grow, and the rows under them move down to match
    const s = textScale()
    const font = (size: number) => BIG_FONT(size * s)
    // The left column (event, try, speed bar) starts below the Back button
    const top = (this.view?.safe.top ?? 0) + BACK_BOTTOM + 6
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    ctx.font = font(narrow ? 30 : 40)
    drawOutlinedText(ctx, eventName(event.id), 20, top, 'white', 7)
    ctx.font = font(20)
    const tryText = state.phase === 'ceremony' ? t('medals') : t('try', { n: state.attempt + 1, total: ATTEMPTS })
    drawOutlinedText(ctx, tryText, 20, top + (narrow ? 36 : 46) * s, '#FFD23F', 5)
    // Speed bar
    const barW = narrow ? 120 : 200
    const barY = top + (narrow ? 66 : 78) * s
    ctx.fillStyle = 'rgba(43, 45, 91, 0.5)'
    ctx.beginPath()
    ctx.roundRect(20, barY, barW, 16, 8)
    ctx.fill()
    const speed = Math.min(1, state.speed / TOP_SPEED)
    ctx.fillStyle = speed > 0.6 ? '#3DDC97' : speed > 0.3 ? '#FFC93C' : '#FF7A59'
    ctx.beginPath()
    ctx.roundRect(20, barY, Math.max(16, barW * speed), 16, 8)
    ctx.fill()

    // Best of this event, top right
    const best = state.bests[event.id]
    if (best > 0) {
      ctx.textAlign = 'right'
      ctx.font = font(22)
      drawOutlinedText(ctx, t('best', { d: formatNumber(best, event.digits) }), w - 20, 20, 'white', 5)
    }

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const big = Math.min(72, w * 0.13) * s
    if (state.phase === 'ready') {
      ctx.font = BIG_FONT(big)
      drawOutlinedText(ctx, eventName(event.id), w / 2, h * 0.32, 'white', 10)
      ctx.font = BIG_FONT(big * 0.5)
      // Seated: the arms do the running
      const hint = t(state.seated ? 'runHintSeated' : 'runHint')
      // A long hint (seated, Serbian, bigger text) shrinks to stay on a narrow screen
      const fit = Math.min(1, (w - 24) / ctx.measureText(hint).width)
      if (fit < 1) ctx.font = BIG_FONT(big * 0.5 * fit)
      drawOutlinedText(ctx, hint, w / 2, h * 0.32 + big * 0.85, '#FFD23F', 7)
    } else if (state.phase === 'run' && state.inZone) {
      const pulse = 1 + Math.sin(now / 90) * 0.06
      ctx.save()
      ctx.translate(w / 2, h * 0.3)
      ctx.scale(pulse, pulse)
      ctx.font = BIG_FONT(big * 1.2)
      const word = cue(event.id, state.seated)
      const fit = Math.min(1, (w - 24) / ctx.measureText(word).width)
      ctx.scale(fit, fit)
      drawOutlinedText(ctx, word, 0, 0, '#FFE15A', 12)
      ctx.restore()
    } else if (state.phase === 'result') {
      const e = state.event
      const medal = state.medal(e, state.last)
      ctx.font = BIG_FONT(big)
      drawOutlinedText(ctx, t('meters', { d: formatNumber(state.last, event.digits) }), w / 2, h * 0.3, 'white', 10)
      this.drawMedal(medal, w / 2, h * 0.3 + big * 1.25, big * 1.4)
      const isBest = state.bests[event.id] === state.last && state.newBest[e]
      if (isBest) {
        ctx.font = BIG_FONT(big * 0.45)
        drawOutlinedText(ctx, t('newBest'), w / 2, h * 0.3 - big * 0.85, '#3DDC97', 6)
      }
    } else if (state.phase === 'ceremony') {
      // Both events with their medal and best distance
      const gap = Math.min(w * 0.4, 320)
      EVENTS.forEach((ev, i) => {
        const x = w / 2 + (i - 0.5) * gap
        const distance = state.roundBest(i)
        const medal = state.medal(i, distance)
        // Names stay apart under bigger text: each fits its column
        const name = eventName(ev.id)
        ctx.font = font(Math.min(30, w * 0.055))
        const fit = Math.min(1, (gap - 12) / ctx.measureText(name).width)
        if (fit < 1) ctx.font = font(Math.min(30, w * 0.055) * fit)
        drawOutlinedText(ctx, name, x, h * 0.2, 'white', 6)
        this.drawMedal(medal, x, h * 0.2 + big * 1.2, big * 1.6)
        if (medal === 0) {
          ctx.font = BIG_FONT(big * 0.4)
          drawOutlinedText(ctx, t('goodTry'), x, h * 0.2 + big * 1.2, '#FFD23F', 5)
        }
        ctx.font = font(Math.min(34, w * 0.065))
        drawOutlinedText(ctx, t('meters', { d: formatNumber(distance, ev.digits) }), x, h * 0.2 + big * 2.3, 'white', 6)
      })
    }
  }
}
