import { playClock } from '../../game/playClock'
import type { BodyLayers } from '../../renderer/body'
import { playerLayers } from '../../renderer/playerLayers'
import { contactShadow } from '../../renderer/grounded'
import { drawPlayer } from '../../renderer/player'
import { artImage, preloadArt, Scene } from '../../game/art'
import { BACK_RIGHT, beginHud, createLayer, drawOutlinedText, FONT_FAMILY, FrameClock, hudScale, INK, NO_INSETS, Shake, type Viewport } from '../../renderer/canvas'
import { formatNumber } from '../../i18n'
import { t, type TextKey } from './text'
import { flashAlpha, particles, textScale } from '../../game/access'
import { drawPlayerMark } from '../../renderer/playerMarks'
import { drawSprite, getSprite } from '../../renderer/sprites'
import { L_FORE, L_SHIN, L_THIGH, L_UPPER, PART_COUNT, R_FORE, R_SHIN, R_THIGH, R_UPPER, TORSO } from '../../pose/poseMatch'
import { drawStickFigure, HEAD, JOINT_COUNT, layoutFigure } from '../dance/figure'
import { TRACK_M, TRIP_MS, type RaceState, type Runner } from './RaceState'

export const BLUE = '#4FA3FF'
export const PINK = '#FF7EB6'
export const COLORS = [BLUE, PINK] as const
const SKIES = [['#8CCBFF', '#E3F3FF'], ['#FFB8D6', '#FFEFF6']] as const
const TRACK = '#E8693F'
const TRACK_DARK = '#C9502C'
const GOLD = '#FFC93C'
const SILVER = '#D9DEE8'
const RAINBOW = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF', '#FF7EB6']
const CROWD = ['#FF7EB6', '#4FA3FF', '#FFD23F', '#3DDC97', '#B57BFF', '#FF9F1C', '#FFFFFF']
const SKIN = ['#F5C9A0', '#D9A273', '#A8754F', '#FFDDBE', '#8A5A3B']

/** Meters of track that fit across the screen. */
const VIEW_M = 13
/** Where the racer stands, as a share of the screen width. */
const RACER_AT = 0.27
/** Top speed for the speed meter, in m/s. */
const METER_MAX = 4.4

const MAX_PARTICLES = 300

const HUD_FONT = `800 30px ${FONT_FAMILY}`
const BADGE_FONT = `800 30px ${FONT_FAMILY}`
const TAG_FONT = `800 26px ${FONT_FAMILY}`
/** Sizes of the text in the lanes, drawn outside beginHud, so they grow with "Bigger text" here. */
const HINT_SIZE = 34
const TAG_SIZE = 26
const BADGE_SIZE = 30
const BANNER_SIZE = 60
const LANE_BANNER_SIZE = 40
/** Seated play: lane texts that tell the kid to run on the spot, lift the knees or jump. */
const SEATED_TEXT: Partial<Record<TextKey, TextKey>> = {
  'hint.run': 'hint.runSeated',
  'hint.knees': 'hint.pump',
  jump: 'handsUp'
}
/** Width of the race time pill in the HUD band, in HUD units. */
const TIME_W = 130
/** The mini track needs this width between the Back button and the time; narrower, it gets a row of its own. */
const MIN_TRACK_W = 200
/** Height of that own row, in HUD units. */
const TRACK_ROW = 44
const DEBUG_FONT = `600 14px ui-monospace, monospace`

/** A lane font of `size` px, times the "Bigger text" factor. */
function laneFont(size: number): string {
  return `800 ${size * textScale()}px ${FONT_FAMILY}`
}

const CONFETTI = 0
const DUST = 1
const SPARKLE = 2

interface Particle {
  active: boolean
  shape: number
  lane: number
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

interface Banner {
  text: string
  color: string
  start: number
  duration: number
}

export class RaceRenderer {
  private width = 0
  private height = 0
  private view: Viewport = { width: 0, height: 0, dpr: 1, safe: NO_INSETS }
  private hudH = 0
  /** A narrow screen: the mini track has a row of its own under Back and the time (HUD units), else 0. */
  private trackRow = 0
  private laneH = 0
  private ppm = 0
  private racerX = 0
  private readonly laneIds: (number | undefined)[] = []
  /** The stadium picture above the track of each lane. */
  private readonly scene = new Scene('race-stadium', null, { wash: 'rgba(255, 255, 255, 0.12)' })
  private crowd: HTMLCanvasElement | null = null
  private crowdW = 0
  private crowdH = 0
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly particles: Particle[] = []
  /** Lane 0, lane 1, whole screen. */
  private readonly banners: Banner[] = [0, 1, 2].map(() => ({ text: '', color: 'white', start: -Infinity, duration: 0 }))
  private flashAt = -Infinity
  private cheerUntil = -Infinity
  /** Lanes on screen: 2, or 1 in the time trial. */
  private readonly lanes: number
  /** The ghost runner's part angles and joints (dance/figure), set each frame. */
  private readonly ghostAngles = new Float32Array(PART_COUNT)
  private readonly ghostJoints = new Float32Array(JOINT_COUNT * 2)

  /** `solo`: the time trial, one lane for Blue and the ghost of the best run. */
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number,
    private readonly solo = false
  ) {
    this.lanes = solo ? 1 : 2
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, shape: 0, lane: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, size: 0, color: '', life: 0, max: 1 })
    }
  }

  private laneTop(i: number): number {
    return this.hudH + i * this.laneH
  }

  /** Where the racers' feet touch the track. */
  private ground(i: number): number {
    return this.laneTop(i) + this.laneH * 0.86
  }

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    const scale = hudScale(view)
    const hudWidth = (view.width - view.safe.left - view.safe.right) / scale
    this.trackRow = hudWidth - (BACK_RIGHT / scale + 24) - (TIME_W + 60) < MIN_TRACK_W ? TRACK_ROW : 0
    this.hudH = view.safe.top + (Math.max(64, Math.min(96, view.height * 0.11)) + this.trackRow) * scale
    this.laneH = (view.height - this.hudH) / this.lanes
    this.ppm = view.width / VIEW_M
    this.racerX = view.width * RACER_AT
    // The finish medals, ready before the first runner gets there
    preloadArt('objects/medal-gold.webp', 'objects/medal-silver.webp')

    this.scene.setLayer(view, (ctx, width, height) => {
      ctx.fillStyle = INK
      ctx.fillRect(0, 0, width, height)
      for (let i = 0; i < this.lanes; i++) {
        const top = this.laneTop(i)
        const trackTop = this.ground(i) - this.laneH * 0.1
        // The foot of the stands, 74 % down the picture, sits on the track; the next lane paints over the rest
        if (!this.scene.paint(ctx, 0, top, width, (trackTop - top) / 0.74, 0.74)) {
          const sky = ctx.createLinearGradient(0, top, 0, top + this.laneH)
          sky.addColorStop(0, SKIES[i][0])
          sky.addColorStop(0.8, SKIES[i][1])
          ctx.fillStyle = sky
          ctx.fillRect(0, top, width, this.laneH)
          // Soft clouds
          ctx.fillStyle = 'rgba(255, 255, 255, 0.6)'
          const s = this.laneH * 0.07
          for (const [px, py] of [[0.18, 0.2], [0.55, 0.12], [0.84, 0.26]]) {
            const cx = px * width + i * width * 0.1
            const cy = top + py * this.laneH
            ctx.beginPath()
            ctx.arc(cx - s, cy, s * 0.8, 0, Math.PI * 2)
            ctx.arc(cx, cy - s * 0.4, s, 0, Math.PI * 2)
            ctx.arc(cx + s, cy, s * 0.75, 0, Math.PI * 2)
            ctx.fill()
          }
        }
        // The running track
        const bottom = top + this.laneH
        ctx.fillStyle = TRACK
        ctx.fillRect(0, trackTop, width, bottom - trackTop)
        ctx.fillStyle = TRACK_DARK
        ctx.fillRect(0, bottom - 8, width, 8)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
        ctx.fillRect(0, trackTop, width, 5)
        ctx.fillRect(0, bottom - 14, width, 4)
        // A band of the player's color on their own side of the screen: Blue left, Pink right
        const edge = i === 0 ? 0 : width
        const band = ctx.createLinearGradient(edge, 0, i === 0 ? 110 : width - 110, 0)
        band.addColorStop(0, COLORS[i] + 'CC')
        band.addColorStop(1, COLORS[i] + '00')
        ctx.fillStyle = band
        ctx.fillRect(i === 0 ? 0 : width - 110, top, 110, this.laneH)
      }
      // Line between the lanes
      ctx.fillStyle = INK
      if (!this.solo) ctx.fillRect(0, this.laneTop(1) - 3, width, 6)
    })

    // A crowd behind a fence, one tile that scrolls
    this.crowdH = this.laneH * 0.2
    this.crowdW = Math.max(200, Math.round(this.laneH * 2.2))
    const crowdView = { width: this.crowdW, height: this.crowdH, dpr: view.dpr }
    let seed = 7
    const rand = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    this.crowd = createLayer(crowdView, (ctx, w, h) => {
      const head = h * 0.17
      for (let row = 0; row < 2; row++) {
        const y = h * (0.3 + row * 0.18)
        const count = Math.round(w / (head * 2.6))
        for (let k = 0; k < count; k++) {
          const x = ((k + (row ? 0.5 : 0) + (rand() - 0.5) * 0.3) / count) * w
          ctx.fillStyle = CROWD[Math.floor(rand() * CROWD.length)]
          ctx.beginPath()
          ctx.ellipse(x, y + head * 1.6, head * 1.1, head * 1.3, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = SKIN[Math.floor(rand() * SKIN.length)]
          ctx.beginPath()
          ctx.arc(x, y, head, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.fillStyle = '#3A3F7A'
      ctx.fillRect(0, h * 0.62, w, h * 0.38)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.fillRect(0, h * 0.62, w, h * 0.06)
      ctx.fillStyle = '#FFD23F'
      for (let x = h * 0.3; x < w; x += h * 1.2) ctx.fillRect(x, h * 0.75, h * 0.6, h * 0.12)
    })
  }

  // ------------------------------------------------------------------ effects

  shakeScreen(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  /** Big text in a lane (0, 1) or across the screen (2). */
  banner(slot: 0 | 1 | 2, text: string, color: string, duration: number): void {
    const b = this.banners[slot]
    b.text = text
    b.color = color
    b.start = playClock.now()
    b.duration = duration
  }

  flash(): void {
    this.flashAt = playClock.now()
  }

  cheer(duration: number): void {
    this.cheerUntil = playClock.now() + duration
  }

  dust(lane: number, speed: number): void {
    const x = this.racerX
    const y = this.ground(lane)
    for (let k = 0, n = particles(3); k < n; k++) {
      this.emit(DUST, lane, x - 10 + Math.random() * 20, y - 4, -1.5 - speed * 0.8 - Math.random() * 2,
        -0.6 - Math.random() * 1.4, 8 + Math.random() * 8, 'rgba(255, 240, 220, 0.8)', 24 + Math.random() * 10)
    }
  }

  sparkle(lane: number, x: number, y: number, count: number, color: string): void {
    for (let k = 0, n = particles(count); k < n; k++) {
      const a = Math.random() * Math.PI * 2
      const v = 2 + Math.random() * 6
      this.emit(SPARKLE, lane, x, y, Math.cos(a) * v, Math.sin(a) * v, 10 + Math.random() * 8, k % 2 ? 'white' : color, 40)
    }
  }

  /** Confetti raining over a lane, or both (lane -1). */
  confetti(lane: number, count: number): void {
    for (let k = 0, n = particles(count); k < n; k++) {
      const l = lane < 0 ? k % 2 : lane
      this.emit(CONFETTI, -1, Math.random() * this.width, this.laneTop(l) - 20 - Math.random() * this.laneH * 0.5,
        (Math.random() - 0.5) * 3, 1 + Math.random() * 3, 8 + Math.random() * 6, RAINBOW[k % RAINBOW.length],
        110 + Math.random() * 60)
    }
  }

  /** Stars bursting from a hurdle the racer jumped over. */
  hurdleSparkle(lane: number): void {
    this.sparkle(lane, this.racerX + this.ppm * 0.3, this.ground(lane) - this.laneH * 0.3, 12, COLORS[lane])
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    for (const b of this.banners) b.start = -Infinity
    this.flashAt = -Infinity
    this.cheerUntil = -Infinity
  }

  private emit(shape: number, lane: number, x: number, y: number, vx: number, vy: number,
    size: number, color: string, life: number): void {
    const p = this.particles.find((p) => !p.active)
    if (!p) return
    p.active = true
    p.shape = shape
    p.lane = lane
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

  render(state: RaceState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    const background = this.scene.layer
    if (background) ctx.drawImage(background, -20, -20, this.width + 40, this.height + 40)

    for (let i = 0; i < this.lanes; i++) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(-20, this.laneTop(i) + (i === 1 ? 3 : 0), this.width + 40, this.laneH - 3)
      ctx.clip()
      this.drawLane(state, i, now, debug)
      this.drawParticles(i, f)
      ctx.restore()
    }
    this.drawParticles(-1, f)
    ctx.restore()

    this.drawHud(state, now)
    for (let i = 0; i < this.lanes; i++) {
      const presence = state.runners[i].presence
      if (state.started && !playClock.stopped && presence < 0.99) this.drawAway(i, presence)
    }
    if (state.slowMotion) this.drawPhotoFrame(now)
    this.drawBanners(now)
    const flash = (now - this.flashAt) / 450
    if (flash >= 0 && flash < 1) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha(0.9 * (1 - flash))})`
      ctx.fillRect(0, 0, this.width, this.height)
    }
  }

  private toScreen(meters: number, r: Runner): number {
    return this.racerX + (meters - r.distance) * this.ppm
  }

  private drawLane(state: RaceState, i: number, now: number, debug: boolean): void {
    const ctx = this.ctx
    const r = state.runners[i]
    const top = this.laneTop(i)
    const ground = this.ground(i)
    const trackTop = ground - this.laneH * 0.1
    const scroll = r.distance * this.ppm

    // Hills far away, then the crowd, both slower than the track
    const hills = getSprite('hills')
    const hillsH = this.laneH * 0.34
    const hillsW = hillsH * (hills.width / hills.height)
    for (let x = -(scroll * 0.2 + i * hillsW * 0.4) % hillsW; x < this.width; x += hillsW) {
      ctx.drawImage(hills, x, trackTop - hillsH + this.crowdH * 0.3, hillsW, hillsH)
    }
    if (this.crowd) {
      const cheering = now < this.cheerUntil
      const bob = cheering ? Math.abs(Math.sin(now / 90)) * this.crowdH * 0.12 : Math.abs(Math.sin(now / 400)) * 2
      for (let x = -(scroll * 0.5) % this.crowdW; x < this.width; x += this.crowdW) {
        ctx.drawImage(this.crowd, x, trackTop - this.crowdH + 2 - bob, this.crowdW, this.crowdH + bob)
      }
    }

    // Marks on the track every 2 m, so the kids see their speed
    const bottom = top + this.laneH
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.lineWidth = 4
    ctx.beginPath()
    const first = Math.floor((r.distance - this.racerX / this.ppm) / 2) * 2
    for (let m = first; m < r.distance + VIEW_M; m += 2) {
      const x = this.toScreen(m, r)
      ctx.moveTo(x, bottom - 22)
      ctx.lineTo(x - 12, bottom - 34)
    }
    ctx.stroke()

    // Start line
    const startX = this.toScreen(0, r)
    if (startX > -20 && startX < this.width + 20) {
      ctx.fillStyle = 'white'
      ctx.fillRect(startX - 6, trackTop + 5, 12, bottom - trackTop - 19)
    }

    // Finish: checkered line on the track and a flag on a pole
    const finishX = this.toScreen(TRACK_M, r)
    if (finishX > -this.laneH && finishX < this.width + this.laneH) this.drawFinish(finishX, top, trackTop, bottom, now)

    // Hurdles
    const size = this.laneH * 0.36
    const hurdle = getSprite('race-hurdle')
    for (let h = 0; h < state.hurdles.length; h++) {
      const x = this.toScreen(state.hurdles[h], r)
      if (x < -size || x > this.width + size) continue
      const knocked = r.knocked[h]
      const footY = ground + size * 0.06
      if (knocked >= 0) {
        const k = Math.min(1, (state.clock - knocked) / 260)
        ctx.save()
        ctx.translate(x + size * 0.4, footY)
        ctx.rotate(k * 1.35)
        ctx.drawImage(hurdle, -size * 0.9, -size, size, size)
        ctx.restore()
      } else {
        ctx.drawImage(hurdle, x - size / 2, footY - size, size, size)
      }
      // The next hurdle shows a bouncing "jump" arrow while it comes close
      const ahead = state.hurdles[h] - r.distance
      if (h === r.nextHurdle && ahead > 0 && ahead < 6 && r.airDur === 0 && Number.isNaN(r.finishTime)) {
        this.drawJumpArrow(state, x, footY - size * 1.05, size, i, now, ahead)
      }
    }

    if (state.ghost) this.drawGhost(state, r, ground, now)
    this.drawRacer(state, i, now)

    // Finish tag over the racer
    if (r.place > 0) this.drawPlace(state, i, now)
    else if (state.started && !playClock.stopped && r.cadence === 0 && state.runners.every((kid) => kid.presence > 0.9)) {
      // Standing still while both can run: tell them how
      const pulse = 1 + Math.sin(now / 160) * 0.06
      const cx = this.width * 0.62
      ctx.save()
      ctx.translate(cx, top + this.laneH * 0.42)
      ctx.font = laneFont(HINT_SIZE)
      const hint = this.text(state, state.clock < 4000 ? 'hint.run' : 'hint.knees')
      // A long hint (bigger text, seated, Serbian) shrinks to stay on the screen
      const fit = Math.min(1, (2 * (this.width - cx) - 24) / ctx.measureText(hint).width)
      ctx.scale(pulse * fit, pulse * fit)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, hint, 0, 0, COLORS[i], 7)
      ctx.restore()
    } else if (!state.started) {
      ctx.font = laneFont(HINT_SIZE)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, t('hint.ready'), this.width * 0.74, top + this.laneH * 0.42, COLORS[i], 7)
    }

    this.drawLaneBadge(state, i)

    if (debug) {
      ctx.font = DEBUG_FONT
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillStyle = INK
      // i18n-ignore
      ctx.fillText(`steps/s ${r.cadence.toFixed(2)}  speed ${r.speed.toFixed(2)} m/s  dist ${r.distance.toFixed(1)}  ` +
        `legs ${r.legsSeen ? 'yes' : 'no'}  knees ${r.kneeUp[0] ? 'U' : '-'}${r.kneeUp[1] ? 'U' : '-'}  ` + // i18n-ignore
        `arms ${r.armUp[0] ? 'U' : '-'}${r.armUp[1] ? 'U' : '-'}  jump ${r.jumpUp ? 'U' : '-'}`, 120, top + 70)
    }
  }

  private drawFinish(x: number, top: number, trackTop: number, bottom: number, now: number): void {
    const ctx = this.ctx
    const cell = 12
    const y0 = trackTop + 5
    const rows = Math.ceil((bottom - 14 - y0) / cell)
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < 2; col++) {
        ctx.fillStyle = (row + col) % 2 ? INK : 'white'
        ctx.fillRect(x - cell + col * cell, y0 + row * cell, cell, Math.min(cell, bottom - 14 - y0 - row * cell))
      }
    }
    // Pole and waving flag, behind the track line
    const poleTop = top + this.laneH * 0.1
    ctx.fillStyle = '#F7F4F0'
    ctx.fillRect(x - 5, poleTop, 10, trackTop - poleTop + 4)
    ctx.fillStyle = GOLD
    ctx.beginPath()
    ctx.arc(x, poleTop, 9, 0, Math.PI * 2)
    ctx.fill()
    const fw = this.laneH * 0.32
    const fh = this.laneH * 0.2
    const n = 6
    const m = 4
    for (let c = 0; c < n; c++) {
      for (let rr = 0; rr < m; rr++) {
        const wave = Math.sin(now / 180 - c * 0.7) * fh * 0.06 * (c / n)
        ctx.fillStyle = (c + rr) % 2 ? INK : 'white'
        ctx.fillRect(x + 5 + (c * fw) / n, poleTop + 6 + wave + (rr * fh) / m, fw / n + 0.5, fh / m + 0.5)
      }
    }
  }

  /** The text of `key`, or its seated variant in seated play. */
  private text(state: RaceState, key: TextKey): string {
    return t((state.seated && SEATED_TEXT[key]) || key)
  }

  private drawJumpArrow(state: RaceState, x: number, y: number, size: number, lane: number, now: number, ahead: number): void {
    const ctx = this.ctx
    const near = ahead < 3
    const bounce = Math.abs(Math.sin(now / (near ? 110 : 200))) * size * 0.14
    const s = size * (near ? 0.36 : 0.28)
    const ay = y - bounce
    ctx.beginPath()
    ctx.moveTo(x, ay - s)
    ctx.lineTo(x + s * 0.9, ay)
    ctx.lineTo(x + s * 0.35, ay)
    ctx.lineTo(x + s * 0.35, ay + s * 0.7)
    ctx.lineTo(x - s * 0.35, ay + s * 0.7)
    ctx.lineTo(x - s * 0.35, ay)
    ctx.lineTo(x - s * 0.9, ay)
    ctx.closePath()
    ctx.fillStyle = COLORS[lane]
    ctx.fill()
    ctx.lineWidth = 5
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'white'
    ctx.stroke()
    if (near) {
      ctx.font = laneFont(TAG_SIZE)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, this.text(state, 'jump'), x, ay - s - 22 * textScale(), 'white', 6)
    }
  }

  private drawRacer(state: RaceState, i: number, now: number): void {
    const r = state.runners[i]
    if (!r.calibrated) return
    const ctx = this.ctx
    const ground = this.ground(i)
    const racerH = this.laneH * 0.64
    const jump = state.jumpHeight(r)
    // Like Metro Dash, the track shows jump height even when the feet are off camera.
    contactShadow(ctx, this.racerX, ground, racerH * 0.21 * (1 - 0.45 * jump), 1 - 0.7 * jump)

    // Speed lines behind a fast racer
    if (r.speed > 1.5) {
      const n = Math.min(6, Math.floor(r.speed * 1.4))
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
      ctx.lineWidth = 5
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (let k = 0; k < n; k++) {
        const y = ground - racerH * (0.2 + 0.11 * k) - jump * this.laneH * 0.16
        const len = 30 + ((k * 37 + Math.floor(now / 60)) % 5) * 12
        const x = this.racerX - racerH * 0.32 - ((k * 23 + now / 6) % 40)
        ctx.moveTo(x, y)
        ctx.lineTo(x - len, y)
      }
      ctx.stroke()
    }

    // The kid, cut out of the camera image, standing on the track
    const aspect = this.cameraAspect()
    const headTop = r.baseShoulder - r.baseTorso * 0.85
    const scale = racerH / Math.max(0.15, r.baseFoot - headTop)
    const frameW = aspect * scale
    const lift = jump * this.laneH * 0.16
    const left = this.racerX - r.drawX * frameW
    const top = ground - r.baseFoot * scale - lift
    // Keep the lane clip, but only cut halfway to the other kid without their masks.
    // A paused frame can have fresh masks but no numbered players. Screen order is
    // not lane order after a crossing. Keep the assignment from the last live frame.
    const frame = this.body.frame
    if (frame?.players?.[i]) this.laneIds[i] = frame.players[i]?.id
    const slot = frame && !frame.players && !this.body.heldMasks
      ? frame.people.findIndex(p => p.id === this.laneIds[i]) : i
    const own = this.solo || slot < 0 ? null : playerLayers(this.body, slot)
    const other = state.runners[1 - i]
    const apart = this.solo ? Infinity : Math.abs(r.drawX - other.drawX) * frameW * 0.5
    const half = Math.min(racerH * 0.6, Math.max(racerH * 0.22, apart))

    ctx.save()
    ctx.beginPath()
    ctx.rect(own ? 0 : this.racerX - half, this.laneTop(i) - 10, own ? this.width : half * 2, this.laneH + 10)
    ctx.clip()
    if (state.isTripped(r)) {
      const k = (r.trippedUntil - state.clock) / TRIP_MS
      ctx.translate(this.racerX, ground)
      ctx.rotate(Math.sin(k * Math.PI) * 0.35)
      ctx.translate(-this.racerX, -ground)
    }
    drawPlayer(ctx, own ?? this.body, left + frameW / 2, top, scale, COLORS[i], { light: '#FFDEA2' })
    ctx.restore()

    if (state.isTripped(r)) {
      // Dizzy stars
      for (let s = 0; s < 3; s++) {
        const a = now / 150 + (s * Math.PI * 2) / 3
        drawSprite(ctx, 'star', this.racerX + Math.cos(a) * racerH * 0.18,
          ground - racerH * 1.0 + Math.sin(a) * racerH * 0.05, racerH * 0.12)
      }
    }
  }

  /**
   * Time trial: the best run so far as a see-through stick runner (dance/figure) in the lane,
   * where it was at this time of that run. It hops over the hurdles.
   */
  private drawGhost(state: RaceState, r: Runner, ground: number, now: number): void {
    const meters = state.ghostDistance
    const x = this.toScreen(meters, r)
    const size = this.laneH * 0.6
    if (x < -size || x > this.width + size) return
    let hop = 0
    for (const h of state.hurdles) {
      const d = Math.abs(meters - h)
      if (d < 0.8) hop = Math.max(hop, Math.cos((d / 0.8) * (Math.PI / 2)))
    }
    // Legs and arms swing a full stride every 2 m, opposite to each other; the body leans forward
    const running = meters < TRACK_M
    const s = running ? Math.sin(meters * Math.PI) : 0
    const a = this.ghostAngles
    a[L_THIGH] = 0.65 * s
    a[R_THIGH] = -0.65 * s
    a[L_SHIN] = a[L_THIGH] > 0 ? a[L_THIGH] * 0.2 : a[L_THIGH] * 1.8
    a[R_SHIN] = a[R_THIGH] > 0 ? a[R_THIGH] * 0.2 : a[R_THIGH] * 1.8
    a[L_UPPER] = -0.7 * s
    a[R_UPPER] = 0.7 * s
    a[L_FORE] = a[L_UPPER] + 1.3
    a[R_FORE] = a[R_UPPER] + 1.3
    a[TORSO] = Math.PI - (running ? 0.18 : 0)
    layoutFigure(this.ghostJoints, a, size, x, ground - hop * this.laneH * 0.14)
    const ctx = this.ctx
    ctx.globalAlpha = 0.5 + Math.sin(now / 300) * 0.08
    drawStickFigure(ctx, this.ghostJoints, size, 'white')
    ctx.globalAlpha = 1
    ctx.font = laneFont(TAG_SIZE)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, t('ghost'), x, this.ghostJoints[HEAD * 2 + 1] - size * 0.2, 'white', 5)
  }

  private drawPlace(state: RaceState, i: number, now: number): void {
    const ctx = this.ctx
    const r = state.runners[i]
    const top = this.laneTop(i)
    const x = this.racerX + this.laneH * 0.62
    const y = top + this.laneH * 0.38
    const pop = 1 + Math.max(0, Math.sin(now / 180)) * 0.08
    // Time trial: a trophy for a run faster than the ghost, or for the first run
    const winner = this.solo ? state.ghost === null || r.finishTime < state.ghost.time : r.place === 1
    if (winner) {
      const t = this.laneH * 0.5 * pop
      drawSprite(ctx, 'race-trophy', x + this.laneH * 0.75, y + Math.sin(now / 200) * 6, t, Math.sin(now / 300) * 0.1)
    }
    const rad = this.laneH * 0.13 * pop
    const medal = artImage(winner ? 'objects/medal-gold.webp' : 'objects/medal-silver.webp')
    if (medal) {
      // The medal disc sits at about two thirds down the picture, under the ribbon
      const size = rad * 3.6
      ctx.drawImage(medal, x - size / 2, y - size * 0.65, size, size)
    } else {
      ctx.beginPath()
      ctx.arc(x, y, rad, 0, Math.PI * 2)
      ctx.fillStyle = winner ? GOLD : SILVER
      ctx.fill()
      ctx.lineWidth = 6
      ctx.strokeStyle = 'white'
      ctx.stroke()
    }
    ctx.font = laneFont(BADGE_SIZE)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, t(this.solo ? 'done' : winner ? 'first' : 'second'), x, y + 2, 'white', 6)
    ctx.font = laneFont(TAG_SIZE)
    drawOutlinedText(ctx, t('seconds', { t: formatNumber(r.finishTime, 1) }), x, y + rad + 24 * textScale(), COLORS[i], 6)
  }

  private drawLaneBadge(state: RaceState, i: number): void {
    const ctx = this.ctx
    const r = state.runners[i]
    // Each kid's badge sits on the side of the screen where they stand
    const right = i === 1
    const x = right ? this.width - 40 : 40
    const y = this.laneTop(i) + 40
    // The player's shape (Blue circle, Pink triangle), so the lanes differ without color too
    drawPlayerMark(ctx, i, x, y, i === 0 ? 31 : 36)
    ctx.font = BADGE_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, String(i + 1), x, y + (i === 0 ? 2 : 8), 'white', 5)
    // "Left" or "Right" with an arrow to that side, under the badge; nobody to tell apart in the time trial
    const ly = y + 50
    if (!this.solo) {
      const tip = right ? x + 30 : x - 30
      const back = right ? x + 14 : x - 14
      ctx.beginPath()
      ctx.moveTo(tip, ly)
      ctx.lineTo(back, ly - 11)
      ctx.lineTo(back, ly + 11)
      ctx.closePath()
      ctx.fillStyle = COLORS[i]
      ctx.fill()
      ctx.lineWidth = 3
      ctx.strokeStyle = 'white'
      ctx.stroke()
      ctx.font = laneFont(TAG_SIZE)
      ctx.textAlign = right ? 'right' : 'left'
      drawOutlinedText(ctx, t(right ? 'right' : 'left'), right ? back - 6 : back + 6, ly + 1, COLORS[i], 5)
    }

    // Speed meter: fills up when the kid runs faster
    const w = Math.min(220, this.width * 0.18)
    const h = 22
    const mx = right ? x - 40 - w : x + 40
    const my = y - h / 2
    ctx.beginPath()
    ctx.roundRect(mx - 3, my - 3, w + 6, h + 6, h / 2 + 3)
    ctx.fillStyle = INK
    ctx.fill()
    const fill = Math.min(1, r.speed / METER_MAX)
    if (fill > 0.02) {
      ctx.beginPath()
      ctx.roundRect(mx, my, Math.max(h, w * fill), h, h / 2)
      ctx.fillStyle = fill > 0.75 ? GOLD : COLORS[i]
      ctx.fill()
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
      ctx.fillRect(mx + h / 2, my + 3, Math.max(0, w * fill - h), h * 0.25)
    }
  }

  private drawParticles(lane: number, f: number): void {
    const ctx = this.ctx
    for (const p of this.particles) {
      if (!p.active || p.lane !== lane) continue
      p.life -= f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      const drag = p.shape === CONFETTI ? 0.985 : 0.93
      p.vx *= Math.pow(drag, f)
      p.vy = p.vy * Math.pow(drag, f) + (p.shape === CONFETTI ? 0.06 : p.shape === DUST ? -0.02 : 0.05) * f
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
      } else if (p.shape === DUST) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (1.4 - a * 0.4), 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.scale(Math.cos(p.rot * 3), 1)
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        ctx.restore()
      }
    }
    ctx.globalAlpha = 1
  }

  private drawHud(state: RaceState, now: number): void {
    const ctx = this.ctx
    const { width, scale } = beginHud(ctx, this.view)
    const band = (this.hudH - this.view.safe.top) / scale - this.trackRow
    // The time sits in the middle of the band; the mini track right of the Back button, or in
    // a row of its own under the band on a narrow screen
    const mid = band / 2
    const trackMid = this.trackRow ? band + this.trackRow / 2 - 4 : mid
    const timeW = TIME_W
    const x0 = this.trackRow ? 34 : BACK_RIGHT / scale + 24
    const x1 = this.trackRow ? width - 60 : width - timeW - 60
    const barH = 14

    // Mini track: where both racers are on the way to the finish
    ctx.beginPath()
    ctx.roundRect(x0 - 10, trackMid - barH / 2 - 3, x1 - x0 + 20, barH + 6, barH)
    ctx.fillStyle = TRACK
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.fillStyle = 'white'
    for (const h of state.hurdles) {
      const hx = x0 + (h / TRACK_M) * (x1 - x0)
      ctx.fillRect(hx - 2, trackMid - barH / 2, 4, barH)
    }
    // Checkered flag at the end
    const cell = 8
    for (let c = 0; c < 3; c++) {
      for (let rr = 0; rr < 4; rr++) {
        ctx.fillStyle = (c + rr) % 2 ? INK : 'white'
        ctx.fillRect(x1 + 14 + c * cell, trackMid - cell * 2 + rr * cell, cell, cell)
      }
    }
    ctx.font = TAG_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (state.ghost) {
      // The ghost of the best run, see-through
      const gx = x0 + Math.min(1, state.ghostDistance / TRACK_M) * (x1 - x0)
      ctx.globalAlpha = 0.6
      ctx.beginPath()
      ctx.arc(gx, trackMid + 6, 14, 0, Math.PI * 2)
      ctx.fillStyle = 'white'
      ctx.fill()
      ctx.lineWidth = 3
      ctx.strokeStyle = INK
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    for (let i = this.lanes - 1; i >= 0; i--) {
      const r = state.runners[i]
      const mx = x0 + Math.min(1, r.distance / TRACK_M) * (x1 - x0)
      const my = trackMid + (i === 0 ? -6 : 6)
      const leading = this.solo ? r.distance > state.ghostDistance + 0.5 : r.distance > state.runners[1 - i].distance + 0.5
      const rad = leading ? 19 + Math.sin(now / 150) * 1.5 : 16
      // The player's shape (Blue circle, Pink triangle) with its number
      const pink = i === 1
      drawPlayerMark(ctx, i, mx, my, pink ? rad * 1.35 : rad * 1.2, COLORS[i], 'white')
      drawOutlinedText(ctx, String(i + 1), mx, my + (pink ? rad * 0.3 : 1), 'white', 4)
    }

    // Race time
    const tx = width - timeW / 2 - 20
    ctx.beginPath()
    ctx.roundRect(tx - timeW / 2, mid - 24, timeW, 48, 24)
    ctx.fillStyle = 'white'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = GOLD
    ctx.stroke()
    ctx.font = HUD_FONT
    ctx.fillStyle = INK
    // The time stops when the last racer crosses the line
    const [a, b] = state.runners
    const end = (this.solo ? a.finishTime : Math.max(a.finishTime, b.finishTime)) * 1000
    ctx.fillText(formatNumber((Number.isNaN(end) ? state.clock : end) / 1000, 1), tx, mid + 2)
    ctx.restore()
  }

  private drawAway(i: number, presence: number): void {
    const ctx = this.ctx
    ctx.globalAlpha = 1 - presence
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.fillRect(0, this.laneTop(i), this.width, this.laneH)
    ctx.font = laneFont(LANE_BANNER_SIZE)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, t('comeBack'), this.width / 2, this.laneTop(i) + this.laneH / 2, COLORS[i], 7)
    ctx.globalAlpha = 1
  }

  /** Slow motion: dark bars at the top and bottom like a movie. */
  private drawPhotoFrame(now: number): void {
    const ctx = this.ctx
    const bar = this.height * 0.06
    ctx.fillStyle = 'rgba(20, 20, 40, 0.85)'
    ctx.fillRect(0, this.hudH, this.width, bar)
    ctx.fillRect(0, this.height - bar, this.width, bar)
    ctx.font = laneFont(TAG_SIZE)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // One gold/white and red-dot cycle lasts 2π × 120 ≈ 750 ms, under 3 blinks a second
    const blink = Math.sin(now / 120) > 0
    drawOutlinedText(ctx, t('photoFinish'), this.width / 2, this.hudH + bar / 2, blink ? GOLD : 'white', 5)
    ctx.fillStyle = '#FF4D4D'
    if (blink) {
      ctx.beginPath()
      ctx.arc(30, this.height - bar / 2, 9, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  private drawBanners(now: number): void {
    const ctx = this.ctx
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let slot = 0; slot < 3; slot++) {
      const b = this.banners[slot]
      const k = (now - b.start) / b.duration
      if (!(k >= 0 && k < 1)) continue
      const x = slot === 2 ? this.width / 2 : this.width * 0.62
      const y = slot === 2 ? this.hudH + this.laneH : this.laneTop(slot) + this.laneH * 0.3
      const grow = k < 0.12 ? 0.6 + (k / 0.12) * 0.4 : 1
      ctx.globalAlpha = k < 0.75 ? 1 : (1 - k) / 0.25
      ctx.font = laneFont(slot === 2 ? BANNER_SIZE : LANE_BANNER_SIZE)
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(grow, grow)
      drawOutlinedText(ctx, b.text, 0, 0, b.color, 8)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }
}
