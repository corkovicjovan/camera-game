import { textScale } from '../../game/access'
import { artReady, drawCover, loadArt } from '../../game/art'
import { coverRect, type BodyLayers } from '../../renderer/body'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { drawPlayerMark } from '../../renderer/playerMarks'
import { createLayer, drawLayer, drawOutlinedText, FONT_FAMILY, INK, type Viewport } from '../../renderer/canvas'
import { SCENE_MS, type PlayroomState } from './PlayroomState'
import type { Scene } from './scene'
import { t } from './text'

/** The glow around the players in each scene. */
const GLOWS = ['rgba(200, 235, 255, 0.95)', 'rgba(255, 236, 150, 0.95)', 'rgba(190, 160, 255, 0.95)']
const DOT_COLORS = ['#7FD3FF', '#7FCB6A', '#8C6BFF']
/** A new scene fades in over this long, ms. */
const FADE_MS = 800

/** Draws the painted stage, the players, the scene in front of them and the scene dots. */
export class PlayroomRenderer {
  private view: Viewport | null = null
  private readonly images: HTMLImageElement[]
  private readonly layers: (HTMLCanvasElement | null)[]
  /** Each layer shows its picture, not the stand-in. */
  private readonly painted: boolean[]
  private shown = -1
  private previous = -1
  private shownAt = 0

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number,
    private readonly scenes: readonly Scene[]
  ) {
    this.images = scenes.map((scene) => loadArt(scene.art))
    this.layers = scenes.map(() => null)
    this.painted = scenes.map(() => false)
  }

  resize(view: Viewport): void {
    this.view = view
    this.layers.fill(null)
  }

  render(state: PlayroomState, now: number): void {
    const view = this.view
    if (!view) return
    const ctx = this.ctx
    const { width, height } = view
    if (state.scene !== this.shown) {
      this.previous = this.shown
      this.shown = state.scene
      this.shownAt = now
    }
    const fade = Math.min(1, (now - this.shownAt) / FADE_MS)
    if (fade < 1 && this.previous >= 0) drawLayer(ctx, this.layer(this.previous, view), 0, 0)
    ctx.globalAlpha = this.previous >= 0 ? fade : 1
    drawLayer(ctx, this.layer(this.shown, view), 0, 0)
    ctx.globalAlpha = 1

    const rect = coverRect(width, height, this.cameraAspect())
    drawGroundedPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, GLOWS[this.shown % GLOWS.length],
      { light: DOT_COLORS[this.shown % DOT_COLORS.length], floor: 'standing' })
    this.scenes[this.shown].draw(ctx, state.world, now)
    if (state.party) this.drawMarks(state, now)
    this.drawDots(state, now, width)
  }

  /**
   * Party mode: the color and the shape of each kid over the head. MoveNet makes no
   * silhouettes, so one glow cannot show who is who (vision/party).
   */
  private drawMarks(state: PlayroomState, now: number): void {
    for (let i = 0; i < state.players.length; i++) {
      // The head point (game/hitPoints), eased like the hands
      const head = state.players[i].points[2]
      if (!state.isPresent(i, now) || !head.visible) continue
      drawPlayerMark(this.ctx, i, head.x, head.y - state.radius * 2.6, state.radius * 0.7)
    }
  }

  /** The painted stage of a scene, or its stand-in until the file is there. */
  private layer(i: number, view: Viewport): HTMLCanvasElement {
    let layer = this.layers[i]
    const img = this.images[i]
    const ready = artReady(img)
    // Painted again once, when the picture is there
    if (!layer || (ready && !this.painted[i])) {
      layer = createLayer(view, (ctx, w, h) => {
        if (ready) drawCover(ctx, img, w, h, 0.7)
        else this.scenes[i].paintStandIn(ctx, w, h)
      }, { opaque: true })
      this.layers[i] = layer
      this.painted[i] = ready
    }
    return layer
  }

  /** One dot per scene at the top, the one playing big with a ring for its time; and the wave hint. */
  private drawDots(state: PlayroomState, now: number, width: number): void {
    const ctx = this.ctx
    const r = 11
    const gap = 34
    const x0 = width / 2 - ((this.scenes.length - 1) * gap) / 2
    const y = 30
    for (let i = 0; i < this.scenes.length; i++) {
      const on = i === this.shown
      const x = x0 + i * gap
      ctx.fillStyle = DOT_COLORS[i % DOT_COLORS.length]
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(x, y, on ? r * 1.25 : r * 0.8, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      if (on) {
        const left = 1 - Math.min(1, (state.clock - state.sceneAt) / SCENE_MS)
        ctx.strokeStyle = INK
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.arc(x, y, r * 1.25 + 5, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2)
        ctx.stroke()
      }
    }
    // The hint fades in and out now and then, for the grown-ups
    const cycle = (now / 1000) % 20
    const alpha = cycle < 6 ? Math.min(1, cycle, 6 - cycle) : 0
    if (alpha <= 0) return
    ctx.globalAlpha = alpha
    ctx.font = `800 ${Math.round(Math.min(22, width * 0.045) * textScale())}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    drawOutlinedText(ctx, t('hint'), width / 2, y + 26, 'white', 5)
    ctx.globalAlpha = 1
  }
}
