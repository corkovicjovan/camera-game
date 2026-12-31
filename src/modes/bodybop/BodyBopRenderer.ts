import { POINT_PARTS, type BodyPart } from '../../game/bodyPoints'
import { particles, textScale } from '../../game/access'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { artImage, preloadArt, Scene } from '../../game/art'
import { BACK_BOTTOM, createGlow, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, Shake, type Viewport } from '../../renderer/canvas'
import { COMBO_BONUS_FROM, GROW_MS, ROUND_MS, WOBBLE_MS, type BodyBopState, type Bubble } from './BodyBopState'
import { lang } from '../../i18n'
import { t } from './text'

/** Color of each part: the bubble, the banner and the ring on the body share it. */
export const PART_COLORS: Record<BodyPart, string> = {
  hand: '#5EC8F2', head: '#FFC93C', elbow: '#B57BFF', knee: '#3DDC97', foot: '#FF7A59'
}
/** The text key of each part name (text.ts). */
const PART_KEYS = { hand: 'part.hand', head: 'part.head', elbow: 'part.elbow', knee: 'part.knee', foot: 'part.foot' } as const
const PARTS = Object.keys(PART_COLORS) as BodyPart[]
const SKIN = '#F7C9A3'
const MARGIN = 20
/** Bubble sprites are drawn this big and scaled down. */
const SPRITE = 320
const MAX_PARTICLES = 160
const MAX_RINGS = 8
const MAX_POPUPS = 8
/** A bubble blinks in its last ms. */
const BLINK_MS = 900
/** One blink of a bubble lasts PI times this, ms: over 400 ms, so it blinks less than 3 times a second. */
const BLINK_STEP_MS = 135

/** A HUD font of `size` px, bigger with "Bigger text". */
function hudFont(size: number): string {
  return `800 ${Math.round(size * textScale())}px ${FONT_FAMILY}`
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

interface Ring {
  active: boolean
  x: number
  y: number
  r: number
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

function easeOutBack(k: number): number {
  const c = 1.9
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2)
}

/** Draws the meadow, the player, the rings on the called part, the bubbles, the effects and the HUD. */
export class BodyBopRenderer {
  private width = 0
  /** The top of the score: below the Back button, in CSS pixels. */
  private hudTop = BACK_BOTTOM + 8
  private height = 0
  /** The sunny meadow of Catch the Stars, a little lighter, so the bubbles and the player stand out. */
  private readonly scene = new Scene('stars-day', 'stars-day-portrait', { wash: 'rgba(255, 255, 255, 0.2)' })
  private readonly bubbles = new Map<BodyPart, HTMLCanvasElement>()
  /** Parts whose bubble sprite is made from the painted bubble (public/art/objects/bop-<part>.webp). */
  private readonly paintedBubbles = new Set<BodyPart>()
  /** The language of the words on the bubble sprites. */
  private bubblesLang = lang()
  private readonly icons = new Map<BodyPart, HTMLCanvasElement>()
  private readonly glows = new Map<BodyPart, HTMLCanvasElement>()
  private readonly particles: Particle[] = []
  private readonly rings: Ring[] = []
  private readonly popups: Popup[] = []
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (const part of PARTS) {
      const icon = makeIcon(part)
      this.icons.set(part, icon)
      this.bubbles.set(part, makeBubble(part, icon))
      this.glows.set(part, createGlow(PART_COLORS[part], 64))
    }
    for (let i = 0; i < MAX_PARTICLES; i++) this.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, color: '', life: 0 })
    for (let i = 0; i < MAX_RINGS; i++) this.rings.push({ active: false, x: 0, y: 0, r: 0, color: '', life: 0 })
    for (let i = 0; i < MAX_POPUPS; i++) this.popups.push({ active: false, x: 0, y: 0, text: '', color: '', life: 0 })
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.hudTop = view.safe.top + BACK_BOTTOM + 8
    this.scene.setLayer(view, (ctx, width, height) => {
      if (!this.scene.paint(ctx, 0, 0, width, height, 0.7)) paintSky(ctx, width, height)
      paintBubbles(ctx, width, height)
    }, { margin: MARGIN, opaque: true })
    preloadArt(...PARTS.map(bubbleArt))
  }

  /** The bubble sprite of a part: made from the painted bubble once it has loaded, else drawn in code. */
  private bubble(part: BodyPart): HTMLCanvasElement {
    // The sprites hold the part word: draw them again in a new language
    if (this.bubblesLang !== lang()) {
      this.bubblesLang = lang()
      this.paintedBubbles.clear()
      for (const p of PARTS) this.bubbles.set(p, makeBubble(p, this.icons.get(p)!))
    }
    if (!this.paintedBubbles.has(part)) {
      const art = artImage(bubbleArt(part))
      if (art) {
        this.bubbles.set(part, makePaintedBubble(part, art))
        this.paintedBubbles.add(part)
      }
    }
    return this.bubbles.get(part)!
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
    for (const r of this.rings) r.active = false
    for (const p of this.popups) p.active = false
  }

  shakeScreen(intensity: number, ms: number): void {
    this.shake.trigger(intensity, ms)
  }

  /** Droplets and a ring where a bubble popped. */
  burst(b: Bubble, big: boolean): void {
    const color = PART_COLORS[b.part]
    const count = particles(big ? 22 : 14)
    for (let i = 0; i < count; i++) {
      const p = this.particles.find((p) => !p.active)
      if (!p) break
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4
      const speed = 3 + Math.random() * 4
      p.active = true
      p.x = b.x + Math.cos(a) * b.r * 0.8
      p.y = b.y + Math.sin(a) * b.r * 0.8
      p.vx = Math.cos(a) * speed
      p.vy = Math.sin(a) * speed - 1.5
      p.size = 4 + Math.random() * 6
      p.color = i % 3 === 0 ? 'white' : color
      p.life = 1
    }
    const ring = this.rings.find((r) => !r.active)
    if (ring) Object.assign(ring, { active: true, x: b.x, y: b.y, r: b.r, color, life: 1 })
  }

  /** A bubble that waited too long: a few slow droplets, no ring. */
  fizz(b: Bubble): void {
    for (let i = 0; i < 6; i++) {
      const p = this.particles.find((p) => !p.active)
      if (!p) break
      p.active = true
      p.x = b.x + (Math.random() - 0.5) * b.r
      p.y = b.y + (Math.random() - 0.5) * b.r
      p.vx = (Math.random() - 0.5) * 1.5
      p.vy = -0.5 - Math.random()
      p.size = 3 + Math.random() * 4
      p.color = 'rgba(255, 255, 255, 0.8)'
      p.life = 0.7
    }
  }

  popup(x: number, y: number, text: string, color: string): void {
    const p = this.popups.find((p) => !p.active) ?? this.popups[0]
    Object.assign(p, { active: true, x, y, text, color, life: 1 })
  }

  render(state: BodyBopState, now: number, debug: boolean): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    const background = this.scene.layer
    if (background) drawLayer(ctx, background, -MARGIN, -MARGIN)

    const rect = coverRect(this.width, this.height, this.cameraAspect())
    const glow = state.called ? PART_COLORS[state.called] : 'rgba(255, 255, 255, 0.9)'
    drawGroundedPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, glow,
      { light: '#FFECAC', floor: 'standing' })

    this.drawPartRings(state, now)
    this.drawBubbles(state, now)
    this.drawEffects(f)
    if (debug) this.drawPoints(state)
    ctx.restore()

    this.drawBanner(state)
    this.drawHud(state)
  }

  /** Rings on the body parts the game asks for: "this one!" */
  private drawPartRings(state: BodyBopState, now: number): void {
    if (!state.called) return
    const ctx = this.ctx
    const pulse = 1 + Math.sin(now / 140) * 0.12
    const glow = this.glows.get(state.called)!
    ctx.strokeStyle = PART_COLORS[state.called]
    ctx.lineWidth = 6
    for (let k = 0; k < state.points.length; k++) {
      const pt = state.points[k]
      if (!pt.visible || POINT_PARTS[k] !== state.called) continue
      const r = pt.radius * 1.15 * pulse
      ctx.globalCompositeOperation = 'lighter'
      ctx.drawImage(glow, pt.x - r * 1.8, pt.y - r * 1.8, r * 3.6, r * 3.6)
      ctx.globalCompositeOperation = 'source-over'
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  private drawBubbles(state: BodyBopState, now: number): void {
    const ctx = this.ctx
    for (const b of state.bubbles) {
      if (!b.active) continue
      const age = state.clock - b.born
      const left = b.life - age
      const grow = Math.min(1, age / GROW_MS)
      let sx = easeOutBack(grow)
      let sy = sx
      // Wobble after a wrong touch, and a slow breathing all the time
      const wobble = (state.clock - b.wobbleAt) / WOBBLE_MS
      if (wobble >= 0 && wobble < 1) {
        const w = Math.sin(wobble * Math.PI * 6) * (1 - wobble) * 0.18
        sx *= 1 + w
        sy *= 1 - w
      }
      const breathe = Math.sin(now / 400 + b.phase) * 0.03
      sx *= 1 + breathe
      sy *= 1 - breathe
      const bob = Math.sin(now / 520 + b.phase) * b.r * 0.06
      if (left < BLINK_MS) ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.cos(left / BLINK_STEP_MS))
      const sprite = this.bubble(b.part)
      const w = b.r * 2 * sx
      const h = b.r * 2 * sy
      ctx.drawImage(sprite, b.x - w / 2, b.y + bob - h / 2, w, h)
      ctx.globalAlpha = 1
      // Time left: a white arc around the bubble
      if (grow >= 1) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
        ctx.lineWidth = 5
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.arc(b.x, b.y + bob, b.r + 7, -Math.PI / 2, -Math.PI / 2 + Math.max(0, left / b.life) * Math.PI * 2)
        ctx.stroke()
      }
    }
  }

  private drawEffects(f: number): void {
    const ctx = this.ctx
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += 0.18 * f
      p.life -= 0.025 * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 1.5)
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size * (0.5 + p.life * 0.5), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.lineWidth = 5
    for (const r of this.rings) {
      if (!r.active) continue
      r.life -= 0.06 * f
      if (r.life <= 0) {
        r.active = false
        continue
      }
      ctx.globalAlpha = r.life
      ctx.strokeStyle = r.color
      ctx.beginPath()
      ctx.arc(r.x, r.y, r.r * (1.6 - r.life * 0.6), 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.font = hudFont(36)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of this.popups) {
      if (!p.active) continue
      p.life -= 0.022 * f
      p.y -= 1.2 * f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 2)
      drawOutlinedText(ctx, p.text, p.x, p.y, p.color, 7)
    }
    ctx.globalAlpha = 1
  }

  /** The called part, big at the top: icon and word, with a bounce on each new call. */
  private drawBanner(state: BodyBopState): void {
    if (!state.called) return
    const ctx = this.ctx
    const k = Math.min(1, (state.clock - state.calledAt) / 380)
    const scale = easeOutBack(k)
    // On a phone only the word fits between the score and the time; the bubbles show the icon
    const narrow = this.width < 600
    const size = narrow ? 0 : Math.min(110, this.height * 0.13)
    let fontSize = Math.round(Math.min(64, this.width * 0.1) * textScale())
    ctx.font = `800 ${fontSize}px ${FONT_FAMILY}`
    const text = `${t(PART_KEYS[state.called])}!`
    let textWidth = ctx.measureText(text).width
    const gap = narrow ? 0 : 10
    // A long word (Serbian "Stopalo!") shrinks to stay between the score and the time
    const room = this.width * (narrow ? 0.5 : 0.6) - size - gap
    if (textWidth > room) {
      fontSize = Math.floor((fontSize * room) / textWidth)
      ctx.font = `800 ${fontSize}px ${FONT_FAMILY}`
      textWidth = ctx.measureText(text).width
    }
    const total = size + gap + textWidth
    ctx.save()
    ctx.translate(this.width / 2, 24 + Math.max(size, fontSize) / 2)
    ctx.scale(scale, scale)
    if (!narrow) ctx.drawImage(this.icons.get(state.called)!, -total / 2, -size / 2, size, size)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, text, -total / 2 + size + gap, 2, PART_COLORS[state.called], 10)
    ctx.restore()
  }

  private drawHud(state: BodyBopState): void {
    const ctx = this.ctx
    const narrow = this.width < 600
    ctx.textBaseline = 'top'
    // Score, top left below the Back button
    ctx.font = hudFont(56)
    ctx.textAlign = 'left'
    drawOutlinedText(ctx, String(state.score), 20, this.hudTop, 'white', 8)
    if (state.combo >= 3) {
      ctx.font = hudFont(22)
      const bonus = state.combo >= COMBO_BONUS_FROM ? ' · 2x' : ''
      drawOutlinedText(ctx, `${t('combo', { n: state.combo })}${bonus}`, 20, this.hudTop + 62 * textScale(), '#FFD23F', 5)
    }
    // Time left, top right: a shrinking bar under the seconds
    const seconds = Math.ceil(state.remaining / 1000)
    const barW = narrow ? 70 : 120
    const x = this.width - 20 - barW
    ctx.font = hudFont(22)
    ctx.textAlign = 'right'
    drawOutlinedText(ctx, `${seconds}s`, this.width - 20, 18, seconds <= 5 ? '#FF7A59' : 'white', 5)
    ctx.fillStyle = 'rgba(43, 45, 91, 0.45)'
    roundRect(ctx, x, 50, barW, 14)
    ctx.fill()
    ctx.fillStyle = seconds <= 5 ? '#FF7A59' : '#3DDC97'
    roundRect(ctx, x, 50, Math.max(14, barW * (state.remaining / ROUND_MS)), 14)
    ctx.fill()
  }

  private drawPoints(state: BodyBopState): void {
    const ctx = this.ctx
    ctx.lineWidth = 2
    for (let k = 0; k < state.points.length; k++) {
      const pt = state.points[k]
      if (!pt.visible) continue
      ctx.strokeStyle = PART_COLORS[POINT_PARTS[k]]
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, h / 2)
}

/** A light sky and a floor, until the painted scene has loaded. */
function paintSky(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#7FD3FF')
  sky.addColorStop(0.65, '#CDEFFF')
  sky.addColorStop(1, '#BFF3D9')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)
  // Floor
  ctx.fillStyle = '#9FE6BF'
  ctx.beginPath()
  ctx.ellipse(width / 2, height * 1.05, width * 0.8, height * 0.16, 0, 0, Math.PI * 2)
  ctx.fill()
}

/** Soft round bubbles near the edges; calm in the middle where the player stands. */
function paintBubbles(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const unit = Math.min(width, height)
  const spots = [[0.07, 0.3, 0.09], [0.16, 0.62, 0.05], [0.9, 0.22, 0.07], [0.86, 0.58, 0.1], [0.04, 0.85, 0.06], [0.96, 0.86, 0.05]]
  ctx.lineWidth = 3
  for (const [x, y, r] of spots) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.beginPath()
    ctx.arc(x * width, y * height, r * unit, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

function bubbleArt(part: BodyPart): string {
  return `objects/bop-${part}.webp`
}

/** The painted bubble with a rim in the part color (the color of the ring on the body) and the part word. */
function makePaintedBubble(part: BodyPart, art: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SPRITE
  const ctx = canvas.getContext('2d')!
  const c = SPRITE / 2
  const r = c - 6
  ctx.drawImage(art, 0, 0, SPRITE, SPRITE)
  ctx.lineWidth = 8
  ctx.strokeStyle = PART_COLORS[part]
  ctx.beginPath()
  ctx.arc(c, c, r - 4, 0, Math.PI * 2)
  ctx.stroke()
  drawBubbleWord(ctx, part, c, r)
  return canvas
}

/** The part word low in the bubble, ink with a white edge. */
function drawBubbleWord(ctx: CanvasRenderingContext2D, part: BodyPart, c: number, r: number): void {
  ctx.font = `800 ${Math.round(r * 0.3)}px ${FONT_FAMILY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 8
  ctx.strokeStyle = 'white'
  const word = t(PART_KEYS[part])
  ctx.strokeText(word, c, c + r * 0.6)
  ctx.fillStyle = INK
  ctx.fillText(word, c, c + r * 0.6)
}

/** A soap bubble tinted in the part color, with the part icon and its word inside. */
function makeBubble(part: BodyPart, icon: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SPRITE
  const ctx = canvas.getContext('2d')!
  const c = SPRITE / 2
  const r = c - 6
  const color = PART_COLORS[part]
  const fill = ctx.createRadialGradient(c - r * 0.25, c - r * 0.3, r * 0.1, c, c, r)
  fill.addColorStop(0, 'rgba(255, 255, 255, 0.75)')
  fill.addColorStop(0.7, 'rgba(255, 255, 255, 0.55)')
  fill.addColorStop(1, color)
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(c, c, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 8
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.beginPath()
  ctx.arc(c, c, r - 6, 0, Math.PI * 2)
  ctx.stroke()
  // Shine, top left
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
  ctx.beginPath()
  ctx.ellipse(c - r * 0.48, c - r * 0.5, r * 0.18, r * 0.09, -0.75, 0, Math.PI * 2)
  ctx.fill()
  const s = r * 1.15
  ctx.drawImage(icon, c - s / 2, c - s * 0.6, s, s)
  drawBubbleWord(ctx, part, c, r)
  return canvas
}

type Segment = readonly [number, number, number, number, number]
type Dot = readonly [number, number, number]

/** Thick rounded limbs in skin color with a dark outline, on a 100 x 100 grid. */
function drawLimbs(ctx: CanvasRenderingContext2D, segments: readonly Segment[], dots: readonly Dot[]): void {
  ctx.lineCap = 'round'
  for (const [color, grow] of [[INK, 7], [SKIN, 0]] as const) {
    ctx.strokeStyle = ctx.fillStyle = color
    for (const [x1, y1, x2, y2, w] of segments) {
      ctx.lineWidth = w + grow
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    }
    for (const [x, y, r] of dots) {
      ctx.beginPath()
      ctx.arc(x, y, r + grow / 2, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/** A glowing dot on the joint the game asks for. */
function drawJoint(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = color
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(x, y, 10, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
}

/** Picture of a body part, drawn in code (no text, so it works before kids can read). */
function makeIcon(part: BodyPart): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 200
  const ctx = canvas.getContext('2d')!
  ctx.scale(2, 2)
  const color = PART_COLORS[part]
  switch (part) {
    case 'hand':
      drawLimbs(ctx, [
        [35, 58, 31, 24, 11], [46, 52, 45, 16, 11], [57, 52, 59, 18, 11], [67, 58, 72, 30, 10], [36, 72, 18, 54, 11]
      ], [[51, 66, 20]])
      break
    case 'head': {
      drawLimbs(ctx, [[50, 82, 50, 96, 16]], [[50, 50, 31]])
      // Hair, eyes and a smile
      ctx.fillStyle = '#7A4B2A'
      ctx.beginPath()
      ctx.arc(50, 46, 31, Math.PI * 1.05, Math.PI * 1.95)
      ctx.quadraticCurveTo(52, 30, 21, 44)
      ctx.fill()
      ctx.fillStyle = INK
      for (const x of [39, 61]) {
        ctx.beginPath()
        ctx.arc(x, 52, 4, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.strokeStyle = INK
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(50, 60, 11, 0.2 * Math.PI, 0.8 * Math.PI)
      ctx.stroke()
      ctx.fillStyle = 'rgba(255, 110, 110, 0.45)'
      for (const x of [31, 69]) {
        ctx.beginPath()
        ctx.arc(x, 63, 5, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'elbow':
      drawLimbs(ctx, [[14, 26, 50, 70, 18], [50, 70, 84, 32, 15]], [[86, 28, 10]])
      drawJoint(ctx, 50, 70, color)
      break
    case 'knee':
      drawLimbs(ctx, [[24, 18, 60, 46, 20], [60, 46, 50, 86, 17], [50, 88, 70, 90, 13]], [])
      drawJoint(ctx, 60, 46, color)
      break
    case 'foot':
      drawLimbs(ctx, [[38, 8, 40, 56, 17], [38, 66, 80, 70, 24]], [[84, 66, 5], [86, 74, 4]])
      break
  }
  return canvas
}
