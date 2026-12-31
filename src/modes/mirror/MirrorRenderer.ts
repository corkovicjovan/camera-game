import { playClock } from '../../game/playClock'
import { LM } from '../../pose/PoseDetector'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { Scene } from '../../game/art'
import { flashAlpha, particles, textScale } from '../../game/access'
import { drawPlayerMark } from '../../renderer/playerMarks'
import { BACK_BOTTOM, BACK_RIGHT, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, Shake, type Viewport } from '../../renderer/canvas'
import { drawSprite } from '../../renderer/sprites'
import {
  BEAT_MS, FREEZE_MS, RESULT_MS, type Grade, type MirrorState
} from './MirrorState'
import { L_THIGH, LIMB_JOINTS, PART_COUNT, R_SHIN } from '../../pose/poseMatch'
import { drawDancer, JOINT_COUNT as FIGURE_JOINTS, layoutFigure } from '../dance/figure'
import { MID_HIP, MID_SHOULDER } from './pose'
import { playerName } from '../../i18n'
import { t as danceText } from '../dance/text'
import { t } from './text'

export const BLUE = '#4FA3FF'
export const PINK = '#FF7EB6'
export const COLORS = [BLUE, PINK] as const
const DEEP = ['#2569C9', '#D9407F'] as const
/** Copy the Coach: the coach's color. */
const COACH = '#8E7CFF'
const COACH_DEEP = '#5B47D6'
const GREEN = '#3DDC97'
const YELLOW = '#FFD23F'
const ORANGE = '#FF9F1C'
const RAINBOW = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF', '#FF7EB6']

const GRADE_COLOR: Record<Grade, string> = { great: GREEN, good: YELLOW, try: 'white' }
const GRADE_KEY = { great: 'grade.great', good: 'grade.good', try: 'grade.try' } as const satisfies Record<Grade, string>

/** Lines of the ghost body: the scored parts, then shoulders, hips and the torso sides. */
const EXTRA_BONES: [number, number][] = [
  [LM.leftShoulder, LM.rightShoulder], [LM.leftHip, LM.rightHip],
  [LM.leftShoulder, LM.leftHip], [LM.rightShoulder, LM.rightHip]
]
/** Joints that frame the pose on the photo card. */
const CARD_JOINTS = [
  LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftElbow, LM.rightElbow, LM.leftWrist, LM.rightWrist,
  LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle
]
/** A part scoring at least this turns green on the ghost. */
const PART_MATCHED = 0.6

const MAX_PARTICLES = 220
const MAX_POPUPS = 8

/** A turn ribbon narrower than this between the badges gets a row of its own under them. */
const MIN_RIBBON = 300
/** A HUD font of `size` px, bigger with "Bigger text". */
function hudFont(size: number): string {
  return `800 ${Math.round(size * textScale())}px ${FONT_FAMILY}`
}

const COUNT_FONT = `900 170px ${FONT_FAMILY}`
const FREEZE_FONT = `900 120px ${FONT_FAMILY}`
const GRADE_FONT = `900 84px ${FONT_FAMILY}`

interface Particle {
  active: boolean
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
  /** Where it flies: the score badge. */
  toX: number
  toY: number
  text: string
  color: string
  start: number
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function easeOutBack(k: number): number {
  const c = 1.7
  const t = k - 1
  return 1 + (c + 1) * t * t * t + c * t * t
}

export class MirrorRenderer {
  private width = 0
  private height = 0
  private readonly scene = new Scene('mirror-studio', null, { wash: 'rgba(255, 255, 255, 0.15)' })
  private spotlight: HTMLCanvasElement | null = null
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly particles: Particle[] = []
  private readonly popups: Popup[] = []
  /** Eased 0-1 light on each side: 1 for the player whose move it is. */
  private readonly light = [1, 0]
  /** Eased green of each ghost part. */
  private readonly partGreen = new Float32Array(PART_COUNT + EXTRA_BONES.length)
  private flashStart = -Infinity
  /** Copy the Coach: the coach figure's joints, laid out each frame. */
  private readonly coachJoints = new Float32Array(FIGURE_JOINTS * 2)

  /** `solo`: Copy the Coach, with Blue on the whole screen and the coach figure as the leader. */
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number,
    private readonly solo = false
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, size: 0, color: '', life: 0, max: 1 })
    }
    for (let i = 0; i < MAX_POPUPS; i++) {
      this.popups.push({ active: false, x: 0, y: 0, toX: 0, toY: 0, text: '', color: '', start: 0 })
    }
  }

  /** Middle of a side on screen: of its half, or of the whole screen in solo. */
  private sideCenter(side: number): number {
    return this.solo ? this.width / 2 : side * (this.width / 2) + this.width / 4
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.scene.setLayer(view, (ctx, width, height) => {
      if (!this.scene.paint(ctx, 0, 0, width, height, 0.4)) {
        // A soft photo studio: lilac wall, warm floor
        const wall = ctx.createLinearGradient(0, 0, 0, height)
        wall.addColorStop(0, '#D9CCFF')
        wall.addColorStop(0.62, '#F3ECFF')
        wall.addColorStop(0.63, '#FFE6C7')
        wall.addColorStop(1, '#FFD7A8')
        ctx.fillStyle = wall
        ctx.fillRect(0, 0, width, height)
        // Twinkles on the wall
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
        for (let k = 0; k < 26; k++) {
          const x = ((k * 0.618) % 1) * width
          const y = ((k * 0.377) % 1) * height * 0.58
          const s = 4 + (k % 3) * 3
          ctx.fillRect(x - s / 2, y - 1.5, s, 3)
          ctx.fillRect(x - 1.5, y - s / 2, 3, s)
        }
      }
      if (this.solo) return
      // Each side gets a band of its color along the outer edge
      const band = Math.min(width * 0.1, 110)
      const sides = ['rgba(79, 163, 255, ', 'rgba(255, 126, 182, ']
      for (let i = 0; i < 2; i++) {
        const edge = i === 0 ? 0 : width
        const g = ctx.createLinearGradient(edge, 0, i === 0 ? band : width - band, 0)
        g.addColorStop(0, sides[i] + '0.5)')
        g.addColorStop(1, sides[i] + '0)')
        ctx.fillStyle = g
        ctx.fillRect(i === 0 ? 0 : width - band, 0, band, height)
      }
      // Middle line between the two sides
      ctx.strokeStyle = 'rgba(43, 45, 91, 0.25)'
      ctx.lineWidth = 6
      ctx.setLineDash([18, 16])
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(width / 2, 0)
      ctx.lineTo(width / 2, height)
      ctx.stroke()
    }, { margin: 20, opaque: true })
    // One spotlight cone for half the screen, drawn on whichever side has the turn
    this.spotlight = createLayer({ width: view.width / 2, height: view.height, dpr: view.dpr }, (ctx, width, height) => {
      const g = ctx.createRadialGradient(width / 2, -height * 0.15, 0, width / 2, -height * 0.15, height * 1.15)
      g.addColorStop(0, 'rgba(255, 250, 220, 0.85)')
      g.addColorStop(0.55, 'rgba(255, 250, 220, 0.35)')
      g.addColorStop(1, 'rgba(255, 250, 220, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(width * 0.35, 0)
      ctx.lineTo(width * 0.65, 0)
      ctx.lineTo(width * 1.05, height)
      ctx.lineTo(-width * 0.05, height)
      ctx.closePath()
      ctx.fill()
    })
  }

  // ------------------------------------------------------------------ effects

  shakeScreen(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  flash(): void {
    this.flashStart = playClock.now()
  }

  /** Confetti from the middle of one side. */
  confetti(side: 0 | 1, count: number): void {
    const x = this.sideCenter(side)
    const y = this.height * 0.36
    count = particles(count)
    for (let i = 0; i < count; i++) {
      const p = this.particles.find((p) => !p.active)
      if (!p) return
      const a = Math.random() * Math.PI * 2
      const v = 3 + Math.random() * 9
      p.active = true
      p.x = x
      p.y = y
      p.vx = Math.cos(a) * v
      p.vy = Math.sin(a) * v - 5
      p.rot = Math.random() * Math.PI
      p.vr = (Math.random() - 0.5) * 0.4
      p.size = 8 + Math.random() * 7
      p.color = RAINBOW[i % RAINBOW.length]
      p.life = p.max = 70 + Math.random() * 30
    }
  }

  /** Points that fly from one side to that player's score badge. */
  popup(side: 0 | 1, text: string, color: string, y: number): void {
    const p = this.popups.find((p) => !p.active)
    if (!p) return
    p.active = true
    p.x = this.sideCenter(side)
    p.y = y
    p.toX = side === 0 ? 54 : this.width - 54
    p.toY = 54
    p.text = text
    p.color = color
    p.start = playClock.now()
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    for (const p of this.popups) p.active = false
    this.flashStart = -Infinity
  }

  // ------------------------------------------------------------------ frame

  render(state: MirrorState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    const { width, height } = this
    const half = width / 2
    const { phase } = state
    const playing = state.running && !state.finished

    // The side whose move it is gets the light
    const leaderMoves = phase === 'show' || phase === 'pose' || phase === 'freeze'
    const active = leaderMoves ? state.leader : state.copier
    for (let i = 0; i < 2; i++) {
      const target = !state.running ? 0.5 : i === active ? 1 : 0
      this.light[i] += (target - this.light[i]) * Math.min(1, 0.12 * f)
    }

    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    const background = this.scene.layer
    if (background) drawLayer(ctx, background, -20, -20)
    if (this.spotlight && this.solo) {
      drawLayer(ctx, this.spotlight, (width - half) / 2, 0)
    } else if (this.spotlight) {
      for (let i = 0; i < 2; i++) {
        if (this.light[i] < 0.02) continue
        ctx.globalAlpha = this.light[i]
        drawLayer(ctx, this.spotlight, i * half, 0)
      }
      ctx.globalAlpha = 1
    }

    // Each kid glows in their color on their own side
    const rect = coverRect(width, height, this.cameraAspect())
    for (let i = 0; i < (this.solo ? 1 : 2); i++) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(i * half - (i === 0 ? 40 : 0), -40, this.solo ? width + 80 : half + 40, height + 80)
      ctx.clip()
      drawGroundedPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, COLORS[i],
        { light: '#E5C8FF', floor: 'standing', slot: i })
      ctx.restore()
    }

    if (this.solo) {
      // Copy the Coach: the coach dances in front of a veil, then Blue's frame lights up
      if (playing && leaderMoves) this.drawCoach(state, now)
      else if (state.running) this.drawFrame(0, 0, width, now)
    } else {
      // The waiting side is dimmed a little, the active side gets a thick frame in its color
      for (let i = 0; i < 2; i++) {
        const dim = (1 - this.light[i]) * (state.running ? 1 : 0)
        if (dim > 0.02) {
          ctx.fillStyle = `rgba(43, 45, 91, ${0.22 * dim})`
          ctx.fillRect(i * half, 0, half, height)
        }
        if (state.running) this.drawFrame(i, i * half, half, now)
      }
    }

    if (playing) {
      if ((phase === 'show' || phase === 'pose') && !this.solo) this.drawLeaderStar(state, now)
      if (phase === 'copy' || phase === 'result') this.drawGhost(state, f)
      if (phase !== 'show' && phase !== 'pose') this.drawCard(state, now)
      if (phase === 'pose') this.drawCount(state)
      if (phase === 'copy') this.drawMeter(state, now)
      if (phase === 'result') this.drawGrade(state)
    }
    if (debug) this.drawDebug(state)
    this.drawParticles(f)
    ctx.restore()

    this.drawFlash(state, now)
    this.drawHud(state, now)
    this.drawPopups(now)
    if (state.running && state.presence < 0.99) this.drawAway(state.presence, state.active)
  }

  /** A thick pulsing frame in the player's color while it is their move. */
  private drawFrame(i: number, x: number, w: number, now: number): void {
    if (this.light[i] <= 0.02) return
    const ctx = this.ctx
    const pulse = 0.75 + Math.sin(now / 180) * 0.25
    ctx.globalAlpha = this.light[i] * pulse
    ctx.strokeStyle = COLORS[i]
    ctx.lineWidth = 16
    ctx.strokeRect(x + 8, 8, w - 16, this.height - 16)
    ctx.globalAlpha = 1
  }

  /** Copy the Coach: the coach figure in the middle, in front of a light veil over the camera picture. */
  private drawCoach(state: MirrorState, now: number): void {
    const ctx = this.ctx
    const { width, height } = this
    ctx.fillStyle = 'rgba(243, 236, 255, 0.6)'
    ctx.fillRect(0, 0, width, height)
    const size = Math.min(height * 0.6, width * 0.75)
    // A little bounce on the beat while the coach waits
    const bounce = state.phase === 'show' ? Math.abs(Math.sin(now / 250)) * size * 0.015 : 0
    layoutFigure(this.coachJoints, state.coach, size, width / 2, height * 0.95 - bounce)
    drawDancer(ctx, this.coachJoints, size, state.phase === 'show' ? COACH : state.coachPose.color)
  }

  /** A bobbing star over the leader's head while they get ready. */
  private drawLeaderStar(state: MirrorState, now: number): void {
    const p = state.players[state.leader]
    if (!p.hasPose || !p.seen[LM.nose]) return
    const torso = this.torso(p.drawn)
    const size = Math.max(54, torso * 0.55)
    const x = p.drawn[LM.nose * 2]
    const y = p.drawn[LM.nose * 2 + 1] - torso * 0.75 + Math.sin(now / 220) * 8
    drawSprite(this.ctx, 'star', x, y, size, Math.sin(now / 300) * 0.2)
  }

  private torso(joints: Float32Array): number {
    const dx = joints[MID_SHOULDER * 2] - joints[MID_HIP * 2]
    const dy = joints[MID_SHOULDER * 2 + 1] - joints[MID_HIP * 2 + 1]
    return Math.max(20, Math.hypot(dx, dy))
  }

  /** The leader's frozen pose, laid over the copier: same torso size and middle. */
  private drawGhost(state: MirrorState, f: number): void {
    const copier = state.players[state.copier]
    const frozen = state.frozen
    const seen = state.frozenSeen
    if (!copier.hasPose || !copier.seen[MID_SHOULDER] || !copier.seen[MID_HIP]) return
    if (!seen[MID_SHOULDER] || !seen[MID_HIP]) return
    const drawn = copier.drawn
    const scale = Math.min(2.5, Math.max(0.4, this.torso(drawn) / this.torso(frozen)))
    const fromX = (frozen[MID_SHOULDER * 2] + frozen[MID_HIP * 2]) / 2
    const fromY = (frozen[MID_SHOULDER * 2 + 1] + frozen[MID_HIP * 2 + 1]) / 2
    const toX = (drawn[MID_SHOULDER * 2] + drawn[MID_HIP * 2]) / 2
    const toY = (drawn[MID_SHOULDER * 2 + 1] + drawn[MID_HIP * 2 + 1]) / 2
    const torso = this.torso(frozen) * scale
    const ctx = this.ctx
    const lineWidth = Math.max(12, torso * 0.17)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // Sitting down the torso does not count (it would score as free, so always green): keep it white
    const torsoScore = state.seated ? -1 : state.partScores[PART_COUNT - 1]
    const count = PART_COUNT - 1 + EXTRA_BONES.length
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < count; k++) {
        let a: number, b: number, score: number
        if (k < PART_COUNT - 1) {
          ;[a, b] = LIMB_JOINTS[k]
          score = state.partScores[k]
        } else {
          ;[a, b] = EXTRA_BONES[k - PART_COUNT + 1]
          score = torsoScore
        }
        if (!seen[a] || !seen[b]) continue
        // Sitting down, the legs do not count, so the ghost leaves them out
        if (state.seated && k >= L_THIGH && k <= R_SHIN) continue
        if (pass === 0) {
          // Ease each part toward green or white, so the colors do not flicker
          const target = score >= PART_MATCHED ? 1 : 0
          this.partGreen[k] += (target - this.partGreen[k]) * Math.min(1, 0.2 * f)
          ctx.strokeStyle = 'rgba(43, 45, 91, 0.45)'
          ctx.lineWidth = lineWidth + 8
        } else {
          const g = this.partGreen[k]
          ctx.strokeStyle = g > 0.5 ? `rgba(61, 220, 151, ${0.6 + g * 0.3})` : 'rgba(255, 255, 255, 0.78)'
          ctx.lineWidth = lineWidth
        }
        ctx.beginPath()
        ctx.moveTo(toX + (frozen[a * 2] - fromX) * scale, toY + (frozen[a * 2 + 1] - fromY) * scale)
        ctx.lineTo(toX + (frozen[b * 2] - fromX) * scale, toY + (frozen[b * 2 + 1] - fromY) * scale)
        ctx.stroke()
      }
    }
    if (seen[LM.nose]) {
      const hx = toX + (frozen[LM.nose * 2] - fromX) * scale
      const hy = toY + (frozen[LM.nose * 2 + 1] - fromY) * scale
      ctx.beginPath()
      ctx.arc(hx, hy, torso * 0.26, 0, Math.PI * 2)
      ctx.lineWidth = lineWidth * 0.5 + 8
      ctx.strokeStyle = 'rgba(43, 45, 91, 0.45)'
      ctx.stroke()
      ctx.lineWidth = lineWidth * 0.5
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.stroke()
    }
  }

  /** The leader's pose as a photo card on the leader's side, near the top outer corner. */
  private drawCard(state: MirrorState, now: number): void {
    const ctx = this.ctx
    const half = this.width / 2
    const leader = state.leader
    const frozen = state.frozen
    const seen = state.frozenSeen
    const w = Math.min(half * (this.solo ? 0.6 : 0.42), this.height * 0.27, 230)
    const h = w * 1.18
    const x = leader === 0 ? 22 + w / 2 : this.width - 22 - w / 2
    const y = 112 + h / 2
    const t = state.phase === 'freeze' ? state.phaseTime / 400 : 1
    const grow = t >= 1 ? 1 : Math.max(0, easeOutBack(t))
    if (grow <= 0) return

    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(leader === 0 ? -0.06 : 0.06)
    ctx.scale(grow, grow)
    ctx.shadowColor = 'rgba(43, 45, 91, 0.35)'
    ctx.shadowBlur = 14
    ctx.shadowOffsetY = 6
    roundRect(ctx, -w / 2, -h / 2, w, h, 12)
    ctx.fillStyle = 'white'
    ctx.fill()
    ctx.shadowColor = 'transparent'
    const pad = w * 0.08
    const pic = w - pad * 2
    roundRect(ctx, -w / 2 + pad, -h / 2 + pad, pic, pic, 6)
    ctx.fillStyle = this.solo ? '#ECE6FF' : COLORS[leader] === BLUE ? '#DCEBFF' : '#FFE1EE'
    ctx.fill()

    if (this.solo) {
      // The coach in the pose to copy
      const size = pic * 0.68
      const cx = -w / 2 + pad + pic / 2
      layoutFigure(this.coachJoints, state.coachPose.angles, size, cx, -h / 2 + pad + pic * 0.94)
      drawDancer(ctx, this.coachJoints, size, state.coachPose.color)
    }

    // Fit the frozen joints into the picture
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const j of CARD_JOINTS) {
      if (!seen[j]) continue
      minX = Math.min(minX, frozen[j * 2])
      maxX = Math.max(maxX, frozen[j * 2])
      minY = Math.min(minY, frozen[j * 2 + 1])
      maxY = Math.max(maxY, frozen[j * 2 + 1])
    }
    if (minX < maxX && !this.solo) {
      const torso = this.torso(frozen)
      minY -= torso * 0.3 // room for the head
      const s = (pic * 0.82) / Math.max(maxX - minX, maxY - minY)
      const cx = -w / 2 + pad + pic / 2
      const cy = -h / 2 + pad + pic / 2
      const mx = (minX + maxX) / 2
      const my = (minY + maxY) / 2
      ctx.strokeStyle = DEEP[leader]
      ctx.lineWidth = Math.max(4, torso * s * 0.16)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      for (let k = 0; k < PART_COUNT - 1; k++) this.cardLine(LIMB_JOINTS[k][0], LIMB_JOINTS[k][1], frozen, seen, cx, cy, mx, my, s)
      for (const [a, b] of EXTRA_BONES) this.cardLine(a, b, frozen, seen, cx, cy, mx, my, s)
      ctx.stroke()
      if (seen[LM.nose]) {
        ctx.beginPath()
        ctx.arc(cx + (frozen[LM.nose * 2] - mx) * s, cy + (frozen[LM.nose * 2 + 1] - my) * s, torso * s * 0.24, 0, Math.PI * 2)
        ctx.fillStyle = COLORS[leader]
        ctx.fill()
        ctx.stroke()
      }
    }
    // Stars along the bottom of the card when the pose earned the bonus
    if (state.frozenBold) {
      const sy = h / 2 - (h - pad - pic) / 2 - pad * 0.3
      drawSprite(ctx, 'star', 0, sy, (h - pic - pad) * 0.8, Math.sin(now / 250) * 0.2)
    }
    ctx.restore()
    drawSprite(ctx, 'mirror-camera', x + (leader === 0 ? w * 0.48 : -w * 0.48), y - h * 0.46, w * 0.42)
  }

  private cardLine(a: number, b: number, joints: Float32Array, seen: Uint8Array,
    cx: number, cy: number, mx: number, my: number, s: number): void {
    if (!seen[a] || !seen[b]) return
    this.ctx.moveTo(cx + (joints[a * 2] - mx) * s, cy + (joints[a * 2 + 1] - my) * s)
    this.ctx.lineTo(cx + (joints[b * 2] - mx) * s, cy + (joints[b * 2 + 1] - my) * s)
  }

  /** 3, 2, 1 over the leader's side. */
  private drawCount(state: MirrorState): void {
    const beat = Math.floor(state.phaseTime / BEAT_MS)
    if (beat > 2) return
    const k = (state.phaseTime % BEAT_MS) / BEAT_MS
    const half = this.width / 2
    const ctx = this.ctx
    const grow = k < 0.25 ? 0.5 + easeOutBack(k / 0.25) * 0.5 : 1
    ctx.save()
    // Solo: in the corner, out of the coach's way
    if (this.solo) ctx.translate(this.width - Math.min(this.width * 0.16, 130), this.height * 0.32)
    else ctx.translate(state.leader * half + half / 2, this.height * 0.42)
    ctx.scale(grow * (this.solo ? 0.6 : 1), grow * (this.solo ? 0.6 : 1))
    ctx.globalAlpha = k < 0.8 ? 1 : (1 - k) / 0.2
    ctx.font = COUNT_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, String(3 - beat), 0, 0, 'white', 12)
    ctx.restore()
    ctx.globalAlpha = 1
  }

  /** The copier's live match and time left, at the bottom of their side. */
  private drawMeter(state: MirrorState, now: number): void {
    const ctx = this.ctx
    const half = this.width / 2
    const side = state.copier
    const barW = Math.min((this.solo ? this.width : half) * 0.72, 420)
    const barH = 38
    const ringR = 34
    const total = barW + ringR * 2 + 16
    const x0 = this.sideCenter(side) - total / 2
    const cy = this.height - 96 - ringR
    const barX = x0 + ringR * 2 + 16

    // Time ring
    ctx.beginPath()
    ctx.arc(x0 + ringR, cy, ringR, 0, Math.PI * 2)
    ctx.fillStyle = 'white'
    ctx.fill()
    ctx.lineWidth = 5
    ctx.strokeStyle = INK
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x0 + ringR, cy)
    ctx.arc(x0 + ringR, cy, ringR - 7, -Math.PI / 2, -Math.PI / 2 + state.copyLeft * Math.PI * 2)
    ctx.closePath()
    ctx.fillStyle = COLORS[side]
    ctx.fill()

    // Match bar
    const m = Math.min(1, state.meter)
    const { good, great: greatAt } = state.tuning
    roundRect(ctx, barX - 4, cy - barH / 2 - 4, barW + 8, barH + 8, barH / 2 + 4)
    ctx.fillStyle = INK
    ctx.fill()
    ctx.save()
    roundRect(ctx, barX, cy - barH / 2, barW, barH, barH / 2)
    ctx.clip()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.fillRect(barX, cy - barH / 2, barW, barH)
    ctx.fillStyle = m >= greatAt ? GREEN : m >= good ? YELLOW : ORANGE
    ctx.fillRect(barX, cy - barH / 2, barW * m, barH)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.fillRect(barX, cy - barH / 2 + 5, barW, barH * 0.25)
    // Marks where Good and Great start
    ctx.fillStyle = INK
    ctx.fillRect(barX + barW * good - 2, cy - barH / 2, 4, barH)
    ctx.fillRect(barX + barW * greatAt - 2, cy - barH / 2, 4, barH)
    ctx.restore()
    const great = m >= greatAt
    const starSize = barH * (great ? 1.9 + Math.sin(now / 90) * 0.15 : 1.4)
    ctx.globalAlpha = great ? 1 : 0.55
    drawSprite(ctx, 'star', barX + barW, cy, starSize, great ? Math.sin(now / 120) * 0.3 : 0)
    ctx.globalAlpha = 1
  }

  private drawGrade(state: MirrorState): void {
    const ctx = this.ctx
    const k = state.phaseTime / RESULT_MS
    const grow = k < 0.15 ? 0.4 + easeOutBack(k / 0.15) * 0.6 : 1
    ctx.save()
    ctx.translate(this.sideCenter(state.copier), this.height * 0.36)
    ctx.scale(grow, grow)
    ctx.rotate(Math.sin(k * 20) * 0.04 * (1 - k))
    ctx.globalAlpha = k < 0.85 ? 1 : (1 - k) / 0.15
    ctx.font = GRADE_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, t(GRADE_KEY[state.grade]), 0, 0, GRADE_COLOR[state.grade], 12)
    ctx.restore()
    ctx.globalAlpha = 1
  }

  private drawFlash(state: MirrorState, now: number): void {
    const ctx = this.ctx
    const since = now - this.flashStart
    if (since < 350) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha(0.85 * (1 - since / 350))})`
      ctx.fillRect(0, 0, this.width, this.height)
    }
    if (state.phase !== 'freeze' || state.finished) return
    const k = state.phaseTime / FREEZE_MS
    const grow = k < 0.2 ? 0.5 + easeOutBack(k / 0.2) * 0.5 : 1
    ctx.save()
    ctx.translate(this.width / 2, this.height * 0.45)
    ctx.scale(grow, grow)
    ctx.globalAlpha = k < 0.75 ? 1 : (1 - k) / 0.25
    ctx.font = FREEZE_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, t('freeze'), 0, 0, '#8FE3FF', 14)
    ctx.restore()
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
      p.vx *= Math.pow(0.96, f)
      p.vy = p.vy * Math.pow(0.96, f) + 0.14 * f
      p.x += p.vx * f
      p.y += p.vy * f
      p.rot += p.vr * f
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 2)
      ctx.fillStyle = p.color
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.scale(Math.cos(p.rot * 3), 1)
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private drawPopups(now: number): void {
    const ctx = this.ctx
    ctx.font = hudFont(54)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of this.popups) {
      if (!p.active) continue
      const k = (now - p.start) / 1200
      if (k >= 1) {
        p.active = false
        continue
      }
      // Pop up, wait, then fly into the score badge
      const fly = k < 0.45 ? 0 : (k - 0.45) / 0.55
      const e = fly * fly
      const x = p.x + (p.toX - p.x) * e
      const y = p.y - Math.min(1, k / 0.2) * 40 + (p.toY - p.y + 40) * e
      const s = (k < 0.12 ? easeOutBack(k / 0.12) : 1) * (1 - fly * 0.5)
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(s, s)
      drawOutlinedText(ctx, p.text, 0, 0, p.color, 9)
      ctx.restore()
    }
  }

  private drawHud(state: MirrorState, now: number): void {
    const ctx = this.ctx
    const { width } = this
    const ts = textScale()
    const badgeR = 38 * ts
    // The badges sit right of the Back button (the right badge as far in from its edge) while a
    // ribbon of 240 still fits between them; else the badges and the ribbon go below Back
    const beside = BACK_RIGHT + badgeR * 2 + 16 + 120 < width / 2
    const side = beside ? BACK_RIGHT : 16
    const top = beside ? 16 + badgeR : BACK_BOTTOM + 8 + badgeR

    // Score badges
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < (this.solo ? 1 : 2); i++) {
      const x = i === 0 ? side + badgeR : width - side - badgeR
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
      ctx.font = hudFont(36)
      drawOutlinedText(ctx, String(state.players[i].score), x, top + 2, 'white', 6)
      // The player's shape at the inner bottom of the badge, so the sides do not rely on color
      if (!this.solo) drawPlayerMark(ctx, i, x + (i === 0 ? 1 : -1) * badgeR * 0.85, top + badgeR * 0.75, badgeR * 0.42, COLORS[i], INK)
    }

    if (!state.running || state.finished) return

    // Whose turn: a big ribbon in the color of the player who moves now
    const leaderMoves = state.phase === 'show' || state.phase === 'pose' || state.phase === 'freeze'
    const who = leaderMoves ? state.leader : state.copier
    const text = !this.solo
      ? leaderMoves ? t('banner.pose', { name: playerName(who) }) : t('banner.copy', { name: playerName(who), leader: playerName(state.leader) })
      : state.phase === 'show' ? t('banner.watch') : leaderMoves ? danceText(state.coachPose.label) : t('banner.yourTurn')
    const color = this.solo && leaderMoves ? COACH : COLORS[who]
    const deep = this.solo && leaderMoves ? COACH_DEEP : DEEP[who]
    ctx.font = hudFont(38)
    // A narrow screen (a phone held upright): the ribbon gets a row of its own under the badges,
    // as wide as the screen, so its text stays big enough to read
    const between = width - 2 * (side + badgeR * 2 + 16)
    const ownRow = between < MIN_RIBBON
    const w = Math.min(ownRow ? width - 32 : between, ctx.measureText(text).width + 130)
    const h = 64 * ts
    const x = (width - w) / 2
    const bounce = state.phase === 'show' ? Math.max(0, 1 - state.phaseTime / 300) : 0
    const y = (ownRow ? top + badgeR + 14 : beside ? 14 : BACK_BOTTOM + 8) - bounce * 90
    roundRect(ctx, x, y, w, h, h / 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 5
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.lineWidth = 3
    ctx.strokeStyle = deep
    roundRect(ctx, x - 4, y - 4, w + 8, h + 8, h / 2 + 4)
    ctx.stroke()
    // Arrow toward the side whose move it is
    if (!this.solo) {
      const ax = who === 0 ? x + 30 : x + w - 30
      const dir = who === 0 ? -1 : 1
      ctx.beginPath()
      ctx.moveTo(ax + dir * 14, y + h / 2)
      ctx.lineTo(ax - dir * 6, y + h / 2 - 14)
      ctx.lineTo(ax - dir * 6, y + h / 2 + 14)
      ctx.closePath()
      ctx.fillStyle = 'white'
      ctx.fill()
    }
    // The text shrinks to fit a narrow ribbon on a phone; solo has no arrow to make room for
    const inset = this.solo ? 24 : 50
    const fit = Math.min(1, (w - inset * 2) / ctx.measureText(text).width)
    ctx.save()
    ctx.beginPath()
    ctx.rect(x + inset, y, w - inset * 2, h)
    ctx.clip()
    ctx.translate(width / 2, y + h / 2 + 2)
    ctx.scale(fit, fit)
    drawOutlinedText(ctx, text, 0, 0, 'white', 7)
    ctx.restore()

    // One dot per turn, in the color of that turn's leader
    const dotR = 8
    const gap = 26
    const turns = state.turns
    const dotsX = width / 2 - ((turns - 1) * gap) / 2
    const dotsY = y + h + 22
    for (let t = 0; t < turns; t++) {
      const current = t === state.turn
      if (!this.solo) {
        // Copy Cat: each dot has the shape of that turn's leader too
        const fill = t < state.turn || current ? COLORS[t % 2] : 'rgba(255, 255, 255, 0.7)'
        drawPlayerMark(ctx, t % 2, dotsX + t * gap, dotsY, (current ? dotR * 1.5 : dotR) * 1.25, fill, INK)
        continue
      }
      ctx.beginPath()
      ctx.arc(dotsX + t * gap, dotsY, current ? dotR * 1.5 : dotR, 0, Math.PI * 2)
      ctx.fillStyle = t < state.turn || current ? (this.solo ? COACH : COLORS[t % 2]) : 'rgba(255, 255, 255, 0.7)'
      ctx.fill()
      ctx.lineWidth = 3
      ctx.strokeStyle = INK
      ctx.stroke()
    }
  }

  /** The player whose turn it is has left: the round waits for them. */
  private drawAway(presence: number, waiting: 0 | 1): void {
    const ctx = this.ctx
    ctx.globalAlpha = 1 - presence
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)'
    ctx.fillRect(0, 0, this.width, this.height)
    ctx.font = hudFont(44)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const text = this.solo ? t('away.solo') : t('away.turn', { name: playerName(waiting) })
    drawOutlinedText(ctx, text, this.width / 2, this.height * 0.55, 'white', 8)
    ctx.globalAlpha = 1
  }

  private drawDebug(state: MirrorState): void {
    const ctx = this.ctx
    ctx.font = `700 18px ${FONT_FAMILY}`
    ctx.textAlign = 'left'
    ctx.fillStyle = INK
    // i18n-ignore
    ctx.fillText(`${state.phase} t${state.turn} raw ${state.rawMatch.toFixed(2)} best ${state.best.toFixed(2)}`, 20, this.height - 20)
  }
}
