import { calm, flashAlpha, particles, textScale } from '../../game/access'
import { artReady, loadArt } from '../../game/art'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { drawPlayerMark } from '../../renderer/playerMarks'
import { BACK_BOTTOM, createGlow, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, Shake, type Viewport } from '../../renderer/canvas'
import type { BeatState, Block, BlockSpot } from './BeatState'
import type { Dir, Hand } from './chart'
import { t } from './text'

/** The text key of each part of the song (text.ts). */
const PART_KEYS = { everyWay: 'part.everyWay', faster: 'part.faster', both: 'part.both' } as const

export const HAND_COLORS: Record<Hand, string> = { 0: '#4FB8FF', 1: '#FF6FAE' }
const HAND_DEEP: Record<Hand, string> = { 0: '#1E6FC2', 1: '#C93A7C' }
/** Rotation of the art, whose arrow points up, for each way. */
const DIR_ANGLE: Record<Dir, number> = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }
const MARGIN = 20
const TRAIL = 8
const MAX_PIECES = 24
const MAX_PARTICLES = 180
const MAX_POPUPS = 8
/** A block wobbles this long after a wrong touch, ms of song time. */
const BUMP_MS = 450

const SCORE_SIZE = 52
const SMALL_SIZE = 22

/** One half of a cut block, flying apart. */
interface Piece {
  active: boolean
  hand: Hand
  dir: Dir
  /** -1 or 1: which half. */
  half: number
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  spin: number
  size: number
  life: number
}

interface Particle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  life: number
}

interface Popup {
  active: boolean
  x: number
  y: number
  text: string
  color: string
  life: number
}

/** Draws the neon stage, the player, the hand trails, the blocks and the HUD. */
export class BeatRenderer {
  private width = 0
  /** The top of the score: below the Back button, in CSS pixels. */
  private hudTop = BACK_BOTTOM + 8
  private height = 0
  private background: HTMLCanvasElement | null = null
  private readonly art = [loadArt('objects/beat-blue.webp'), loadArt('objects/beat-pink.webp')]
  private readonly stand = [makeBlock(0), makeBlock(1)]
  private readonly glows = [createGlow(HAND_COLORS[0], 64), createGlow(HAND_COLORS[1], 64)]
  private readonly trails = [new Float32Array(TRAIL * 2), new Float32Array(TRAIL * 2)]
  private readonly trailCount = [0, 0]
  private readonly pieces: Piece[] = []
  private readonly particles: Particle[] = []
  private readonly popups: Popup[] = []
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly spot: BlockSpot = { x: 0, y: 0, size: 0, progress: 0 }

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PIECES; i++) {
      this.pieces.push({ active: false, hand: 0, dir: 'up', half: 1, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, size: 0, life: 0 })
    }
    for (let i = 0; i < MAX_PARTICLES; i++) this.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, color: '', life: 0 })
    for (let i = 0; i < MAX_POPUPS; i++) this.popups.push({ active: false, x: 0, y: 0, text: '', color: '', life: 0 })
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.hudTop = view.safe.top + BACK_BOTTOM + 8
    this.background = createLayer(view, paintStage, { margin: MARGIN, opaque: true })
    this.trailCount[0] = this.trailCount[1] = 0
  }

  clearEffects(): void {
    for (const p of this.pieces) p.active = false
    for (const p of this.particles) p.active = false
    for (const p of this.popups) p.active = false
  }

  /** The block splits along the swipe, and sparks fly. */
  slice(block: Block, x: number, y: number, size: number, perfect: boolean): void {
    const { hand, dir } = block.note
    const angle = DIR_ANGLE[dir]
    // Across the swipe: the halves fly apart sideways to it
    const nx = Math.cos(angle)
    const ny = Math.sin(angle)
    for (const half of [-1, 1]) {
      const p = this.pieces.find((p) => !p.active)
      if (!p) break
      Object.assign(p, {
        active: true, hand, dir, half, x, y, size, life: 1, rot: 0,
        vx: nx * half * 4 + Math.sin(angle) * 3, vy: ny * half * 4 - Math.cos(angle) * 3 - 2,
        spin: half * 0.06
      })
    }
    const count = particles(perfect ? 22 : 14)
    for (let i = 0; i < count; i++) {
      const p = this.particles.find((p) => !p.active)
      if (!p) break
      const a = Math.random() * Math.PI * 2
      const speed = 3 + Math.random() * (perfect ? 7 : 4)
      Object.assign(p, {
        active: true, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 1,
        size: 3 + Math.random() * 5, color: i % 3 === 0 ? 'white' : perfect ? '#FFD23F' : HAND_COLORS[hand], life: 1
      })
    }
    this.shake.trigger(perfect ? 5 : 3, 110)
  }

  popup(x: number, y: number, text: string, color: string): void {
    const p = this.popups.find((p) => !p.active) ?? this.popups[0]
    Object.assign(p, { active: true, x, y, text, color, life: 1 })
  }

  render(state: BeatState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    const beat = state.started ? state.beat : now / 536
    // 1 on the beat, falling to 0 before the next one (the music beats under 3 times a second);
    // calm effects keep a quarter of the pulse
    const pulse = flashAlpha(Math.pow(1 - (((beat % 1) + 1) % 1), 3))
    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    if (this.background) drawLayer(ctx, this.background, -MARGIN, -MARGIN)
    this.drawLights(pulse)

    const rect = coverRect(this.width, this.height, this.cameraAspect())
    drawGroundedPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, `rgba(255, 255, 255, ${0.6 + pulse * 0.4})`,
      { light: '#C594FF', floor: 'standing' })

    this.drawLandings(state, beat)
    this.drawBlocks(state, beat)
    this.drawPieces(f)
    this.drawHands(state)
    this.drawEffects(f)
    if (debug) this.drawDebug(state)
    ctx.restore()
    this.drawHud(state)
  }

  /** Two light bars at the sides that flash on each beat. */
  private drawLights(pulse: number): void {
    const ctx = this.ctx
    const w = Math.max(10, this.width * 0.02)
    for (const [x, color] of [[0, HAND_COLORS[0]], [this.width - w, HAND_COLORS[1]]] as const) {
      ctx.globalAlpha = 0.25 + pulse * 0.6
      ctx.fillStyle = color
      ctx.fillRect(x, 0, w, this.height)
    }
    ctx.globalAlpha = 1
  }

  /** A faint ring where each near block will land, with its arrow: get the hand ready. */
  private drawLandings(state: BeatState, beat: number): void {
    const ctx = this.ctx
    ctx.lineWidth = 4
    for (const b of state.blocks) {
      if (b.state !== 'coming') continue
      if (b.note.beat - b.note.approach > beat) break
      const p = 1 - (b.note.beat - beat) / b.note.approach
      if (p < 0.35) continue
      const land = state.landing(b.note)
      const size = state.blockSize
      ctx.globalAlpha = Math.min(1, (p - 0.35) * 3) * 0.55
      ctx.strokeStyle = HAND_COLORS[b.note.hand]
      ctx.setLineDash([10, 8])
      ctx.beginPath()
      ctx.roundRect(land.x - size / 2, land.y - size / 2, size, size, size * 0.2)
      ctx.stroke()
    }
    ctx.setLineDash([])
    ctx.globalAlpha = 1
  }

  private drawBlocks(state: BeatState, beat: number): void {
    const ctx = this.ctx
    // Far blocks first, so near ones cover them
    let last = state.blocks.length
    for (let i = 0; i < state.blocks.length; i++) {
      if (state.blocks[i].note.beat - state.blocks[i].note.approach > beat) {
        last = i
        break
      }
    }
    for (let i = last - 1; i >= 0; i--) {
      const b = state.blocks[i]
      if (b.state === 'cut') continue
      if (b.state === 'missed' && beat - b.note.beat > 2.5) continue
      const s = state.spot(b, beat, this.spot)
      let x = s.x
      let y = s.y
      let alpha = Math.min(1, s.progress * 6)
      if (b.state === 'missed') {
        // Drops away and fades
        const t = beat - b.note.beat
        y += t * t * s.size * 0.8
        alpha = Math.max(0, 1 - t / 2.5) * 0.6
      } else if (beat > b.note.beat && !calm()) {
        // Late: a small shiver says "now!" (not with calm effects)
        x += Math.sin(beat * 40) * s.size * 0.03
      }
      const bump = (state.songMs - b.bumpAt) / BUMP_MS
      let scale = 1
      if (bump >= 0 && bump < 1) {
        scale += Math.sin(bump * Math.PI * 5) * (1 - bump) * 0.15
        x += Math.sin(bump * Math.PI * 7) * (1 - bump) * s.size * 0.12
      }
      ctx.globalAlpha = alpha
      this.drawBlock(b.note.hand, b.note.dir, x, y, s.size * scale, 0)
      this.drawHandMark(b.note.hand, x, y, s.size * scale)
    }
    ctx.globalAlpha = 1
  }

  /**
   * The hand's shape on a block, upright in its outer top corner: a circle for the left hand,
   * a triangle for the right (the shapes of drawPlayerMark). The hand points show the same
   * shape, so the hands do not tell apart by blue and pink alone.
   */
  private drawHandMark(hand: Hand, x: number, y: number, size: number): void {
    const side = hand === 0 ? -1 : 1
    drawPlayerMark(this.ctx, hand, x + side * size * 0.3, y - size * 0.3, size * 0.15, 'white', HAND_DEEP[hand])
  }

  /** The block picture, turned so its arrow points the way to swipe; `clip` -1/1 draws one half. */
  private drawBlock(hand: Hand, dir: Dir, x: number, y: number, size: number, clip: number, rot: number = 0): void {
    const ctx = this.ctx
    const img = artReady(this.art[hand]) ? this.art[hand] : this.stand[hand]
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(DIR_ANGLE[dir] + rot)
    if (clip !== 0) {
      // The swipe goes along the arrow (up in this frame): halves are left and right of it
      ctx.beginPath()
      ctx.rect(clip < 0 ? -size : 0, -size, size, size * 2)
      ctx.clip()
    }
    ctx.drawImage(img, -size / 2, -size / 2, size, size)
    ctx.restore()
  }

  private drawPieces(f: number): void {
    const ctx = this.ctx
    for (const p of this.pieces) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += 0.35 * f
      p.rot += p.spin * f
      p.life -= 0.03 * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 2)
      this.drawBlock(p.hand, p.dir, p.x, p.y, p.size, p.half, p.rot)
    }
    ctx.globalAlpha = 1
  }

  /** Each hand glows in its color with a short light trail, like a light sword. */
  private drawHands(state: BeatState): void {
    const ctx = this.ctx
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (let h = 0; h < 2; h++) {
      const pt = state.hands[h]
      const trail = this.trails[h]
      if (!pt.visible) {
        this.trailCount[h] = 0
        continue
      }
      trail.copyWithin(2, 0, TRAIL * 2 - 2)
      trail[0] = pt.x
      trail[1] = pt.y
      this.trailCount[h] = Math.min(TRAIL, this.trailCount[h] + 1)
      const n = this.trailCount[h]
      const r = pt.radius
      ctx.globalCompositeOperation = 'lighter'
      for (let k = n - 1; k > 0; k--) {
        ctx.strokeStyle = HAND_COLORS[h as Hand]
        ctx.globalAlpha = (1 - k / n) * 0.7
        ctx.lineWidth = r * (1.1 - k / n)
        ctx.beginPath()
        ctx.moveTo(trail[k * 2], trail[k * 2 + 1])
        ctx.lineTo(trail[k * 2 - 2], trail[k * 2 - 1])
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      ctx.drawImage(this.glows[h], pt.x - r * 2, pt.y - r * 2, r * 4, r * 4)
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = 'white'
      ctx.strokeStyle = HAND_COLORS[h as Hand]
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, r * 0.55, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      drawPlayerMark(ctx, h, pt.x, pt.y, r * 0.32, HAND_COLORS[h as Hand], HAND_DEEP[h as Hand])
    }
  }

  private drawEffects(f: number): void {
    const ctx = this.ctx
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += 0.15 * f
      p.life -= 0.03 * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 1.5)
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size * (0.4 + p.life * 0.6), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.font = `800 ${Math.round(Math.min(40, this.width * 0.08) * textScale())}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of this.popups) {
      if (!p.active) continue
      p.life -= 0.022 * f
      p.y -= 1.1 * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 2)
      drawOutlinedText(ctx, p.text, p.x, p.y, p.color, 7)
    }
    ctx.globalAlpha = 1
  }

  private drawHud(state: BeatState): void {
    const ctx = this.ctx
    const narrow = this.width < 600
    const big = textScale()
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    ctx.font = `800 ${Math.round(SCORE_SIZE * big)}px ${FONT_FAMILY}`
    // Top left, below the Back button
    drawOutlinedText(ctx, String(state.score), 20, this.hudTop, 'white', 8)
    if (state.combo >= 2) {
      ctx.font = `800 ${Math.round(SMALL_SIZE * big)}px ${FONT_FAMILY}`
      const mult = state.multiplier > 1 ? ` · ${state.multiplier}x` : ''
      drawOutlinedText(ctx, `${t('combo', { n: state.combo })}${mult}`, 20, this.hudTop + 58 * big, '#FFD23F', 5)
    }
    // Song progress, top right
    const barW = narrow ? 80 : 140
    const x = this.width - 20 - barW
    ctx.fillStyle = 'rgba(20, 16, 60, 0.55)'
    ctx.beginPath()
    ctx.roundRect(x, 26, barW, 14, 7)
    ctx.fill()
    const grad = ctx.createLinearGradient(x, 0, x + barW, 0)
    grad.addColorStop(0, HAND_COLORS[0])
    grad.addColorStop(1, HAND_COLORS[1])
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.roundRect(x, 26, Math.max(14, barW * state.progress), 14, 7)
    ctx.fill()

    // The new part of the song, big for a moment
    const part = state.chart.parts[state.part]
    const age = (state.songMs - state.partAt) / 1800
    if (part && age >= 0 && age < 1) {
      const k = Math.min(1, age * 6)
      ctx.save()
      ctx.globalAlpha = age > 0.75 ? (1 - age) * 4 : 1
      ctx.translate(this.width / 2, this.height * 0.3)
      ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k)
      const text = t(PART_KEYS[part.id])
      const size = Math.round(Math.min(64, this.width * 0.11) * textScale())
      ctx.font = `800 ${size}px ${FONT_FAMILY}`
      // A longer translation shrinks to fit the screen
      const fit = (this.width * 0.92) / ctx.measureText(text).width
      if (fit < 1) ctx.font = `800 ${Math.floor(size * fit)}px ${FONT_FAMILY}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, text, 0, 0, '#FFD23F', 10)
      ctx.restore()
    }
  }

  private drawDebug(state: BeatState): void {
    const ctx = this.ctx
    ctx.lineWidth = 2
    for (let h = 0; h < 2; h++) {
      const pt = state.hands[h]
      if (!pt.visible) continue
      ctx.strokeStyle = HAND_DEEP[h as Hand]
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
}

/** A dark disco stage with a neon floor grid that runs away to the middle. */
function paintStage(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#1B1446')
  sky.addColorStop(0.55, '#3A2477')
  sky.addColorStop(1, '#5B2C8F')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)
  const vx = width / 2
  const vy = height * 0.2
  const floor = height * 0.62
  // Floor lines toward the far point
  ctx.strokeStyle = 'rgba(160, 120, 255, 0.35)'
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let i = -8; i <= 8; i++) {
    ctx.moveTo(vx + (i / 8) * width * 1.4, height)
    ctx.lineTo(vx + (i / 8) * width * 0.08, floor)
  }
  for (let k = 0; k < 7; k++) {
    const y = floor + (height - floor) * Math.pow(k / 6, 1.8)
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
  }
  ctx.stroke()
  // The far point glows: the blocks come from there
  const glow = ctx.createRadialGradient(vx, vy, 0, vx, vy, Math.min(width, height) * 0.35)
  glow.addColorStop(0, 'rgba(255, 210, 120, 0.55)')
  glow.addColorStop(1, 'rgba(255, 210, 120, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)
  // Small stars
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  for (let i = 0; i < 40; i++) {
    const x = ((i * 0.618034 + 0.11) % 1) * width
    const y = ((i * 0.381966 + 0.07) % 1) * floor * 0.9
    ctx.beginPath()
    ctx.arc(x, y, 1 + ((i * 7) % 3), 0, Math.PI * 2)
    ctx.fill()
  }
}

/** A code-made block until the art file is there: a rounded jelly cube with a white arrow up. */
function makeBlock(hand: Hand): HTMLCanvasElement {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const fill = ctx.createLinearGradient(0, 0, 0, size)
  fill.addColorStop(0, HAND_COLORS[hand])
  fill.addColorStop(1, HAND_DEEP[hand])
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(24, 24, size - 48, size - 48, 44)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.beginPath()
  ctx.ellipse(86, 64, 42, 14, -0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'white'
  ctx.beginPath()
  ctx.moveTo(128, 66)
  ctx.lineTo(186, 128)
  ctx.lineTo(150, 128)
  ctx.lineTo(150, 190)
  ctx.lineTo(106, 190)
  ctx.lineTo(106, 128)
  ctx.lineTo(70, 128)
  ctx.closePath()
  ctx.fill()
  return canvas
}
