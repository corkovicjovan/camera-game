import { flashAlpha, particles } from '../../game/access'
import { BP } from '../../game/bodyPoints'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { displayMode, drawPlayer } from '../../renderer/player'
import { preloadArt, Scene } from '../../game/art'
import { createLayer, drawLayer, FrameClock, INK, type Viewport } from '../../renderer/canvas'
import { drawSprite } from '../../renderer/sprites'
import { PICTURES } from './pictures'
import { MAX_PEOPLE, PICTURES_PER_ROUND, type WipeState } from './WipeState'

const CONFETTI = ['#FF5D8F', '#FFC93C', '#3DDC97', '#5EC8F2', '#B57BFF', '#FF7A59']
const MAX_PARTICLES = 220
/** A hand this fast (px per 60 Hz frame) blows soap bubbles. */
const BUBBLE_SPEED = 6
/**
 * How much the players show over the picture, while wiping and while the found picture shows:
 * faint, so the picture stays the star. The robots of Avatar mode are thin parts with the
 * picture between them, and at the alpha of a silhouette they are hard to see, so they get more.
 */
const PLAYER_ALPHA = { wipe: 0.45, reveal: 0.25 }
const ROBOT_ALPHA = { wipe: 0.7, reveal: 0.35 }

type Kind = 'bubble' | 'confetti' | 'sparkle'

interface Particle {
  active: boolean
  kind: Kind
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  color: string
  life: number
}

/** Draws the hidden picture, the dirt, the faint player with sponges, the frame and the HUD. */
export class WipeRenderer {
  private width = 0
  private height = 0
  private view: Viewport | null = null
  private pictureLayer: HTMLCanvasElement | null = null
  private pictureShown = -1
  /** The scene of each picture in PICTURES. */
  private readonly scenes = PICTURES.map((p) => new Scene(p.scene))
  /** The window shows the scene art, not its drawn stand-in: the voice says the scene's line. */
  showsArt = false
  private frame: HTMLCanvasElement | null = null
  private readonly sponge = makeSponge()
  private readonly particles: Particle[] = []
  private readonly clock = new FrameClock()

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, kind: 'bubble', x: 0, y: 0, vx: 0, vy: 0, size: 0, rot: 0, color: '', life: 0 })
    }
  }

  resize(view: Viewport): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    this.pictureShown = -1
    this.frame = createLayer(view, paintFrame)
    // Every scene can come next: load them all now, so each one is ready when it shows
    preloadArt(...PICTURES.map((p) => `scenes/${p.scene}.webp`))
  }

  clearEffects(): void {
    for (const p of this.particles) p.active = false
  }

  /** Confetti from the top and sparkles around the middle: the picture is found. */
  celebrate(): void {
    for (let i = 0, n = particles(70); i < n; i++) {
      this.spawn('confetti', Math.random() * this.width, -20 - Math.random() * this.height * 0.3,
        (Math.random() - 0.5) * 3, 2 + Math.random() * 3, 7 + Math.random() * 7, CONFETTI[i % CONFETTI.length], 1)
    }
    const r = Math.min(this.width, this.height) * 0.35
    for (let i = 0, n = particles(16); i < n; i++) {
      const a = (i / n) * Math.PI * 2
      this.spawn('sparkle', this.width / 2 + Math.cos(a) * r, this.height * 0.5 + Math.sin(a) * r * 0.8,
        Math.cos(a) * 1.2, Math.sin(a) * 1.2, 22 + Math.random() * 18, 'white', 1)
    }
  }

  render(state: WipeState, now: number): void {
    const f = this.clock.tick(now)
    const ctx = this.ctx
    const scene = this.scenes[state.picture]
    // A scene that arrives late replaces its stand-in, but only while the window is still being
    // wiped, so the picture never changes when it is found and the voice names it
    if (this.view && (this.pictureShown !== state.picture || (state.phase === 'wipe' && scene.stale))) {
      const drawn = PICTURES[state.picture].drawn
      this.pictureLayer = createLayer(this.view, (ctx, width, height) => {
        this.showsArt = scene.paint(ctx, 0, 0, width, height)
        if (!this.showsArt) drawn.paint(ctx, width, height)
      }, { opaque: true })
      this.pictureShown = state.picture
    }
    if (this.pictureLayer) drawLayer(ctx, this.pictureLayer, 0, 0)

    // A little zoom bounce on the picture when it is found
    const reveal = state.revealProgress
    if (reveal > 0 && reveal < 0.3) {
      ctx.globalAlpha = flashAlpha(0.5 * (1 - reveal / 0.3))
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, this.width, this.height)
      ctx.globalAlpha = 1
    }

    const alpha = state.dirtAlpha
    if (alpha > 0 && !state.fog.empty) {
      ctx.globalAlpha = alpha
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(state.fog.canvas, 0, 0, this.width, this.height)
      ctx.globalAlpha = 1
    }

    // The player, faint, so the picture stays the star
    const rect = coverRect(this.width, this.height, this.cameraAspect())
    const look = displayMode() === 'avatar' ? ROBOT_ALPHA : PLAYER_ALPHA
    ctx.globalAlpha = state.phase === 'reveal' ? look.reveal : look.wipe
    drawPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, 'rgba(255, 255, 255, 0.9)', { light: '#C5EBFF' })
    ctx.globalAlpha = 1

    this.drawSponges(state, now)
    this.drawParticles(f)
    if (this.frame) drawLayer(ctx, this.frame, 0, 0)
    this.drawHud(state, now)
  }

  private drawSponges(state: WipeState, now: number): void {
    const ctx = this.ctx
    const size = state.brush * 1.7
    for (let i = 0; i < MAX_PEOPLE; i++) {
      if (!state.isPresent(i, now)) continue
      const pts = state.wipers[i].points
      for (const k of [BP.leftHand, BP.rightHand]) {
        const pt = pts[k]
        if (!pt.visible) continue
        const speed = Math.hypot(pt.vx, pt.vy)
        if (state.phase === 'wipe' && speed > BUBBLE_SPEED && Math.random() < 0.5) {
          this.spawn('bubble', pt.x + (Math.random() - 0.5) * size, pt.y + (Math.random() - 0.5) * size,
            (Math.random() - 0.5) * 1.5, -0.8 - Math.random(), 4 + Math.random() * 8, 'white', 1)
        }
        // The sponge leans the way it moves
        ctx.save()
        ctx.translate(pt.x, pt.y)
        ctx.rotate(Math.max(-0.5, Math.min(0.5, pt.vx * 0.03)))
        ctx.drawImage(this.sponge, -size / 2, -size / 2, size, size)
        ctx.restore()
      }
    }
  }

  private spawn(kind: Kind, x: number, y: number, vx: number, vy: number, size: number, color: string, life: number): void {
    const p = this.particles.find((p) => !p.active)
    if (!p) return
    p.active = true
    p.kind = kind
    p.x = x
    p.y = y
    p.vx = vx
    p.vy = vy
    p.size = size
    p.rot = Math.random() * Math.PI * 2
    p.color = color
    p.life = life
  }

  private drawParticles(f: number): void {
    const ctx = this.ctx
    ctx.lineWidth = 2
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.rot += 0.1 * f
      if (p.kind === 'confetti') {
        p.vx += Math.sin(p.rot) * 0.05 * f
        p.life -= 0.006 * f
      } else {
        p.life -= (p.kind === 'bubble' ? 0.02 : 0.015) * f
      }
      if (p.life <= 0 || p.y > this.height + 30) {
        p.active = false
        continue
      }
      ctx.globalAlpha = Math.min(1, p.life * 2)
      if (p.kind === 'bubble') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
        ctx.fillStyle = 'rgba(200, 235, 255, 0.35)'
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      } else if (p.kind === 'confetti') {
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        ctx.restore()
      } else {
        drawSprite(ctx, 'star', p.x, p.y, p.size * (0.6 + p.life * 0.4), p.rot * 0.3)
      }
    }
    ctx.globalAlpha = 1
  }

  /** One slot per picture of the round at the top: a star for each found one. */
  private drawHud(state: WipeState, now: number): void {
    const ctx = this.ctx
    const r = Math.min(22, this.width * 0.04)
    const gap = r * 2.7
    const left = this.width / 2 - (gap * (PICTURES_PER_ROUND - 1)) / 2
    const y = 22 + r
    for (let i = 0; i < PICTURES_PER_ROUND; i++) {
      const x = left + i * gap
      const current = i === state.found && state.phase !== 'done'
      ctx.fillStyle = 'rgba(43, 45, 91, 0.45)'
      ctx.strokeStyle = current ? 'white' : 'rgba(255, 255, 255, 0.5)'
      ctx.lineWidth = current ? 4 : 2
      ctx.beginPath()
      ctx.arc(x, y, r * (current ? 1 + Math.sin(now / 200) * 0.08 : 1), 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      if (i < state.found) drawSprite(ctx, 'star', x, y, r * 2.4)
    }
    // How clean the window is: fills up to the picture
    if (state.phase !== 'wipe') return
    const barW = gap * (PICTURES_PER_ROUND - 1) + r * 2
    const bx = this.width / 2 - barW / 2
    const by = y + r + 10
    ctx.fillStyle = 'rgba(43, 45, 91, 0.45)'
    ctx.beginPath()
    ctx.roundRect(bx, by, barW, 12, 6)
    ctx.fill()
    ctx.fillStyle = '#3DDC97'
    ctx.beginPath()
    ctx.roundRect(bx, by, Math.max(12, barW * Math.min(1, state.share / state.goal)), 12, 6)
    ctx.fill()
  }
}

/** A window frame around the screen. */
function paintFrame(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const t = Math.max(10, Math.min(width, height) * 0.022)
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#F2A65A'
  ctx.lineWidth = t * 2
  ctx.strokeRect(0, 0, width, height)
  ctx.strokeStyle = '#FFD9A8'
  ctx.lineWidth = 3
  ctx.strokeRect(t - 1.5, t - 1.5, width - t * 2 + 3, height - t * 2 + 3)
  ctx.strokeStyle = INK
  ctx.globalAlpha = 0.25
  ctx.strokeRect(t + 1.5, t + 1.5, width - t * 2 - 3, height - t * 2 - 3)
  ctx.globalAlpha = 1
}

/** A yellow sponge with holes, drawn once. */
function makeSponge(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = INK
  ctx.beginPath()
  ctx.roundRect(14, 26, 100, 76, 22)
  ctx.fill()
  ctx.fillStyle = '#FFC93C'
  ctx.beginPath()
  ctx.roundRect(19, 31, 90, 66, 18)
  ctx.fill()
  ctx.fillStyle = '#3DDC97'
  ctx.beginPath()
  ctx.roundRect(19, 31, 90, 18, [18, 18, 0, 0])
  ctx.fill()
  ctx.fillStyle = 'rgba(200, 130, 20, 0.55)'
  for (const [x, y, r] of [[38, 64, 6], [62, 74, 5], [84, 62, 7], [50, 86, 4], [92, 84, 4], [30, 82, 3]]) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)'
  ctx.beginPath()
  ctx.ellipse(40, 56, 14, 4, -0.2, 0, Math.PI * 2)
  ctx.fill()
  return canvas
}
