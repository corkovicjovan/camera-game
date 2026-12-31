import { coverRect, type BodyLayers } from '../../renderer/body'
import { drawPlayer } from '../../renderer/player'
import { Scene } from '../../game/art'
import { flashAlpha, textScale } from '../../game/access'
import { BACK_BOTTOM, createGlow, createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, Shake, type Viewport } from '../../renderer/canvas'
import { drawSprite, getSprite } from '../../renderer/sprites'
import { FREE_MS, LIVES, POWER_MS, type SliceState } from './SliceState'
import { FRUITS, TRAIL_POINTS, type Blade, type Thing } from './types'
import { t } from './text'

/** The sprites leave transparent space around the object: object width / image width. */
const SPRITE_FILL = 0.85
/** How long a point stays in the blade trail. */
const TRAIL_MS = 210
const BLADE_COLORS = ['#4FD8FF', '#FF5DC8']
const RAINBOW = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF']
/** Red edge flash after a lost heart, ms. */
const HURT_FLASH_MS = 700
/** Directions sampled for the cut face of each fruit. */
const CUT_ANGLES = 64

/** Text sizes, px, before "Bigger text" (textScale). */
const SCORE_SIZE = 60
const SMALL_SIZE = 20
const POPUP_SIZE = 30
const BIG_SIZE = 44
/** The big rainbow text changes its color this often, ms: slower than 3 times a second. */
const RAINBOW_MS = 400

function font(size: number): string {
  return `800 ${Math.round(size * textScale())}px ${FONT_FAMILY}`
}

export class SliceRenderer {
  private width = 0
  /** The top of the hearts: below the Back button, in CSS pixels. */
  private hudTop = BACK_BOTTOM + 8
  private height = 0
  private body: BodyLayers | null = null
  private aspect = 4 / 3
  /** The fruit market, softened so the flying fruit and the bombs stand out. */
  private readonly scene = new Scene('slice-market', 'slice-market-portrait', { wash: 'rgba(255, 246, 228, 0.25)', blur: 1.5 })
  private hurtEdge: HTMLCanvasElement | null = null
  /** Per fruit and cut direction: where the cut line enters and leaves the fruit, in fruit radii. */
  private readonly cutRuns: Float32Array[] = []
  private readonly splatSprites: HTMLCanvasElement[][]
  private readonly sparkGlow = createGlow('rgba(255, 200, 60, 0.9)', 64)
  private readonly partyGlow = createGlow('rgba(255, 210, 63, 0.8)')
  private readonly slowGlow = createGlow('rgba(181, 123, 255, 0.8)')
  private readonly heartGlow = createGlow('rgba(255, 93, 200, 0.8)')
  private readonly safeGlow = createGlow('rgba(255, 255, 255, 0.85)', 64)
  private readonly dangerGlow = createGlow('rgba(255, 40, 40, 0.75)')
  private readonly shadow = createGlow('rgba(80, 40, 10, 0.45)', 64)
  private readonly handGlows = BLADE_COLORS.map(c => createGlow(c, 64))
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  /** 1 while a hand cuts, fading after; makes the trail glow only during a swipe. */
  private readonly heat = [0, 0]
  // Scratch buffers for one trail, so drawing allocates nothing
  private readonly trailX = new Float32Array(TRAIL_POINTS)
  private readonly trailY = new Float32Array(TRAIL_POINTS)

  constructor(private readonly ctx: CanvasRenderingContext2D) {
    this.splatSprites = FRUITS.map(kind => [0, 1, 2].map(() => makeSplat(kind.juice)))
  }

  setBody(body: BodyLayers): void {
    this.body = body
  }

  triggerShake(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.hudTop = view.safe.top + BACK_BOTTOM + 8
    this.scene.setLayer(view, (ctx, width, height) => {
      if (!this.scene.paint(ctx, 0, 0, width, height)) paintBoard(ctx, width, height)
    }, { margin: 20, opaque: true })
    this.hurtEdge = createLayer(view, paintHurtEdge, { margin: 20 })
  }

  render(state: SliceState, now: number, best: number, aspect: number): void {
    const ctx = this.ctx
    this.aspect = aspect
    const f = this.clock.tick(now)
    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)

    const board = this.scene.layer
    if (board) drawLayer(ctx, board, -20, -20)
    this.drawSplats(state)
    this.drawPlayer(state)

    if (state.power === 'slowmo') {
      ctx.fillStyle = 'rgba(120, 90, 230, 0.16)'
      ctx.fillRect(-20, -20, this.width + 40, this.height + 40)
    }

    this.drawHalves(state)
    this.drawThings(state, now)
    this.drawParticles(state)
    this.drawFlashes(state)
    this.drawBlades(state, now, f)

    const boom = (state.time - state.boomAt) / 350
    if (boom >= 0 && boom < 1) {
      ctx.globalAlpha = flashAlpha((1 - boom) * 0.7)
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(-20, -20, this.width + 40, this.height + 40)
      ctx.globalAlpha = 1
    }

    this.drawHurtEdge(state)
    this.drawPopups(state, now)
    this.drawHud(state, now, best)
    ctx.restore()
  }

  /** Red screen edges right after a heart is lost, so kids feel it even when looking at the fruit. */
  private drawHurtEdge(state: SliceState): void {
    if (!this.hurtEdge) return
    const lostFor = state.time - Math.max(...state.heartLostAt)
    if (lostFor < 0 || lostFor > HURT_FLASH_MS) return
    this.ctx.globalAlpha = flashAlpha(1 - lostFor / HURT_FLASH_MS)
    drawLayer(this.ctx, this.hurtEdge, -20, -20)
    this.ctx.globalAlpha = 1
  }

  // ------------------------------------------------------------- world

  private drawSplats(state: SliceState): void {
    const ctx = this.ctx
    for (const s of state.splats) {
      if (!s.active) continue
      ctx.globalAlpha = Math.min(1, s.life * 1.5) * 0.75
      ctx.save()
      ctx.translate(s.x, s.y)
      ctx.rotate(s.rot)
      ctx.drawImage(this.splatSprites[s.fruit][s.variant], -s.size / 2, -s.size / 2, s.size, s.size)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  /** The mirrored camera cut-out, faded so the fruit stays easy to see. */
  private drawPlayer(state: SliceState): void {
    if (!this.body) return
    const rect = coverRect(this.width, this.height, this.aspect)
    const glow = state.power === 'party' ? '#FFD23F' : state.power === 'slowmo' ? '#B57BFF' : 'rgba(255, 255, 255, 0.9)'
    this.ctx.globalAlpha = 0.42
    drawPlayer(this.ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, glow, { light: '#FFE2A0' })
    this.ctx.globalAlpha = 1
  }

  private drawThings(state: SliceState, now: number): void {
    const ctx = this.ctx
    for (const thing of state.things) {
      if (!thing.active) continue
      const size = (thing.r * 2) / SPRITE_FILL
      // Soft shadow on the board below and right: lifts the fruit off the board and the player
      const sr = thing.r * 1.25
      ctx.drawImage(this.shadow, thing.x + thing.r * 0.25 - sr, thing.y + thing.r * 0.45 - sr, sr * 2, sr * 2)
      if (thing.kind === 'fruit') {
        drawSprite(ctx, FRUITS[thing.fruit].sprite, thing.x, thing.y, size, thing.rot)
      } else if (thing.kind === 'bomb') {
        this.drawBomb(thing, size, now)
      } else {
        const pulse = 1 + Math.sin(now / 120) * 0.08
        const glow = thing.kind === 'party' ? this.partyGlow : thing.kind === 'heart' ? this.heartGlow : this.slowGlow
        ctx.globalCompositeOperation = 'lighter'
        ctx.drawImage(glow, thing.x - size * pulse, thing.y - size * pulse, size * 2 * pulse, size * 2 * pulse)
        ctx.globalCompositeOperation = 'source-over'
        const sprite = thing.kind === 'party' ? 'star' : thing.kind === 'heart' ? 'heart' : 'pu-slowmo'
        drawSprite(ctx, sprite, thing.x, thing.y, size * pulse, thing.kind === 'heart' ? Math.sin(thing.rot) * 0.25 : thing.rot * 0.5)
      }
    }
  }

  private drawBomb(thing: Thing, size: number, now: number): void {
    const ctx = this.ctx
    // Gentle wobble instead of a full spin, so the grumpy face stays readable
    const tilt = Math.sin(thing.rot * 3) * 0.35
    // Pulsing red glow: this one is bad, do not touch
    const danger = size * (0.62 + Math.sin(now / 110) * 0.06)
    ctx.drawImage(this.dangerGlow, thing.x - danger, thing.y - danger, danger * 2, danger * 2)
    drawSprite(ctx, 'slice-bomb', thing.x, thing.y, size, tilt)
    // Spark on the fuse tip (top right of the sprite)
    const fx = 0.13 * size
    const fy = -0.42 * size
    const sx = thing.x + fx * Math.cos(tilt) - fy * Math.sin(tilt)
    const sy = thing.y + fx * Math.sin(tilt) + fy * Math.cos(tilt)
    // One flicker in 400 ms: slower than 3 a second
    const flicker = 0.8 + Math.sin(now / 64) * 0.2
    const g = size * 0.45 * flicker
    ctx.globalCompositeOperation = 'lighter'
    ctx.drawImage(this.sparkGlow, sx - g, sy - g, g * 2, g * 2)
    ctx.globalCompositeOperation = 'source-over'
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + now / 90
      const len = i % 2 ? size * 0.05 : size * 0.11 * flicker
      ctx.moveTo(sx, sy)
      ctx.lineTo(sx + Math.cos(a) * len, sy + Math.sin(a) * len)
    }
    ctx.strokeStyle = '#FFE066'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.stroke()
  }

  /**
   * Each half is the whole sprite clipped at the cut line, with the cut face drawn on the edge.
   * The face covers only the part of the cut line inside the fruit's real shape, so a banana
   * cut across shows a small round slice and a banana cut along shows a long one.
   */
  private drawHalves(state: SliceState): void {
    const ctx = this.ctx
    for (const half of state.halves) {
      if (!half.active) continue
      const kind = FRUITS[half.fruit]
      const r = half.r
      const size = (r * 2) / SPRITE_FILL
      ctx.save()
      ctx.translate(half.x, half.y)
      ctx.rotate(half.rot + half.cut)
      ctx.beginPath()
      ctx.rect(-size, half.side > 0 ? 0 : -size, size * 2, size)
      ctx.clip()
      ctx.rotate(-half.cut)
      ctx.drawImage(getSprite(kind.sprite), -size / 2, -size / 2, size, size)
      ctx.rotate(half.cut)

      const runs = this.cutRunsOf(half.fruit)
      const turn = (((half.cut / (Math.PI * 2)) % 1) + 1) % 1
      const k = Math.round(turn * CUT_ANGLES) % CUT_ANGLES
      const from = runs[k * 2] * r
      const to = runs[k * 2 + 1] * r
      const length = (to - from) / 2
      if (length > 2) {
        const mid = (from + to) / 2
        // A round fruit cut through the middle shows a full disc, seen from the side
        const depth = Math.min(length, r) * 0.45
        ctx.fillStyle = kind.rind
        ctx.beginPath()
        ctx.ellipse(mid, 0, length, depth, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = kind.flesh
        ctx.beginPath()
        ctx.ellipse(mid, 0, length * 0.84, depth * 0.76, 0, 0, Math.PI * 2)
        ctx.fill()
        if (kind.core) {
          ctx.fillStyle = kind.core
          ctx.beginPath()
          ctx.ellipse(mid, 0, length * 0.32, depth * 0.3, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        if (kind.seeds) {
          ctx.fillStyle = kind.seeds
          const y = half.side * depth * 0.4
          for (let i = -1; i <= 1; i++) {
            ctx.beginPath()
            ctx.ellipse(mid + i * length * 0.34, y, r * 0.05, r * 0.08, 0, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }
      ctx.restore()
    }
  }

  /**
   * For each cut direction through the sprite center, the stretch of the line that lies inside
   * the fruit: [from, to] in fruit radii. Measured once per fruit from the sprite's alpha.
   */
  private cutRunsOf(fruit: number): Float32Array {
    const cached = this.cutRuns[fruit]
    if (cached) return cached
    const n = 96
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = n
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(getSprite(FRUITS[fruit].sprite), 0, 0, n, n)
    const alpha = ctx.getImageData(0, 0, n, n).data
    const inside = (t: number, dx: number, dy: number): boolean => {
      const x = Math.round(n / 2 + dx * t)
      const y = Math.round(n / 2 + dy * t)
      return x >= 0 && y >= 0 && x < n && y < n && alpha[(y * n + x) * 4 + 3] > 160
    }
    // One sprite pixel in fruit radii: the sprite is 2r / SPRITE_FILL wide
    const unit = 2 / SPRITE_FILL / n
    const runs = new Float32Array(CUT_ANGLES * 2)
    for (let k = 0; k < CUT_ANGLES; k++) {
      const a = (Math.PI * 2 * k) / CUT_ANGLES
      const dx = Math.cos(a)
      const dy = Math.sin(a)
      // Start at the center, or at the nearest point of the line inside the fruit:
      // a banana's middle can lie just outside its curve
      let start = 0
      while (!inside(start, dx, dy) && Math.abs(start) < n / 2) start = start > 0 ? -start : 1 - start
      if (!inside(start, dx, dy)) continue
      let from = start
      while (from > -n / 2 && inside(from - 1, dx, dy)) from--
      let to = start
      while (to < n / 2 && inside(to + 1, dx, dy)) to++
      // Pull the ends in a little, so the face stays inside the fruit's outline
      runs[k * 2] = (from + 1.5) * unit
      runs[k * 2 + 1] = (to - 1.5) * unit
    }
    this.cutRuns[fruit] = runs
    return runs
  }

  private drawParticles(state: SliceState): void {
    const ctx = this.ctx
    for (const p of state.particles) {
      if (!p.active) continue
      ctx.globalAlpha = Math.min(1, p.life * 1.5)
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, Math.max(0.5, p.size * (0.4 + p.life * 0.6)), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawFlashes(state: SliceState): void {
    const ctx = this.ctx
    for (const fl of state.flashes) {
      if (!fl.active) continue
      const t = 1 - fl.life
      if (fl.kind === 'miss') {
        ctx.globalAlpha = Math.min(1, fl.life * 2)
        drawSprite(ctx, 'x', fl.x, fl.y, 60 + t * 30)
      } else if (fl.kind === 'slash') {
        // Bright streak along the cut, thin at both ends, gone in under half a second
        const s = fl.life * fl.life
        if (s < 0.05) continue
        const half = fl.size / 2
        const thick = 9 * s
        ctx.globalAlpha = s
        ctx.fillStyle = '#FFFFFF'
        ctx.save()
        ctx.translate(fl.x, fl.y)
        ctx.rotate(fl.angle)
        ctx.beginPath()
        ctx.moveTo(-half, 0)
        ctx.quadraticCurveTo(0, -thick, half, 0)
        ctx.quadraticCurveTo(0, thick, -half, 0)
        ctx.fill()
        ctx.restore()
      } else {
        ctx.globalAlpha = fl.life
        ctx.strokeStyle = fl.kind === 'boom' ? '#FFFFFF' : '#FFD23F'
        ctx.lineWidth = 10 * fl.life
        ctx.beginPath()
        ctx.arc(fl.x, fl.y, 30 + t * (fl.kind === 'boom' ? 220 : 120), 0, Math.PI * 2)
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
  }

  // ------------------------------------------------------------- blades

  private drawBlades(state: SliceState, now: number, f: number): void {
    for (let i = 0; i < state.blades.length; i++) {
      const blade = state.blades[i]
      const heat = blade.visible && blade.fast ? 1 : Math.max(0, this.heat[i] - 0.12 * f)
      this.heat[i] = heat
      if (!blade.visible) continue
      if (heat > 0) this.drawTrail(blade, now, BLADE_COLORS[i], heat)
      this.drawHand(blade, i, heat)
    }
  }

  private drawTrail(blade: Blade, now: number, color: string, heat: number): void {
    // Collect the recent points, oldest first
    let n = 0
    for (let k = blade.trailCount - 1; k >= 0; k--) {
      const j = (blade.trailHead - k + TRAIL_POINTS) % TRAIL_POINTS
      if (now - blade.trailT[j] > TRAIL_MS) continue
      this.trailX[n] = blade.trailX[j]
      this.trailY[n] = blade.trailY[j]
      n++
    }
    if (n < 2) return
    const ctx = this.ctx
    // Soft colored glow, then the colored blade, then a bright white edge
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = heat * 0.4
    this.ribbon(n, 54, color)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = heat * 0.9
    this.ribbon(n, 30, color)
    ctx.globalAlpha = heat
    this.ribbon(n, 12, '#FFFFFF')
    ctx.globalAlpha = 1
  }

  /** Fills a ribbon along the scratch trail that grows from a point to `width` at the hand. */
  private ribbon(n: number, width: number, color: string): void {
    const ctx = this.ctx
    const xs = this.trailX
    const ys = this.trailY
    ctx.fillStyle = color
    ctx.beginPath()
    // One side forward, the other side back
    for (let pass = 0; pass < 2; pass++) {
      const sign = pass === 0 ? 1 : -1
      for (let k = 0; k < n; k++) {
        const i = pass === 0 ? k : n - 1 - k
        const a = i > 0 ? i - 1 : 0
        const b = i < n - 1 ? i + 1 : n - 1
        let dx = xs[b] - xs[a]
        let dy = ys[b] - ys[a]
        const len = Math.hypot(dx, dy) || 1
        dx /= len
        dy /= len
        const half = ((width * i) / (n - 1) / 2) * sign
        const x = xs[i] - dy * half
        const y = ys[i] + dx * half
        if (k === 0 && pass === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
    }
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.arc(xs[n - 1], ys[n - 1], width / 2, 0, Math.PI * 2)
    ctx.fill()
  }

  /** A ring on each hand, so kids see where their blades are. */
  private drawHand(blade: Blade, index: number, heat: number): void {
    const ctx = this.ctx
    const r = 20 + heat * 6
    const g = r * 2.6
    ctx.globalAlpha = 0.5 + heat * 0.5
    ctx.globalCompositeOperation = 'lighter'
    ctx.drawImage(this.handGlows[index], blade.x - g, blade.y - g, g * 2, g * 2)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.fillStyle = BLADE_COLORS[index]
    ctx.globalAlpha = 0.35
    ctx.beginPath()
    ctx.arc(blade.x, blade.y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.strokeStyle = '#FFFFFF'
    ctx.lineWidth = 4
    ctx.stroke()
  }

  // ------------------------------------------------------------- HUD

  private drawPopups(state: SliceState, now: number): void {
    const ctx = this.ctx
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of state.popups) {
      if (!p.active) continue
      const grow = Math.min(1, (1 - p.life) * 8)
      const scale = p.big ? 0.6 + grow * 0.4 + (p.bad ? 0 : Math.sin(now / 90) * 0.04) : 1
      ctx.globalAlpha = Math.min(1, p.life * 3)
      ctx.font = font(p.big ? BIG_SIZE : POPUP_SIZE)
      // Long text shrinks to fit a narrow (phone) screen
      const textWidth = ctx.measureText(p.text).width
      const fit = Math.min(scale, (this.width - 24) / textWidth)
      const halfWidth = (textWidth * fit) / 2 + 12
      const x = Math.max(halfWidth, Math.min(this.width - halfWidth, p.x))
      ctx.save()
      ctx.translate(x, p.y)
      ctx.scale(fit, fit)
      const fill = p.bad ? '#FF4D5E' : p.big ? RAINBOW[Math.floor(now / RAINBOW_MS) % RAINBOW.length] : '#FFF3B0'
      drawOutlinedText(ctx, p.text, 0, 0, fill, p.big ? 8 : 6)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private drawHud(state: SliceState, now: number, best: number): void {
    const ctx = this.ctx
    const cx = this.width / 2

    // Score with a slice of watermelon
    const big = textScale()
    ctx.font = font(SCORE_SIZE)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    const text = String(state.score)
    drawOutlinedText(ctx, text, cx + 22, 16, '#FFFFFF', 8)
    drawSprite(ctx, 'slice-watermelon', cx - 40 - text.length * 15 * big, 16 + 32 * big, 62, -0.3)
    ctx.font = font(SMALL_SIZE)
    drawOutlinedText(ctx, t('best', { n: best }), cx, 16 + 68 * big, 'rgba(255, 255, 255, 0.95)', 4)

    // Hearts, top left below the Back button. A lost heart swells and fades out; a heart won back pops in.
    // Right after a loss the other hearts glow: they are safe for a moment.
    const safe = state.time < state.graceUntil && !state.isOver
    // Smaller on a narrow phone screen, so they stay clear of the score
    const hs = Math.min(1, this.width / 760)
    for (let i = 0; i < LIVES; i++) {
      const x = 16 + 28 * hs + i * 58 * hs
      const y = this.hudTop + 28 * hs
      if (i < state.lives) {
        if (safe) {
          const g = (50 + Math.sin(now / 100) * 6) * hs
          ctx.globalCompositeOperation = 'lighter'
          ctx.drawImage(this.safeGlow, x - g, y - g, g * 2, g * 2)
          ctx.globalCompositeOperation = 'source-over'
        }
        const backFor = state.time - state.heartBackAt[i]
        const pop = backFor < 400 ? 1 + Math.sin((backFor / 400) * Math.PI) * 0.6 : 1
        drawSprite(ctx, 'heart', x, y, 56 * hs * pop)
      } else {
        const t = Math.min(1, (state.time - state.heartLostAt[i]) / 400)
        ctx.globalAlpha = 1 - t * 0.78
        drawSprite(ctx, 'heart', x, y, 56 * hs * (1 + Math.sin(t * Math.PI) * 0.4))
        ctx.globalAlpha = 1
      }
    }

    // Free start: dropped fruit costs nothing yet
    if (state.time < FREE_MS && state.time > 0) {
      ctx.font = font(SMALL_SIZE)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      drawOutlinedText(ctx, t('warmUp', { n: Math.ceil((FREE_MS - state.time) / 1000) }), 20, this.hudTop + 64 * hs, '#B8F5CF', 4)
    }

    if (state.power) this.drawPowerTimer(state, now)
  }

  private drawPowerTimer(state: SliceState, now: number): void {
    const ctx = this.ctx
    const x = this.width - 50
    const y = 50
    const radius = 32
    const color = state.power === 'party' ? '#FFD23F' : '#B57BFF'
    ctx.fillStyle = 'rgba(43, 45, 91, 0.55)'
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fill()
    const progress = Math.max(0, (state.powerEnd - state.time) / POWER_MS)
    ctx.strokeStyle = color
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress)
    ctx.stroke()
    const wobble = Math.sin(now / 150) * 0.1
    drawSprite(ctx, state.power === 'party' ? 'star' : 'pu-slowmo', x, y, radius * 1.9, wobble)
  }
}

/** Light wooden board with soft planks: bright, so the fruit and juice stand out. */
function paintBoard(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const plank = Math.max(90, width / 9)
  const tones = ['#F7D29A', '#F2C688', '#F9D9A6', '#F0C07F']
  for (let i = 0, x = 0; x < width; i++, x += plank) {
    ctx.fillStyle = tones[i % tones.length]
    ctx.fillRect(x, 0, plank + 1, height)
    // Wavy grain lines
    ctx.strokeStyle = 'rgba(176, 112, 52, 0.18)'
    ctx.lineWidth = 2
    for (let g = 0; g < 4; g++) {
      const gx = x + plank * (0.2 + g * 0.2)
      ctx.beginPath()
      for (let y = 0; y <= height; y += 20) {
        const wave = Math.sin(y / (60 + g * 17) + i * 1.7 + g) * 5
        if (y === 0) ctx.moveTo(gx + wave, y)
        else ctx.lineTo(gx + wave, y)
      }
      ctx.stroke()
    }
    // Plank gap
    ctx.fillStyle = 'rgba(140, 84, 36, 0.35)'
    ctx.fillRect(x - 2, 0, 4, height)
  }
  // Soft vignette pulls the eye to the middle
  const v = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.3, width / 2, height / 2, Math.max(width, height) * 0.75)
  v.addColorStop(0, 'rgba(255, 240, 210, 0)')
  v.addColorStop(1, 'rgba(120, 60, 20, 0.28)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, width, height)
}

/** Red glow around the screen edges, shown for a moment after a lost heart. */
function paintHurtEdge(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const g = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.max(width, height) * 0.7)
  g.addColorStop(0, 'rgba(255, 40, 60, 0)')
  g.addColorStop(1, 'rgba(255, 40, 60, 0.6)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, width, height)
}

/** One juice stain: a blob with drips and droplets, drawn once and reused. */
function makeSplat(color: string): HTMLCanvasElement {
  const size = 160
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const c = size / 2
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(c, c, size * 0.2, 0, Math.PI * 2)
  ctx.fill()
  const blobs = 9 + Math.floor(Math.random() * 4)
  for (let i = 0; i < blobs; i++) {
    const a = (Math.PI * 2 * i) / blobs + Math.random() * 0.5
    const d = size * (0.12 + Math.random() * 0.12)
    ctx.beginPath()
    ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, size * (0.06 + Math.random() * 0.07), 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2
    const d = size * (0.3 + Math.random() * 0.17)
    ctx.beginPath()
    ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, size * (0.012 + Math.random() * 0.025), 0, Math.PI * 2)
    ctx.fill()
  }
  // Lighter middle, like a wet shine
  ctx.globalAlpha = 0.25
  ctx.fillStyle = '#FFFFFF'
  ctx.beginPath()
  ctx.arc(c - size * 0.05, c - size * 0.05, size * 0.09, 0, Math.PI * 2)
  ctx.fill()
  return canvas
}
