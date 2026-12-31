import { coverRect, type BodyLayers } from '../../renderer/body'
import { drawPlayer } from '../../renderer/player'
import { Scene } from '../../game/art'
import { flashAlpha } from '../../game/access'
import { BACK_BOTTOM, beginHud, createGlow, drawOutlinedText, FONT_FAMILY, FrameClock, INK, NO_INSETS, Shake, type Viewport } from '../../renderer/canvas'
import { drawSprite, getSprite } from '../../renderer/sprites'
import { GUARD_GLOVES, KO_MS, LEVELS, ROUND_MS, SWING_MS, ZONE_X, ZONE_Y, type BoxingState } from './BoxingState'
import type { Hand, PunchInput } from './PunchInput'
import { t } from './text'

/**
 * Robot sprite layout, in robot sizes from the sprite center (see sprites_boxing.py):
 * the face screen, the shoulder balls and the bottom of the waist.
 */
const ROBOT = { faceY: -0.2, faceW: 0.276, faceH: 0.208, shoulderX: 0.24, shoulderY: 0.07, waistY: 0.445 }
const GLOVE_SIZE = 0.24 // robot gloves, in robot sizes
const PLAYER_GLOVE = 0.29 // player gloves, in screen heights
const PUNCH_ANIM_MS = 280
/** A new hit flash of the robot starts no sooner than this after the last one, ms. */
const FLASH_GAP_MS = 400
const EYE = '#7FF5FF'
const ANGRY = '#FF8A5C'

const BANNER_FONT = `800 84px ${FONT_FAMILY}`
const POPUP_FONT = `800 34px ${FONT_FAMILY}`
const SCORE_FONT = `800 44px ${FONT_FAMILY}`
const TIMER_FONT = `800 34px ${FONT_FAMILY}`
const SMALL_FONT = `800 20px ${FONT_FAMILY}`
const BANG_FONT = `900 64px ${FONT_FAMILY}`

const easeOut = (t: number) => 1 - (1 - t) * (1 - t)

export class BoxingRenderer {
  private width = 0
  private height = 0
  /** The robot crowd picture, darkened and soft so the robot and the gloves stand out. */
  private readonly scene = new Scene('boxing-arena', null, { wash: 'rgba(27, 20, 70, 0.3)', blur: 2 })
  private view: Viewport = { width: 0, height: 0, dpr: 1, safe: NO_INSETS }
  /** Bottom of the KO meter in CSS pixels; a narrow screen shows the player picture below it. */
  private hudBottom = 0
  private compactHud = false
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private readonly zoneGlow = createGlow('rgba(255, 230, 90, 0.9)')
  private readonly powerGlow = createGlow('rgba(255, 200, 40, 0.95)')
  private readonly dangerGlow = createGlow('rgba(255, 110, 40, 0.95)')
  private readonly eyeGlow = createGlow('rgba(127, 245, 255, 0.55)', 64)
  /** White silhouettes of the robots, for the hit flash. */
  private readonly flashes = new Map<string, HTMLCanvasElement>()
  /** Game clock of the hit that started the last hit flash. */
  private flashFrom = -Infinity
  /** Robot gloves: drawn position (robot sizes from the sprite center) and scale. */
  private readonly gloveX = [-0.12, 0.12]
  private readonly gloveY = [-0.2, -0.2]
  private readonly gloveS = [1, 1]

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {}

  triggerShake(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.scene.setLayer(view, (ctx, width, height) => {
      if (!this.scene.paint(ctx, 0, 0, width, height, 0.35)) paintArena(ctx, width, height)
      paintRing(ctx, width, height)
    })
  }

  render(state: BoxingState, input: PunchInput, now: number): void {
    const ctx = this.ctx
    const f = this.clock.tick(now)
    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)

    const arena = this.scene.layer
    if (arena) {
      const shift = -input.shownLean * this.height * 0.04
      ctx.drawImage(arena, -30 + shift, -20, this.width + 60, this.height + 40)
    }
    this.drawWindupTint(state)
    this.drawRobot(state, f)
    this.drawParticles(state)
    this.drawSwing(state)
    this.drawPlayerGloves(state, input, now)
    this.drawOuch(state)
    ctx.restore()

    this.drawWindupHelp(state)
    this.drawPopups(state)
    this.drawBanner(state)
    this.drawHud(state)
    this.drawCamera()
  }

  // ------------------------------------------------------------- robot

  private drawRobot(state: BoxingState, f: number): void {
    const ctx = this.ctx
    const s = state.size
    const t = state.clock - state.phaseAt
    const level = LEVELS[state.level]
    let x = state.ox
    let y = state.oy + Math.sin(state.clock / 260) * s * 0.008
    let angle = state.tilt
    let scale = 1
    let alpha = 1

    switch (state.phase) {
      case 'enter': {
        // Drops in from above and bounces on its spring
        const p = Math.min(1, t / 1300)
        y -= this.height * 1.1 * (1 - bounce(p))
        break
      }
      case 'windup': {
        const p = Math.min(1, t / state.windupMs)
        scale = 1 - 0.06 * easeOut(p)
        angle += -state.attackSide * 0.12 * easeOut(p) + Math.sin(state.clock / 40) * 0.01 * p
        break
      }
      case 'swing':
        scale = 0.94 + 0.12 * Math.min(1, t / SWING_MS)
        angle += state.attackSide * 0.1
        break
      case 'ko': {
        // Spins, tips over and sinks out of view
        const p = Math.min(1, t / KO_MS)
        angle += Math.sign(state.tilt || 1) * Math.min(1, p * 2.2) * 1.3
        y += this.height * 0.9 * Math.max(0, p - 0.45) ** 2 * 3
        alpha = p > 0.85 ? (1 - p) / 0.15 : 1
        break
      }
    }
    const squash = state.squash * 0.08
    const pivotY = y + ROBOT.waistY * s

    if (state.phase !== 'ko' || t < KO_MS * 0.4) this.drawSpring(x, pivotY, s)

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(x, pivotY)
    ctx.rotate(angle)
    ctx.scale(scale * (1 + squash), scale * (1 - squash))
    ctx.translate(0, -ROBOT.waistY * s)

    ctx.drawImage(getSprite(level.sprite), -s / 2, -s / 2, s, s)
    // Fast punches hit up to 8 times a second: a new flash starts no sooner than FLASH_GAP_MS
    // after the last one, so the robot never flashes more than 3 times a second
    if (state.hurtAt < this.flashFrom || state.hurtAt - this.flashFrom >= FLASH_GAP_MS) this.flashFrom = state.hurtAt
    const flash = state.clock - this.flashFrom
    if (flash < 140) {
      ctx.globalAlpha = alpha * flashAlpha((1 - flash / 140) * 0.8)
      ctx.drawImage(this.flash(level.sprite), -s / 2, -s / 2, s, s)
      ctx.globalAlpha = alpha
    }
    this.drawFace(state, s)
    this.drawZones(state, s)
    this.drawArmsAndGloves(state, s, f)
    if (state.phase === 'dazed' || state.phase === 'ko') this.drawDizzyStars(state, s)
    if (state.phase === 'windup') this.drawBang(state, s, t)
    ctx.restore()
  }

  private drawSpring(x: number, top: number, s: number): void {
    const ctx = this.ctx
    const bottom = this.height * 1.02
    if (bottom <= top) return
    const w = s * 0.13
    ctx.fillStyle = 'rgba(20, 10, 50, 0.35)'
    ctx.beginPath()
    ctx.ellipse(x, bottom - 4, w * 1.5, w * 0.35, 0, 0, Math.PI * 2)
    ctx.fill()
    const coils = 5
    const step = (bottom - top) / coils
    ctx.lineCap = 'round'
    for (const [color, width] of [['#5B6378', s * 0.035], ['#D9DEE8', s * 0.018]] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(x, top)
      for (let i = 0; i < coils; i++) {
        const y0 = top + i * step
        ctx.quadraticCurveTo(x + w, y0 + step * 0.25, x, y0 + step * 0.5)
        ctx.quadraticCurveTo(x - w, y0 + step * 0.75, x, y0 + step)
      }
      ctx.stroke()
    }
  }

  private flash(sprite: string): HTMLCanvasElement {
    let canvas = this.flashes.get(sprite)
    if (canvas) return canvas
    const img = getSprite(sprite)
    canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const c = canvas.getContext('2d')!
    c.drawImage(img, 0, 0)
    c.globalCompositeOperation = 'source-in'
    c.fillStyle = '#FFFFFF'
    c.fillRect(0, 0, canvas.width, canvas.height)
    this.flashes.set(sprite, canvas)
    return canvas
  }

  private drawFace(state: BoxingState, s: number): void {
    const ctx = this.ctx
    const cy = ROBOT.faceY * s
    const ex = s * 0.062
    const ey = cy - s * 0.012
    const ew = s * 0.042
    const eh = s * 0.068
    const lw = s * 0.016
    const c = state.clock
    const dizzy = state.phase === 'dazed' || state.phase === 'ko'
    const angry = state.phase === 'windup' || state.phase === 'swing'
    const hurt = c - state.hurtAt < 380
    const happy = c - state.happyAt < 800

    ctx.drawImage(this.eyeGlow, -s * 0.15, cy - s * 0.1, s * 0.3, s * 0.2)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = lw
    ctx.strokeStyle = angry ? ANGRY : EYE
    ctx.fillStyle = angry ? ANGRY : EYE

    for (const side of [-1, 1]) {
      const x = side * ex
      ctx.beginPath()
      if (dizzy) {
        // Spiral eyes
        const turn = c / 160 * side
        for (let i = 0; i <= 24; i++) {
          const a = turn + i * 0.5
          const r = (i / 24) * ew * 0.9
          if (i === 0) ctx.moveTo(x + Math.cos(a) * r, ey + Math.sin(a) * r)
          else ctx.lineTo(x + Math.cos(a) * r, ey + Math.sin(a) * r)
        }
        ctx.stroke()
      } else if (hurt) {
        // > <
        ctx.moveTo(x - side * ew * 0.5, ey - eh * 0.35)
        ctx.lineTo(x + side * ew * 0.5, ey)
        ctx.lineTo(x - side * ew * 0.5, ey + eh * 0.35)
        ctx.stroke()
      } else if (happy) {
        // ^ ^
        ctx.moveTo(x - ew * 0.6, ey + eh * 0.15)
        ctx.lineTo(x, ey - eh * 0.25)
        ctx.lineTo(x + ew * 0.6, ey + eh * 0.15)
        ctx.stroke()
      } else if (angry) {
        // Eyes with a slanted top, like frowning brows
        ctx.moveTo(x - ew / 2, ey - eh * (side < 0 ? 0.5 : 0.15))
        ctx.lineTo(x + ew / 2, ey - eh * (side < 0 ? 0.15 : 0.5))
        ctx.lineTo(x + ew / 2, ey + eh / 2)
        ctx.lineTo(x - ew / 2, ey + eh / 2)
        ctx.closePath()
        ctx.fill()
      } else {
        const blink = (c % 3300) < 130 ? 0.15 : 1
        ctx.roundRect(x - ew / 2, ey - (eh * blink) / 2, ew, eh * blink, ew / 2)
        ctx.fill()
      }
    }

    // Mouth
    const my = cy + s * 0.058
    const mw = s * 0.045
    ctx.beginPath()
    if (hurt || dizzy) {
      ctx.ellipse(0, my, mw * 0.35, mw * 0.3, 0, 0, Math.PI * 2)
      ctx.stroke()
    } else if (angry) {
      ctx.moveTo(-mw * 0.6, my)
      ctx.lineTo(mw * 0.6, my)
      ctx.stroke()
    } else {
      ctx.arc(0, my - mw * (happy ? 0.6 : 0.8), mw * (happy ? 0.8 : 0.6), 0.25 * Math.PI, 0.75 * Math.PI)
      ctx.stroke()
    }
  }

  /** Open spots glow and pulse: that is where punches land. */
  private drawZones(state: BoxingState, s: number): void {
    if (state.phase === 'ko' || state.phase === 'enter' || state.phase === 'done') return
    const ctx = this.ctx
    const mask = state.guardMask
    const pulse = 0.5 + 0.5 * Math.sin(state.clock / 140)
    const glow = state.powerReady ? this.powerGlow : this.zoneGlow
    for (let zone = 0; zone < 4; zone++) {
      if (mask & (1 << zone)) continue
      const x = ZONE_X[zone] * s
      const y = ZONE_Y[zone] * s
      const r = s * (0.1 + 0.015 * pulse)
      ctx.globalAlpha = 0.45 + 0.35 * pulse
      ctx.drawImage(glow, x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8)
      ctx.globalAlpha = 0.6 + 0.4 * pulse
      ctx.strokeStyle = state.powerReady ? '#FFB020' : '#FFFFFF'
      ctx.lineWidth = s * 0.008
      ctx.setLineDash([s * 0.02, s * 0.015])
      ctx.lineDashOffset = -state.clock / 30
      ctx.beginPath()
      ctx.arc(x, y, r * 0.75, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.setLineDash([])
    ctx.globalAlpha = 1
  }

  private drawArmsAndGloves(state: BoxingState, s: number, f: number): void {
    const ctx = this.ctx
    const t = state.clock - state.phaseAt
    const attacker = state.attackSide < 0 ? 0 : 1
    // A glove that flew at the player is not on its arm until it comes back
    const detached = state.phase === 'swing' || state.clock - state.swingEndAt < 350
    const k = 1 - Math.pow(0.78, f)

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1
      let tx: number
      let ty: number
      let ts = 1
      if (state.phase === 'dazed' || state.phase === 'ko' || state.phase === 'enter') {
        tx = side * 0.27
        ty = 0.3 + Math.sin(state.clock / 200 + i) * 0.02
      } else if ((state.phase === 'windup' || state.phase === 'swing') && i === attacker) {
        tx = state.attackSide * 0.42
        ty = -0.3 + Math.sin(state.clock / 35) * 0.006
        ts = 0.85
      } else if (state.phase === 'windup' || state.phase === 'swing') {
        tx = -state.attackSide * 0.12
        ty = -0.2
      } else {
        const g = GUARD_GLOVES[state.guard]
        tx = g[i * 2]
        ty = g[i * 2 + 1]
      }
      if (i === state.bumpGlove) {
        const b = state.clock - state.bumpAt
        if (b < 220) ty -= Math.sin((b / 220) * Math.PI) * 0.04
      }
      this.gloveX[i] += (tx - this.gloveX[i]) * k
      this.gloveY[i] += (ty - this.gloveY[i]) * k
      this.gloveS[i] += (ts - this.gloveS[i]) * k
      if (detached && i === attacker) continue

      const gx = this.gloveX[i] * s
      const gy = this.gloveY[i] * s
      const sx = side * ROBOT.shoulderX * s
      const sy = ROBOT.shoulderY * s
      // Bendy metal arm: dark outline, light tube, rings
      const mx = (sx + gx) / 2 + side * s * 0.05
      const my = (sy + gy) / 2 + s * 0.06
      ctx.lineCap = 'round'
      ctx.strokeStyle = '#5B6378'
      ctx.lineWidth = s * 0.06
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.quadraticCurveTo(mx, my, gx, gy)
      ctx.stroke()
      ctx.strokeStyle = '#D9DEE8'
      ctx.lineWidth = s * 0.042
      ctx.stroke()
      ctx.strokeStyle = '#AEB6C6'
      ctx.lineWidth = s * 0.044
      ctx.setLineDash([s * 0.008, s * 0.03])
      ctx.stroke()
      ctx.setLineDash([])

      if (state.phase === 'windup' && i === attacker) {
        const p = Math.min(1, t / state.windupMs)
        // One pulse in 440 ms: slower than 3 a second
        const r = s * (0.18 + 0.08 * p) * (0.9 + 0.1 * Math.sin(state.clock / 70))
        ctx.globalAlpha = 0.5 + 0.5 * p
        ctx.drawImage(this.dangerGlow, gx - r, gy - r, r * 2, r * 2)
        ctx.globalAlpha = 1
      }
      const size = s * GLOVE_SIZE * this.gloveS[i]
      drawSprite(ctx, LEVELS[state.level].glove, gx, gy, size, side * 0.12, i === 0 ? 1 : -1)
    }
  }

  private drawDizzyStars(state: BoxingState, s: number): void {
    for (let i = 0; i < 3; i++) {
      const a = state.clock / 260 + (i * Math.PI * 2) / 3
      drawSprite(this.ctx, 'star', Math.cos(a) * s * 0.17, -0.44 * s + Math.sin(a) * s * 0.04, s * 0.07, a)
    }
  }

  /** "!" bubble over the robot's head while it winds up. */
  private drawBang(state: BoxingState, s: number, t: number): void {
    const ctx = this.ctx
    const pop = Math.min(1, t / 150)
    const x = -state.attackSide * s * 0.3
    const y = -0.36 * s + Math.sin(state.clock / 90) * s * 0.01
    const r = s * 0.07 * pop
    ctx.fillStyle = '#FFD23F'
    ctx.strokeStyle = INK
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.font = BANG_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.save()
    ctx.translate(x, y + r * 0.06)
    ctx.scale(r / 40, r / 40)
    ctx.fillStyle = '#E8343C'
    ctx.fillText('!', 0, 0)
    ctx.restore()
  }

  // ------------------------------------------------------------- the big swing

  private drawWindupTint(state: BoxingState): void {
    if (state.phase !== 'windup' && state.phase !== 'swing') return
    const ctx = this.ctx
    const t = state.clock - state.phaseAt
    const p = state.phase === 'swing' ? 1 : Math.min(1, t / state.windupMs)
    const pulse = 0.6 + 0.4 * Math.sin(state.clock / 70)
    const fromLeft = state.attackSide < 0
    const w = this.width * 0.35
    const x0 = fromLeft ? 0 : this.width
    const g = ctx.createLinearGradient(x0, 0, fromLeft ? w : this.width - w, 0)
    // A wide orange glow that pulses 2.3 times a second: a flash for calm effects
    g.addColorStop(0, `rgba(255, 110, 40, ${flashAlpha(0.45 * p * pulse)})`)
    g.addColorStop(1, 'rgba(255, 110, 40, 0)')
    ctx.fillStyle = g
    ctx.fillRect(fromLeft ? 0 : this.width - w, 0, w, this.height)
  }

  /** While the robot winds up: arrows to step aside and the gloves-up sign. */
  private drawWindupHelp(state: BoxingState): void {
    if (state.phase !== 'windup') return
    const ctx = this.ctx
    const t = state.clock - state.phaseAt
    const pop = easeOut(Math.min(1, t / 200))
    const pulse = 1 + 0.08 * Math.sin(state.clock / 90)
    const h = this.height
    const y = h * 0.52
    for (const side of [-1, 1]) {
      const x = this.width / 2 + side * this.width * 0.4
      const r = h * 0.07 * pop * pulse
      ctx.beginPath()
      ctx.moveTo(x + side * r, y)
      ctx.lineTo(x - side * r * 0.4, y - r)
      ctx.lineTo(x - side * r * 0.4, y - r * 0.45)
      ctx.lineTo(x - side * r * 1.2, y - r * 0.45)
      ctx.lineTo(x - side * r * 1.2, y + r * 0.45)
      ctx.lineTo(x - side * r * 0.4, y + r * 0.45)
      ctx.lineTo(x - side * r * 0.4, y + r)
      ctx.closePath()
      ctx.lineJoin = 'round'
      ctx.lineWidth = 6
      ctx.strokeStyle = INK
      ctx.stroke()
      ctx.fillStyle = '#FFFFFF'
      ctx.fill()
    }
    // Gloves-up sign at the bottom: two small gloves in front of a face
    const cx = this.width / 2
    const cy = h * 0.9
    const r = h * 0.075 * pop * pulse
    ctx.fillStyle = 'rgba(43, 45, 91, 0.85)'
    ctx.beginPath()
    ctx.roundRect(cx - r * 2, cy - r * 1.1, r * 4, r * 2.2, r * 0.6)
    ctx.fill()
    ctx.fillStyle = '#F5C9A0'
    ctx.beginPath()
    ctx.arc(cx, cy + r * 0.1, r * 0.75, 0, Math.PI * 2)
    ctx.fill()
    drawSprite(ctx, 'boxing-glove-player', cx - r * 0.55, cy, r * 1.4, 0.2)
    drawSprite(ctx, 'boxing-glove-player', cx + r * 0.55, cy, r * 1.4, -0.2, -1)
  }

  /** The glove that flies at the player, then past them, off their gloves or into the screen. */
  private drawSwing(state: BoxingState): void {
    const ctx = this.ctx
    const t = state.clock - state.phaseAt
    const s = state.size
    const side = state.attackSide
    const glove = LEVELS[state.level].glove
    const startX = state.ox + side * 0.42 * s
    const startY = state.oy - 0.3 * s
    // Aimed at where the player stood: it moves with the view, so a step aside makes it miss
    const endX = state.ox + side * this.width * 0.06
    const endY = this.height * 0.42
    const big = this.height * 0.75
    let x: number
    let y: number
    let size: number
    let alpha = 1

    if (state.phase === 'swing') {
      const p = Math.min(1, t / SWING_MS)
      const e = p * p
      x = startX + (endX - startX) * e
      y = startY + (endY - startY) * e
      size = s * GLOVE_SIZE * 0.85 + (big - s * GLOVE_SIZE * 0.85) * e
      // Speed lines behind it
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'
      ctx.lineWidth = 5
      ctx.lineCap = 'round'
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath()
        ctx.moveTo(x + side * size * 0.55, y + i * size * 0.12)
        ctx.lineTo(x + side * size * (0.75 + 0.1 * (i & 1)), y + i * size * 0.14)
        ctx.stroke()
      }
    } else if (state.clock - state.swingEndAt < 350) {
      const p = (state.clock - state.swingEndAt) / 350
      if (state.swingResult === 'dodge') {
        // Whooshes on past the player
        x = endX - side * this.width * 0.8 * p
        y = endY + this.height * 0.05 * p
        size = big * (1 + 0.3 * p)
        alpha = 1 - p
      } else if (state.swingResult === 'block') {
        // Bounces off the player's gloves
        x = endX + side * this.width * 0.15 * p
        y = endY - this.height * 0.15 * p
        size = big * (1 - 0.5 * p)
        alpha = 1 - p
        ctx.strokeStyle = `rgba(124, 255, 138, ${1 - p})`
        ctx.lineWidth = 14 * (1 - p) + 2
        ctx.beginPath()
        ctx.arc(this.width / 2, this.height * 0.42, this.height * (0.2 + 0.35 * p), 0, Math.PI * 2)
        ctx.stroke()
      } else {
        // Stays a moment on the screen, then pulls back
        const back = Math.max(0, (p - 0.4) / 0.6)
        x = endX + (startX - endX) * back
        y = endY + (startY - endY) * back
        size = big - (big - s * GLOVE_SIZE) * back
        alpha = 1 - back * 0.5
      }
    } else {
      return
    }
    ctx.globalAlpha = alpha
    drawSprite(ctx, glove, x, y, size, side * 0.15, side < 0 ? 1 : -1)
    ctx.globalAlpha = 1
  }

  /** The player got bonked: a soft white flash and stars around the view. */
  private drawOuch(state: BoxingState): void {
    const t = state.clock - state.ouchAt
    if (t > 1100) return
    const ctx = this.ctx
    if (t < 400) {
      ctx.globalAlpha = flashAlpha((1 - t / 400) * 0.55)
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(-20, -20, this.width + 40, this.height + 40)
      ctx.globalAlpha = 1
    }
    const a = 1 - t / 1100
    for (let i = 0; i < 5; i++) {
      const angle = t / 300 + (i * Math.PI * 2) / 5
      ctx.globalAlpha = a
      drawSprite(ctx, 'star', this.width / 2 + Math.cos(angle) * this.height * 0.22,
        this.height * 0.4 + Math.sin(angle) * this.height * 0.08, this.height * 0.08, angle)
    }
    ctx.globalAlpha = 1
  }

  // ------------------------------------------------------------- the player

  private drawPlayerGloves(state: BoxingState, input: PunchInput, now: number): void {
    const ctx = this.ctx
    const size = this.height * PLAYER_GLOVE
    for (const hand of input.hands) this.drawPlayerGlove(state, hand, now, size)
    ctx.globalAlpha = 1
  }

  private drawPlayerGlove(state: BoxingState, hand: Hand, now: number, size: number): void {
    const ctx = this.ctx
    const side = hand.side === 0 ? -1 : 1
    let x = hand.x
    let y = hand.y
    let scale = 1
    if (!hand.visible) {
      // Resting low in the corner until the camera finds the hand
      x = this.width / 2 + side * this.height * 0.4
      y = this.height * 0.95
      ctx.globalAlpha = 0.5
    } else {
      ctx.globalAlpha = 1
      const a = (now - hand.punchAt) / PUNCH_ANIM_MS
      if (a >= 0 && a < 1) {
        const k = a < 0.35 ? easeOut(a / 0.35) : 1 - easeOut((a - 0.35) / 0.65)
        x += (hand.aimX - x) * k * 0.8
        y += (hand.aimY - y) * k * 0.8
        scale = 1 - 0.4 * k
        if (a < 0.4) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
          ctx.lineWidth = 6
          ctx.lineCap = 'round'
          for (let i = -1; i <= 1; i++) {
            ctx.beginPath()
            ctx.moveTo(x + i * size * 0.2, y + size * 0.35 * scale)
            ctx.lineTo(x + i * size * 0.25, y + size * (0.55 + 0.25 * k))
            ctx.stroke()
          }
        }
      }
    }
    if (state.powerReady) {
      const r = size * scale * (0.75 + 0.08 * Math.sin(state.clock / 80))
      ctx.drawImage(this.powerGlow, x - r, y - r, r * 2, r * 2)
    }
    drawSprite(ctx, 'boxing-glove-player', x, y, size * scale, -side * 0.18, side < 0 ? 1 : -1)
  }

  // ------------------------------------------------------------- effects and HUD

  private drawParticles(state: BoxingState): void {
    const ctx = this.ctx
    for (const p of state.particles) {
      if (!p.active) continue
      ctx.globalAlpha = Math.min(1, p.life * 1.6)
      if (p.kind === 'star') {
        drawSprite(ctx, 'star', p.x, p.y, p.size, p.rot)
      } else if (p.kind === 'puff') {
        const r = p.size * (1.4 - p.life * 0.6)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
        ctx.beginPath()
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  private drawPopups(state: BoxingState): void {
    const ctx = this.ctx
    ctx.font = POPUP_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of state.popups) {
      if (!p.active) continue
      const t = (state.clock - p.at) / 900
      const pop = Math.min(1, t * 6)
      ctx.save()
      ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1
      ctx.translate(p.x, p.y - t * this.height * 0.08)
      ctx.scale(p.size * pop, p.size * pop)
      drawOutlinedText(ctx, p.text, 0, 0, p.color, 7)
      ctx.restore()
    }
  }

  private drawBanner(state: BoxingState): void {
    const b = state.banner
    const age = state.clock - b.at
    const last = b.key === 'banner.ko' ? KO_MS - 200 : b.key === 'banner.champion' || b.key === 'banner.time' ? 4000 : 900
    if (age > last) return
    const ctx = this.ctx
    const pop = age < 160 ? 0.4 + 0.8 * (age / 160) : age < 260 ? 1.2 - 0.2 * ((age - 160) / 100) : 1
    const scale = Math.min(this.width / 900, this.height / 700, 1.4) * pop
    ctx.save()
    ctx.globalAlpha = age > last - 200 ? (last - age) / 200 : 1
    ctx.translate(this.width / 2, this.height * 0.3)
    ctx.rotate(-0.05)
    ctx.scale(scale, scale)
    ctx.font = BANNER_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, t(b.key), 0, 0, b.color, 12)
    ctx.restore()
  }

  private drawHud(state: BoxingState): void {
    const ctx = this.ctx
    const { width, scale, compact } = beginHud(ctx, this.view)
    const pad = 16
    // Timer: a ring that runs down, below the Back button
    const left = state.remainingMs / ROUND_MS
    const tr = 40
    const tx = pad + tr
    const ty = BACK_BOTTOM / scale + 8 + tr
    ctx.fillStyle = '#FFFFFF'
    ctx.strokeStyle = INK
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.arc(tx, ty, tr, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.strokeStyle = left < 0.15 ? '#FF5D5D' : '#4FA3FF'
    ctx.lineWidth = 8
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(tx, ty, tr - 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left)
    ctx.stroke()
    ctx.fillStyle = INK
    ctx.font = TIMER_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(Math.ceil(state.remainingMs / 1000)), tx, ty + 2)

    ctx.font = SCORE_FONT
    ctx.textAlign = 'left'
    // Narrow screen: the score sits next to the timer, and the KO meter gets its own row below
    if (compact) drawOutlinedText(ctx, String(state.score), tx + tr + 14, ty + 4, 'white', 7)
    else drawOutlinedText(ctx, String(state.score), pad, ty + tr + 34, 'white', 7)

    // KO meter: the robot's head, then its energy bar
    const level = LEVELS[state.level]
    const icon = 64
    const barH = 28
    const barW = compact ? width - 2 * pad - icon * 0.8 - 44 : Math.min(width * 0.4, 460)
    const bx = compact ? pad + icon * 0.8 : (width - barW) / 2 + 24
    const by = compact ? ty + tr + 20 : pad + 12
    const ratio = state.hp / level.hp
    ctx.fillStyle = 'rgba(20, 16, 60, 0.75)'
    ctx.strokeStyle = '#FFFFFF'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.roundRect(bx, by, barW, barH, barH / 2)
    ctx.fill()
    ctx.stroke()
    if (ratio > 0) {
      ctx.fillStyle = ratio > 0.5 ? '#7CFF8A' : ratio > 0.25 ? '#FFD23F' : '#FF5D8F'
      ctx.beginPath()
      ctx.roundRect(bx + 5, by + 5, (barW - 10) * ratio, barH - 10, (barH - 10) / 2)
      ctx.fill()
    }
    ctx.font = SMALL_FONT
    ctx.textAlign = 'left'
    drawOutlinedText(ctx, t('hud.ko'), bx + barW + 10, by + barH / 2 + 1, '#FFD23F', 5)
    // Head icon, cut from the robot sprite
    const img = getSprite(level.sprite)
    ctx.drawImage(img, img.width * 0.29, img.height * 0.08, img.width * 0.42, img.height * 0.42,
      bx - icon * 0.8, by + barH / 2 - icon / 2, icon, icon)
    // One dot per robot: knocked-out ones show a star
    for (let i = 0; i < LEVELS.length; i++) {
      const dx = (compact ? bx + barW / 2 : width / 2 + 24) + (i - 1) * 30
      const dy = by + barH + 22
      if (i < state.kos) {
        drawSprite(ctx, 'star', dx, dy, 28)
      } else {
        ctx.fillStyle = i === state.level ? LEVELS[i].color : 'rgba(255, 255, 255, 0.35)'
        ctx.strokeStyle = INK
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(dx, dy, 9, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
    }
    ctx.restore()
    this.compactHud = compact
    this.hudBottom = this.view.safe.top + (by + barH + 36) * scale
  }

  /** Small picture of the player in the top-right corner, so they see the camera follows them. */
  private drawCamera(): void {
    const ctx = this.ctx
    const aspect = this.cameraAspect()
    const ph = Math.min(this.height * 0.2, 150)
    const pw = ph * aspect
    const px = this.width - pw - 16 - this.view.safe.right
    // Narrow screen: below the KO meter, so it does not cover it
    const py = this.compactHud ? this.hudBottom + 8 : 16 + this.view.safe.top
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(px, py, pw, ph, 14)
    ctx.fillStyle = 'rgba(14, 11, 42, 0.8)'
    ctx.fill()
    ctx.clip()
    const rect = coverRect(pw, ph, aspect)
    drawPlayer(ctx, this.body, px + rect.x + rect.width / 2, py + rect.y, rect.height, 'rgba(255, 255, 255, 0.9)',
      { light: '#C1CAFF' })
    ctx.restore()
    ctx.strokeStyle = '#FFFFFF'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.roundRect(px, py, pw, ph, 14)
    ctx.stroke()
  }
}

function bounce(t: number): number {
  if (t < 0.55) return (t / 0.55) ** 2
  const u = (t - 0.55) / 0.45
  return 1 - Math.sin(u * Math.PI * 2) * 0.12 * (1 - u)
}

/** The drawn arena behind the ring, while the picture loads or without it: crowd and spotlights. */
function paintArena(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#1B1446')
  sky.addColorStop(0.55, '#3E2C82')
  sky.addColorStop(1, '#2A1E5E')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)

  // Spotlights
  for (const [x, a] of [[0.15, 0.35], [0.5, 0], [0.85, -0.35]]) {
    const g = ctx.createLinearGradient(0, 0, 0, h * 0.9)
    g.addColorStop(0, 'rgba(255, 255, 230, 0.22)')
    g.addColorStop(1, 'rgba(255, 255, 230, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(w * x - w * 0.02, 0)
    ctx.lineTo(w * x + w * 0.02, 0)
    ctx.lineTo(w * (x + a * 0.4) + w * 0.16, h * 0.9)
    ctx.lineTo(w * (x + a * 0.4) - w * 0.16, h * 0.9)
    ctx.closePath()
    ctx.fill()
  }

  // Crowd: rows of round heads with a few bright shirts and camera flashes
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const shirts = ['#FF7EB6', '#4FA3FF', '#FFD23F', '#3DDC97', '#B57BFF']
  for (let row = 0; row < 4; row++) {
    const y = h * (0.3 + row * 0.07)
    const r = h * (0.026 + row * 0.004)
    const shade = 50 + row * 14
    for (let x = -r; x < w + r; x += r * 2.1) {
      const jx = x + (rand() - 0.5) * r
      const jy = y + (rand() - 0.5) * r * 0.6
      ctx.fillStyle = rand() < 0.18 ? shirts[Math.floor(rand() * shirts.length)] : `rgb(${shade + 10}, ${shade - 10}, ${shade + 70})`
      ctx.globalAlpha = 0.55 + row * 0.1
      ctx.beginPath()
      ctx.arc(jx, jy + r * 1.3, r * 1.1, Math.PI, 0)
      ctx.fill()
      ctx.fillStyle = `rgb(${shade + 30}, ${shade + 10}, ${shade + 90})`
      ctx.beginPath()
      ctx.arc(jx, jy, r * 0.7, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  for (let i = 0; i < 14; i++) {
    const x = rand() * w
    const y = h * (0.28 + rand() * 0.22)
    const g = ctx.createRadialGradient(x, y, 0, x, y, h * 0.02)
    g.addColorStop(0, 'rgba(255, 255, 255, 0.9)')
    g.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = g
    ctx.fillRect(x - h * 0.02, y - h * 0.02, h * 0.04, h * 0.04)
  }
}

/** The ring in front of the arena: floor, ropes and posts. */
function paintRing(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const floorTop = h * 0.78
  const floor = ctx.createLinearGradient(0, floorTop, 0, h)
  floor.addColorStop(0, '#C9D6EE')
  floor.addColorStop(1, '#EAF1FB')
  ctx.fillStyle = floor
  ctx.beginPath()
  ctx.moveTo(w * 0.1, floorTop)
  ctx.lineTo(w * 0.9, floorTop)
  ctx.lineTo(w * 1.2, h)
  ctx.lineTo(-w * 0.2, h)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#E8343C'
  ctx.fillRect(w * 0.1, floorTop - 6, w * 0.8, 10)

  // Corner posts and ropes on the far side of the ring
  const posts = [w * 0.1, w * 0.9]
  const ropes: [number, string][] = [[0.52, '#FF5D5D'], [0.62, '#FFFFFF'], [0.72, '#4FA3FF']]
  for (const [y, color] of ropes) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)'
    ctx.lineWidth = h * 0.016
    ctx.beginPath()
    ctx.moveTo(posts[0], h * y + 4)
    ctx.quadraticCurveTo(w / 2, h * (y + 0.025) + 4, posts[1], h * y + 4)
    ctx.stroke()
    ctx.strokeStyle = color
    ctx.lineWidth = h * 0.012
    ctx.beginPath()
    ctx.moveTo(posts[0], h * y)
    ctx.quadraticCurveTo(w / 2, h * (y + 0.025), posts[1], h * y)
    ctx.stroke()
  }
  for (const x of posts) {
    ctx.fillStyle = '#D9DEE8'
    ctx.strokeStyle = INK
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(x - h * 0.02, h * 0.46, h * 0.04, floorTop - h * 0.46, h * 0.012)
    ctx.fill()
    ctx.stroke()
    for (const [y, color] of ropes) {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.roundRect(x - h * 0.028, h * y - h * 0.02, h * 0.056, h * 0.04, h * 0.01)
      ctx.fill()
      ctx.stroke()
    }
  }
}
