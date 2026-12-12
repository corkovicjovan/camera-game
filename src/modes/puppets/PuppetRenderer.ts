import { coverRect, type BodyLayers } from '../../renderer/body'
import { Scene } from '../../game/art'
import { textScale } from '../../game/access'
import { BACK_BOTTOM, createGlow, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, INK, type Viewport } from '../../renderer/canvas'
import { displayShowsCamera } from '../../renderer/player'
import { drawSprite } from '../../renderer/sprites'
import { BUBBLE_MS, POPUP_MS, ROUND_MS, YUCK_MS, type PuppetState } from './PuppetState'
import type { Character, Puppet, Snack } from './types'
import { t } from './text'

/** The sprites leave transparent space around the object: object width / image width. */
const SPRITE_FILL = 0.85
/** Stage frame, in parts of the screen: side curtains, top valance, front board. */
const CURTAIN = 0.075
const VALANCE = 0.1
const BOARD = 0.11
/** How strong the hands cut out of the camera picture show behind the puppets. */
const HANDS_ALPHA = 0.6
const SICK_GREEN = '#6FCF3A'
/** The hinge of the jaws, in head radii (x toward the snout, y down). */
const HINGE_X = -0.55
const HINGE_Y = 0.2
const MOUTH_COLOR = '#5A0F2A'

/** Text sizes, px, before "Bigger text" (textScale). */
const SCORE_SIZE = 48
const COMBO_SIZE = 30
const TIME_SIZE = 22

function font(size: number): string {
  return `800 ${Math.round(size * textScale())}px ${FONT_FAMILY}`
}

/** Mixes two '#rrggbb' colors; t = 0 gives a. */
function mix(a: string, b: string, t: number): string {
  if (t <= 0) return a
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const channel = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t)
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`
}

export class PuppetRenderer {
  private width = 0
  /** The top of the HUD: below the Back button, in CSS pixels. */
  private hudTop = BACK_BOTTOM + 4
  private height = 0
  private body: BodyLayers | null = null
  /** The painted forest set, a little darker so the puppets and the snacks stand out. */
  private readonly scene = new Scene('puppets-backdrop', null, { wash: 'rgba(36, 22, 74, 0.2)' })
  private frame: HTMLCanvasElement | null = null
  private readonly goldGlow = createGlow('rgba(255, 215, 80, 0.9)')
  private readonly mouthGlow = createGlow('rgba(255, 255, 255, 0.75)', 64)
  private readonly spotGlow = createGlow('rgba(255, 240, 200, 0.5)', 64)

  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  setBody(body: BodyLayers): void {
    this.body = body
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.hudTop = view.safe.top + BACK_BOTTOM + 4
    this.scene.setLayer(view, (ctx, width, height) => {
      if (!this.scene.paint(ctx, 0, 0, width, height, 0.6)) paintBackdrop(ctx, width, height)
    }, { opaque: true })
    this.frame = createLayer(view, paintFrame)
  }

  render(state: PuppetState, now: number, aspect: number, debug: boolean): void {
    const ctx = this.ctx
    const backdrop = this.scene.layer
    if (backdrop) drawLayer(ctx, backdrop, 0, 0)
    this.drawHands(aspect)

    // Puppets that face the audience most go in front: draw the smallest (farthest) first
    const puppets = [...state.puppets].sort((a, b) => a.r - b.r)
    for (const p of puppets) this.drawPuppet(state, p, now)
    this.drawSnacks(state, now)
    this.drawParticles(state)
    if (this.frame) drawLayer(ctx, this.frame, 0, 0)
    for (const p of puppets) this.drawBubble(p, now)
    this.drawPopups(state, now)
    this.drawHud(state, now)
    if (debug) this.drawDebug(state)
  }

  /**
   * The mirrored hands, cut out of the camera picture (vision/layerPlan), so kids see their
   * hands behind the puppets over the forest set, not the room. Display modes without the
   * camera picture show only the stage: the puppets follow the hands.
   */
  private drawHands(aspect: number): void {
    const canvas = this.body?.bodyCanvas
    if (!canvas || canvas.width === 0 || !displayShowsCamera()) return
    const rect = coverRect(this.width, this.height, aspect)
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = HANDS_ALPHA
    ctx.translate(rect.x + rect.width, rect.y)
    ctx.scale(-1, 1)
    ctx.drawImage(canvas, 0, 0, rect.width, rect.height)
    ctx.restore()
  }

  // ------------------------------------------------------------- puppets

  private drawPuppet(state: PuppetState, p: Puppet, now: number): void {
    const ctx = this.ctx
    const ch = p.character
    const sick = Math.min(0.9, Math.max(0, 1.4 * (1 - (now - p.yuckAt) / YUCK_MS)))
    const r = p.r * p.grow
    // Rise up from behind the stage, sink down when the hand is gone
    const shown = 1 - (1 - p.shown) ** 3
    const drop = (1 - shown) * this.height * 0.6
    const x = p.x
    const y = p.y + drop
    const downX = -p.ux
    const downY = -p.uy

    // The sock: from the back of the head through the wrist, down the arm, off the stage
    const neckX = x - p.ax * r * 0.45 + downX * r * 0.45
    const neckY = y - p.ay * r * 0.45 + downY * r * 0.45
    const width = r * 1.05
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(neckX, neckY)
    ctx.quadraticCurveTo(p.wristX, p.wristY + drop, p.armX, p.armY + drop)
    ctx.lineTo(p.armX, Math.max(p.armY + drop, this.height) + width)
    ctx.lineCap = 'round'
    ctx.strokeStyle = ch.outline
    ctx.lineWidth = width + r * 0.14
    ctx.stroke()
    ctx.strokeStyle = mix(ch.body, SICK_GREEN, sick)
    ctx.lineWidth = width
    ctx.stroke()
    ctx.lineCap = 'butt'
    ctx.setLineDash([r * 0.22, r * 0.3])
    ctx.strokeStyle = mix(ch.dark, SICK_GREEN, sick)
    ctx.stroke()
    ctx.setLineDash([])

    // A happy bounce after a snack, a squash when the jaws snap
    const happy = state.isHappy(p, now)
    const chomp = (now - p.chompAt) / 160
    const squash = chomp >= 0 && chomp < 1 ? 1 - 0.1 * Math.sin(Math.PI * chomp) : 1
    const bounce = happy ? Math.sin(((now - p.happyAt) / 700) * Math.PI) * r * 0.12 : 0

    ctx.save()
    // The head's own frame: x to the snout, y down, in head radii. A mirrored frame turns
    // the puppet to face left
    ctx.transform(p.ax * r * squash, p.ay * r * squash, downX * r, downY * r, x, y - bounce)
    ctx.lineWidth = 0.07
    ctx.strokeStyle = ch.outline
    this.drawHead(ch, p, now, sick, happy)
    ctx.restore()
  }

  private drawHead(ch: Character, p: Puppet, now: number, sick: number, happy: boolean): void {
    const ctx = this.ctx
    const upper = -p.open * 0.38
    const lower = p.open * 0.62
    const body = mix(ch.body, SICK_GREEN, sick)
    const light = mix(ch.light, SICK_GREEN, sick * 0.8)
    const dark = mix(ch.dark, SICK_GREEN, sick)

    // Inside of the mouth, between the jaws
    const [ux, uy] = turn(0.98, 0.22, upper)
    const [lx, ly] = turn(0.88, 0.22, lower)
    ctx.fillStyle = MOUTH_COLOR
    ctx.beginPath()
    ctx.moveTo(HINGE_X - 0.05, HINGE_Y)
    ctx.lineTo(ux, uy)
    ctx.quadraticCurveTo((ux + lx) / 2 + 0.12, (uy + ly) / 2, lx, ly)
    ctx.closePath()
    ctx.fill()

    // Lower jaw, with the tongue
    ctx.save()
    hinge(ctx, lower)
    ctx.fillStyle = '#FF6F91'
    ctx.beginPath()
    ctx.ellipse(0.3, 0.27, 0.36, 0.1, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = mix(ch.belly, SICK_GREEN, sick)
    ctx.beginPath()
    ctx.moveTo(-0.75, 0.2)
    ctx.quadraticCurveTo(0.1, 0.34, 0.88, 0.24)
    ctx.bezierCurveTo(1.02, 0.32, 0.96, 0.62, 0.6, 0.64)
    ctx.bezierCurveTo(0.1, 0.7, -0.5, 0.64, -0.78, 0.4)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    if (ch.feature === 'monster') {
      // Two bottom teeth
      ctx.fillStyle = 'white'
      for (const tx of [0.35, 0.62]) {
        ctx.beginPath()
        ctx.moveTo(tx - 0.07, 0.29)
        ctx.lineTo(tx, 0.12)
        ctx.lineTo(tx + 0.07, 0.28)
        ctx.closePath()
        ctx.fill()
        ctx.lineWidth = 0.03
        ctx.stroke()
        ctx.lineWidth = 0.07
      }
    }
    ctx.restore()

    // Upper head: what sticks out behind it, the head, then the face
    ctx.save()
    hinge(ctx, upper)
    this.drawBehind(ch, body)
    const shade = ctx.createRadialGradient(-0.3, -0.6, 0.05, -0.05, -0.25, 1.3)
    shade.addColorStop(0, light)
    shade.addColorStop(0.45, body)
    shade.addColorStop(1, dark)
    ctx.fillStyle = shade
    ctx.beginPath()
    ctx.moveTo(-1.0, 0.25)
    ctx.bezierCurveTo(-1.12, -0.55, -0.55, -1.0, 0.05, -0.96)
    ctx.bezierCurveTo(0.6, -0.93, 0.84, -0.62, 0.93, -0.36)
    ctx.bezierCurveTo(1.16, -0.2, 1.16, 0.16, 0.96, 0.23)
    ctx.quadraticCurveTo(0.3, 0.32, -0.3, 0.23)
    ctx.quadraticCurveTo(-0.7, 0.36, -1.0, 0.25)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    this.drawFace(ch, p, now, sick, happy, body, dark)
    ctx.restore()
  }

  /** Spikes, horns and ears go behind the head outline. */
  private drawBehind(ch: Character, body: string): void {
    const ctx = this.ctx
    if (ch.feature === 'dragon') {
      ctx.fillStyle = '#FF9F1C'
      for (const [bx, by] of [[-1.0, -0.1], [-0.88, -0.52], [-0.58, -0.86], [-0.15, -1.0]]) {
        const nx = bx + 0.05
        const ny = by + 0.2
        const n = Math.hypot(nx, ny)
        const ox = nx / n
        const oy = ny / n
        ctx.beginPath()
        ctx.moveTo(bx - oy * 0.15, by + ox * 0.15)
        ctx.lineTo(bx + ox * 0.32, by + oy * 0.32)
        ctx.lineTo(bx + oy * 0.15, by - ox * 0.15)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
    } else if (ch.feature === 'monster') {
      ctx.fillStyle = '#FFF1C9'
      for (const [bx, by, lean] of [[-0.45, -0.8, -0.35], [0.12, -0.93, 0.25]]) {
        ctx.beginPath()
        ctx.moveTo(bx - 0.14, by + 0.06)
        ctx.quadraticCurveTo(bx - 0.12 + lean * 0.3, by - 0.3, bx + lean * 0.6, by - 0.45)
        ctx.quadraticCurveTo(bx + 0.1 + lean * 0.2, by - 0.2, bx + 0.14, by + 0.06)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
    } else if (ch.feature === 'cat') {
      for (const [ax, ay, bx, by, tx, ty] of [[-0.85, -0.45, -0.35, -0.88, -0.82, -1.15], [-0.3, -0.9, 0.22, -0.92, -0.08, -1.32]]) {
        ctx.fillStyle = body
        ctx.beginPath()
        ctx.moveTo(ax, ay)
        ctx.lineTo(tx, ty)
        ctx.lineTo(bx, by)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = '#FFB3C7'
        ctx.beginPath()
        ctx.moveTo(ax * 0.7 + bx * 0.3, ay * 0.7 + by * 0.3)
        ctx.lineTo(tx * 0.75 + (ax + bx) * 0.125, ty * 0.75 + (ay + by) * 0.125)
        ctx.lineTo(ax * 0.3 + bx * 0.7, ay * 0.3 + by * 0.7)
        ctx.closePath()
        ctx.fill()
      }
    }
  }

  private drawFace(ch: Character, p: Puppet, now: number, sick: number, happy: boolean, body: string, dark: string): void {
    const ctx = this.ctx
    const blink = now >= p.blinkAt && now < p.blinkAt + 140
    const mood: Mood = sick > 0.05 ? 'sick' : happy ? 'happy' : blink ? 'blink' : 'open'

    if (ch.feature === 'dragon') {
      ctx.fillStyle = dark
      for (const [nx, ny] of [[0.8, -0.36], [0.97, -0.27]]) {
        ctx.beginPath()
        ctx.ellipse(nx, ny, 0.05, 0.035, -0.4, 0, Math.PI * 2)
        ctx.fill()
      }
      // Fangs
      ctx.fillStyle = 'white'
      ctx.lineWidth = 0.03
      for (const fx of [0.5, 0.76]) {
        ctx.beginPath()
        ctx.moveTo(fx - 0.07, 0.24)
        ctx.lineTo(fx, 0.4)
        ctx.lineTo(fx + 0.07, 0.25)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
      ctx.lineWidth = 0.07
    } else if (ch.feature === 'monster') {
      ctx.fillStyle = dark
      for (const [sx, sy, sr] of [[-0.55, -0.35, 0.1], [0.1, -0.8, 0.07], [-0.78, 0.0, 0.07], [0.62, -0.6, 0.06]]) {
        ctx.beginPath()
        ctx.arc(sx, sy, sr, 0, Math.PI * 2)
        ctx.fill()
      }
    } else if (ch.feature === 'cat') {
      ctx.strokeStyle = dark
      ctx.lineWidth = 0.06
      ctx.beginPath()
      for (const sx of [-0.45, -0.25, -0.05]) {
        ctx.moveTo(sx, -0.95)
        ctx.lineTo(sx + 0.04, -0.75)
      }
      ctx.stroke()
      ctx.strokeStyle = ch.outline
      ctx.lineWidth = 0.025
      ctx.beginPath()
      for (const wy of [-0.16, 0.0, 0.14]) {
        ctx.moveTo(0.78, -0.04)
        ctx.lineTo(1.38, wy - 0.04)
      }
      ctx.stroke()
      ctx.lineWidth = 0.07
      ctx.fillStyle = '#FF7EB6'
      ctx.beginPath()
      ctx.moveTo(0.92, -0.3)
      ctx.lineTo(1.1, -0.28)
      ctx.lineTo(1.02, -0.14)
      ctx.closePath()
      ctx.fill()
    }

    // Rosy cheek
    if (ch.feature !== 'dragon' || happy) {
      ctx.fillStyle = sick > 0.05 ? 'rgba(120, 160, 40, 0.5)' : 'rgba(255, 110, 150, 0.45)'
      ctx.beginPath()
      ctx.ellipse(0.5, -0.02, 0.17, 0.1, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // Eyes: the frog's sit on bumps on top of its head
    const eyes: [number, number, number][] = ch.feature === 'frog'
      ? [[-0.14, -0.88, 0.2], [0.36, -0.82, 0.22]]
      : [[-0.06, -0.52, 0.21], [0.37, -0.48, 0.23]]
    if (ch.feature === 'frog') {
      ctx.fillStyle = body
      for (const [ex, ey, er] of eyes) {
        ctx.beginPath()
        ctx.arc(ex, ey, er * 1.4, Math.PI * 0.9, Math.PI * 2.1)
        ctx.fill()
        ctx.stroke()
      }
    }
    for (const [ex, ey, er] of eyes) this.drawEye(ex, ey, er, p, mood, ch.feature === 'cat', ch.outline)
  }

  private drawEye(x: number, y: number, r: number, p: Puppet, mood: Mood, slit: boolean, outline: string): void {
    const ctx = this.ctx
    ctx.strokeStyle = outline
    if (mood !== 'open') {
      ctx.lineWidth = 0.07
      ctx.lineCap = 'round'
      ctx.beginPath()
      if (mood === 'happy') {
        ctx.arc(x, y + r * 0.4, r * 0.75, Math.PI * 1.15, Math.PI * 1.85)
      } else if (mood === 'sick') {
        // Squeezed shut: > <
        ctx.moveTo(x - r * 0.6, y - r * 0.5)
        ctx.lineTo(x + r * 0.4, y)
        ctx.lineTo(x - r * 0.6, y + r * 0.5)
      } else {
        ctx.arc(x, y - r * 0.3, r * 0.85, Math.PI * 0.2, Math.PI * 0.8)
      }
      ctx.stroke()
      ctx.lineCap = 'butt'
      return
    }
    ctx.fillStyle = 'white'
    ctx.lineWidth = 0.05
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    const look = Math.max(1, Math.hypot(p.lookX, p.lookY))
    const px = x + (p.lookX / look) * r * 0.42
    const py = y + (p.lookY / look) * r * 0.42
    ctx.fillStyle = '#1C1530'
    ctx.beginPath()
    if (slit) ctx.ellipse(px, py, r * 0.3, r * 0.55, 0, 0, Math.PI * 2)
    else ctx.arc(px, py, r * 0.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'white'
    ctx.beginPath()
    ctx.arc(px - r * 0.16, py - r * 0.2, r * 0.16, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = 0.07
  }

  private drawBubble(p: Puppet, now: number): void {
    const age = now - p.bubbleAt
    if (age > BUBBLE_MS || !p.bubble || p.shown < 0.5) return
    const ctx = this.ctx
    const r = p.r * p.grow
    const pop = Math.min(1, age / 140)
    const fade = Math.min(1, (BUBBLE_MS - age) / 200)
    const size = Math.max(20, Math.min(34, r * 0.4)) * (0.6 + 0.4 * pop) * textScale()
    // Above the head, toward the snout
    const x = Math.min(this.width - 120, Math.max(120, p.x + p.ax * r * 0.4))
    const y = Math.max(this.height * VALANCE + size * 1.5, p.y - r * 1.55 - size)
    ctx.font = `800 ${size}px ${FONT_FAMILY}`
    const text = t(p.bubble)
    const w = ctx.measureText(text).width + size * 1.1
    const h = size * 1.6
    ctx.globalAlpha = fade
    ctx.fillStyle = 'white'
    ctx.strokeStyle = INK
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2)
    ctx.moveTo(x - size * 0.3, y + h / 2 - 2)
    ctx.lineTo(x - size * 0.1 + (p.x - x) * 0.15, y + h / 2 + size * 0.6)
    ctx.lineTo(x + size * 0.25, y + h / 2 - 2)
    ctx.stroke()
    ctx.fill()
    ctx.fillStyle = p.yuckAt === p.bubbleAt ? '#5E8A1A' : p.character.outline
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x, y + size * 0.05)
    ctx.globalAlpha = 1
  }

  // ------------------------------------------------------------- snacks

  private drawSnacks(state: PuppetState, now: number): void {
    const ctx = this.ctx
    for (const s of state.snacks) {
      if (!s.active) continue
      const size = (s.r * 2) / SPRITE_FILL
      // Inside an open mouth: it wiggles and shines, so kids know to close
      const inMouth = now - s.mouthAt < 150
      if (s.kind.gold) {
        const pulse = 1 + Math.sin(now / 160) * 0.1
        ctx.drawImage(this.goldGlow, s.x - s.r * 1.9 * pulse, s.y - s.r * 1.9 * pulse, s.r * 3.8 * pulse, s.r * 3.8 * pulse)
      }
      if (inMouth) ctx.drawImage(this.mouthGlow, s.x - s.r * 1.7, s.y - s.r * 1.7, s.r * 3.4, s.r * 3.4)
      const wiggle = inMouth ? Math.sin(now / 30) * 0.25 : 0
      drawSprite(ctx, s.kind.sprite, s.x, s.y, size * (inMouth ? 1.08 : 1), s.rot + wiggle)
      if (s.kind.yucky) this.drawStink(s, now)
    }
  }

  /** Wavy green lines rising from the stinky sock. */
  private drawStink(s: Snack, now: number): void {
    const ctx = this.ctx
    ctx.strokeStyle = 'rgba(150, 200, 60, 0.85)'
    ctx.lineWidth = Math.max(2, s.r * 0.09)
    ctx.lineCap = 'round'
    for (let i = 0; i < 3; i++) {
      const t = ((now / 900 + i / 3) % 1)
      const x0 = s.x + (i - 1) * s.r * 0.55
      const y0 = s.y - s.r * (0.9 + t * 0.9)
      ctx.globalAlpha = Math.sin(t * Math.PI)
      ctx.beginPath()
      for (let k = 0; k <= 6; k++) {
        const yy = y0 - (k / 6) * s.r * 0.7
        const xx = x0 + Math.sin(k * 1.4 + now / 200) * s.r * 0.12
        if (k === 0) ctx.moveTo(xx, yy)
        else ctx.lineTo(xx, yy)
      }
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.lineCap = 'butt'
  }

  private drawParticles(state: PuppetState): void {
    const ctx = this.ctx
    for (const p of state.particles) {
      if (!p.active) continue
      ctx.globalAlpha = Math.min(1, p.life * 1.5)
      if (p.spark) {
        const size = p.size * 5
        ctx.drawImage(this.spotGlow, p.x - size / 2, p.y - size / 2, size, size)
      }
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawPopups(state: PuppetState, now: number): void {
    const ctx = this.ctx
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const popup of state.popups) {
      const t = (now - popup.at) / POPUP_MS
      const size = (popup.big ? 52 : 38) * (t < 0.15 ? 0.6 + t / 0.15 * 0.4 : 1) * textScale()
      ctx.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3
      ctx.font = `800 ${size}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, popup.text, popup.x, popup.y - t * 60, popup.color, 7)
    }
    ctx.globalAlpha = 1
  }

  // ------------------------------------------------------------- HUD

  private drawHud(state: PuppetState, now: number): void {
    const ctx = this.ctx
    const left = Math.max(40, this.width * CURTAIN) + 12
    // Below the Back button, which is wider in Serbian ("Nazad")
    const top = this.hudTop
    drawSprite(ctx, 'puppets-cookie', left + 24, top + 28, 52)
    ctx.font = font(SCORE_SIZE)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, String(state.score), left + 56, top + 30, 'white', 8)

    if (state.multiplier > 1) {
      const pop = Math.max(0, 1 - (now - state.comboAt) / 300)
      ctx.font = font(COMBO_SIZE)
      ctx.save()
      ctx.translate(left + 8, top + 30 + 48 * textScale())
      ctx.scale(1 + pop * 0.4, 1 + pop * 0.4)
      drawOutlinedText(ctx, `x${state.multiplier}`, 0, 0, '#FFD23F', 6)
      ctx.restore()
    }

    // Clock: a pie that empties; red and pulsing in the last 10 seconds
    const remaining = Math.max(0, ROUND_MS - state.time)
    const x = this.width / 2
    const y = Math.max(34, this.height * VALANCE * 0.5)
    const hurry = remaining < 10000 && state.playing
    const r = 26 * (hurry ? 1 + Math.max(0, Math.sin(now / 160)) * 0.1 : 1)
    ctx.fillStyle = 'rgba(43, 45, 91, 0.75)'
    ctx.beginPath()
    ctx.arc(x, y, r + 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = hurry ? '#FF5D5D' : '#FFD23F'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + (remaining / ROUND_MS) * Math.PI * 2)
    ctx.closePath()
    ctx.fill()
    ctx.font = font(TIME_SIZE)
    ctx.textAlign = 'center'
    drawOutlinedText(ctx, String(Math.ceil(remaining / 1000)), x, y + 1, 'white', 5)
  }

  private drawDebug(state: PuppetState): void {
    const ctx = this.ctx
    ctx.lineWidth = 2
    for (const p of state.puppets) {
      const zone = state.mouthZone(p)
      ctx.strokeStyle = p.armed ? '#3DDC97' : '#FF5D5D'
      ctx.beginPath()
      ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'yellow'
      ctx.fillRect(p.wristX - 4, p.wristY - 4, 8, 8)
      ctx.font = `700 16px ${FONT_FAMILY}`
      ctx.textAlign = 'center'
      // i18n-ignore
      ctx.fillText(`open ${p.open.toFixed(2)} [${p.closedAt.toFixed(2)}-${p.openAt.toFixed(2)}]`, p.x, p.y + p.r * 1.4)
    }
  }
}

type Mood = 'open' | 'blink' | 'happy' | 'sick'

/** Turns the canvas around the jaw hinge. */
function hinge(ctx: CanvasRenderingContext2D, angle: number): void {
  ctx.translate(HINGE_X, HINGE_Y)
  ctx.rotate(angle)
  ctx.translate(-HINGE_X, -HINGE_Y)
}

/** A point of a jaw turned around the hinge. */
function turn(x: number, y: number, angle: number): [number, number] {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const dx = x - HINGE_X
  const dy = y - HINGE_Y
  return [HINGE_X + dx * c - dy * s, HINGE_Y + dx * s + dy * c]
}

/** Night-blue theater wall with two warm spotlights. */
function paintBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const wall = ctx.createLinearGradient(0, 0, 0, h)
  wall.addColorStop(0, '#24164A')
  wall.addColorStop(0.55, '#3E2A78')
  wall.addColorStop(1, '#2A1B55')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, w, h)
  // Little stars on the wall
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  ctx.fillStyle = 'rgba(255, 240, 200, 0.5)'
  for (let i = 0; i < 60; i++) {
    ctx.beginPath()
    ctx.arc(random() * w, random() * h * 0.8, 1 + random() * 1.8, 0, Math.PI * 2)
    ctx.fill()
  }
  // Spotlight beams from the top
  for (const sx of [0.3, 0.7]) {
    const beam = ctx.createLinearGradient(0, 0, 0, h)
    beam.addColorStop(0, 'rgba(255, 236, 170, 0.22)')
    beam.addColorStop(1, 'rgba(255, 236, 170, 0.03)')
    ctx.fillStyle = beam
    ctx.beginPath()
    ctx.moveTo(w * sx - w * 0.03, 0)
    ctx.lineTo(w * sx + w * 0.03, 0)
    ctx.lineTo(w * sx + w * 0.17, h)
    ctx.lineTo(w * sx - w * 0.17, h)
    ctx.closePath()
    ctx.fill()
  }
}

/** Red curtains at the sides, a scalloped valance on top and the wooden front of the stage. */
function paintFrame(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cw = Math.max(40, w * CURTAIN)
  const valance = h * VALANCE
  const board = h * BOARD

  // Side curtains with folds, gathered a little at the tie
  for (const side of [0, 1]) {
    ctx.save()
    if (side === 1) {
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
    }
    const folds = ctx.createLinearGradient(0, 0, cw * 1.3, 0)
    for (let i = 0; i <= 6; i++) folds.addColorStop(i / 6, i % 2 === 0 ? '#B3122E' : '#E23A4E')
    ctx.fillStyle = folds
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(cw * 1.35, 0)
    ctx.quadraticCurveTo(cw * 0.7, h * 0.4, cw * 0.75, h * 0.55)
    ctx.quadraticCurveTo(cw * 1.0, h * 0.8, cw * 1.25, h)
    ctx.lineTo(0, h)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#6E0A1C'
    ctx.lineWidth = 3
    ctx.stroke()
    // Gold tie
    ctx.fillStyle = '#FFC93D'
    ctx.strokeStyle = '#A86A00'
    ctx.beginPath()
    ctx.ellipse(cw * 0.55, h * 0.55, cw * 0.32, cw * 0.12, 0.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  // Valance with scallops and gold trim
  const scallops = Math.max(6, Math.round(w / 110))
  const sw = w / scallops
  const drape = ctx.createLinearGradient(0, 0, 0, valance)
  drape.addColorStop(0, '#8E0E25')
  drape.addColorStop(1, '#D42A42')
  ctx.fillStyle = drape
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(w, 0)
  ctx.lineTo(w, valance * 0.7)
  for (let i = scallops - 1; i >= 0; i--) {
    ctx.quadraticCurveTo((i + 0.5) * sw, valance * 1.25, i * sw, valance * 0.7)
  }
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#FFC93D'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(w, valance * 0.7)
  for (let i = scallops - 1; i >= 0; i--) {
    ctx.quadraticCurveTo((i + 0.5) * sw, valance * 1.25, i * sw, valance * 0.7)
  }
  ctx.stroke()
  ctx.fillStyle = '#FFC93D'
  for (let i = 0; i < scallops; i++) {
    ctx.beginPath()
    ctx.arc((i + 0.5) * sw, valance * 0.98, 6, 0, Math.PI * 2)
    ctx.fill()
  }

  // Front of the stage: the puppets come up from behind it
  const top = h - board
  const wood = ctx.createLinearGradient(0, top, 0, h)
  wood.addColorStop(0, '#A8602C')
  wood.addColorStop(1, '#6B3514')
  ctx.fillStyle = wood
  ctx.fillRect(0, top, w, board)
  ctx.strokeStyle = 'rgba(60, 25, 8, 0.45)'
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let x = w * 0.08; x < w; x += w / 9) {
    ctx.moveTo(x, top + 8)
    ctx.lineTo(x, h)
  }
  ctx.stroke()
  ctx.fillStyle = '#FFC93D'
  ctx.fillRect(0, top - 4, w, 9)
  ctx.fillStyle = '#A86A00'
  ctx.fillRect(0, top + 5, w, 2)
  // Stars on the board
  ctx.fillStyle = '#FFD23F'
  for (const sx of [0.3, 0.5, 0.7]) {
    const cx = w * sx
    const cy = top + board * 0.55
    const r = Math.min(board * 0.28, 18)
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const rr = i % 2 === 0 ? r : r * 0.45
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
    }
    ctx.closePath()
    ctx.fill()
  }
}
