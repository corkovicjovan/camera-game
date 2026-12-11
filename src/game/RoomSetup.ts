import { displayShowsCamera, drawPlayer } from '../renderer/player'
import { MAX_ZOOM } from '../vision/Framing'
import { liteAutoReason, liteOn, setLite } from '../vision/lite'
import type { VisionSource } from '../vision/VisionSource'

/** One press of an arrow button moves the view by this part of its own size. */
const PAN_STEP = 0.12

/**
 * Room setup screen: a live mirrored camera picture where the bright frame is what the
 * games see, with zoom, pan (buttons or drag), auto fit and reset. Changes apply at once
 * and are saved by Framing.
 */
export class RoomSetup {
  private readonly preview: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly zoom: HTMLInputElement
  private readonly auto: HTMLInputElement
  private animationId = 0
  /** Where the camera picture is drawn in the preview, in CSS pixels. */
  private readonly rect = { x: 0, y: 0, width: 1, height: 1 }
  private drag: { x: number; y: number } | null = null

  constructor(root: HTMLElement, private readonly vision: VisionSource, onDone: () => void) {
    root.innerHTML = `
      <h1 class="title setup-title">Room setup</h1>
      <div class="setup">
        <canvas class="setup-preview" aria-label="Camera picture. The bright frame is what the games see."></canvas>
        <div class="setup-controls">
          <p class="setup-hint">Stand where you will play. Your whole body should fit in the bright frame.</p>
          <label class="setup-row setup-auto">
            <input type="checkbox"> <span>Auto fit: follow the players</span>
          </label>
          <label class="setup-row">
            <span>Zoom</span>
            <input class="setup-zoom" type="range" min="1" max="${MAX_ZOOM}" step="0.05">
          </label>
          <div class="setup-pan" role="group" aria-label="Move the frame">
            <button class="setup-arrow" data-dx="0" data-dy="-1" aria-label="Up">▲</button>
            <button class="setup-arrow" data-dx="-1" data-dy="0" aria-label="Left">◀</button>
            <button class="setup-arrow" data-dx="1" data-dy="0" aria-label="Right">▶</button>
            <button class="setup-arrow" data-dx="0" data-dy="1" aria-label="Down">▼</button>
          </div>
          <p class="setup-note">Zoom brings players in a big room closer. The camera cannot show more than its widest view: if you do not fit at 1x, step back.</p>
          <label class="setup-row setup-lite">
            <input type="checkbox"> <span>Lite: faster on slow phones</span>
          </label>
          <p class="setup-note setup-lite-note"></p>
          <div class="setup-buttons">
            <button class="game-over-button setup-reset">Reset</button>
            <button class="game-over-button play-again-button setup-done">Done</button>
          </div>
        </div>
      </div>
    `
    this.preview = root.querySelector('.setup-preview')!
    this.ctx = this.preview.getContext('2d')!
    this.zoom = root.querySelector('.setup-zoom')!
    this.auto = root.querySelector('.setup-auto input')!

    const framing = vision.framing
    this.auto.checked = framing.settings.auto
    this.zoom.value = String(framing.view.zoom)

    this.auto.addEventListener('change', () => framing.setAuto(this.auto.checked))
    const lite = root.querySelector<HTMLInputElement>('.setup-lite input')!
    const liteNote = root.querySelector('.setup-lite-note')!
    const showLite = (changed: boolean): void => {
      lite.checked = liteOn()
      const reason = liteAutoReason()
      liteNote.textContent = changed ? 'This applies from the next game.'
        : reason ? `On by itself: this device is slow (${reason}).`
          : 'Shadow mode then draws the body from its points, and Camera mode shows the whole picture.'
    }
    showLite(false)
    lite.addEventListener('change', () => {
      setLite(lite.checked)
      showLite(true)
    })
    this.zoom.addEventListener('input', () => this.setView(Number(this.zoom.value), framing.view.x, framing.view.y))
    for (const arrow of root.querySelectorAll<HTMLButtonElement>('.setup-arrow')) {
      arrow.addEventListener('click', () => {
        const step = PAN_STEP / framing.view.zoom
        this.setView(framing.view.zoom, framing.view.x + Number(arrow.dataset.dx) * step, framing.view.y + Number(arrow.dataset.dy) * step)
      })
    }
    root.querySelector('.setup-reset')!.addEventListener('click', () => {
      framing.reset()
      this.auto.checked = true
    })
    root.querySelector('.setup-done')!.addEventListener('click', onDone)

    // Drag the bright frame around the picture
    this.preview.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY }
      this.preview.setPointerCapture(e.pointerId)
    })
    this.preview.addEventListener('pointermove', (e) => {
      if (!this.drag) return
      const dx = (e.clientX - this.drag.x) / this.rect.width
      const dy = (e.clientY - this.drag.y) / this.rect.height
      this.drag = { x: e.clientX, y: e.clientY }
      this.setView(framing.view.zoom, framing.view.x + dx, framing.view.y + dy)
    })
    const endDrag = () => { this.drag = null }
    this.preview.addEventListener('pointerup', endDrag)
    this.preview.addEventListener('pointercancel', endDrag)

    this.draw()
  }

  stop(): void {
    cancelAnimationFrame(this.animationId)
  }

  /** A change by hand turns auto fit off. */
  private setView(zoom: number, x: number, y: number): void {
    this.vision.framing.setManual(zoom, x, y)
    this.auto.checked = false
  }

  private draw = (): void => {
    this.animationId = requestAnimationFrame(this.draw)
    const { preview, ctx, rect } = this
    const dpr = window.devicePixelRatio || 1
    const cssWidth = preview.clientWidth
    const cssHeight = preview.clientHeight
    if (preview.width !== Math.round(cssWidth * dpr) || preview.height !== Math.round(cssHeight * dpr)) {
      preview.width = Math.round(cssWidth * dpr)
      preview.height = Math.round(cssHeight * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cssWidth, cssHeight)

    // The whole camera picture, as large as fits. A display mode without the camera
    // picture shows only the frame and the players in that mode
    const aspect = this.vision.aspect
    const camera = displayShowsCamera()
    rect.width = Math.min(cssWidth, cssHeight * aspect)
    rect.height = rect.width / aspect
    rect.x = (cssWidth - rect.width) / 2
    rect.y = (cssHeight - rect.height) / 2
    if (camera) this.vision.drawWide(ctx, rect.x, rect.y, rect.width, rect.height)

    // Dim the picture (more outside the view), then show the cut-out players at full
    // brightness inside the view, so it is clear who the games can see
    const framing = this.vision.framing
    const crop = framing.crop
    const vx = rect.x + crop.x * rect.width
    const vy = rect.y + crop.y * rect.height
    const vw = crop.w * rect.width
    const vh = crop.h * rect.height
    ctx.fillStyle = 'rgba(43, 45, 91, 0.45)'
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height)
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.width, rect.height)
    ctx.rect(vx, vy, vw, vh)
    ctx.fill('evenodd')
    const body = this.vision.layers.bodyCanvas
    if (!camera) {
      drawPlayer(ctx, this.vision.layers, vx + vw / 2, vy, vh, 'white')
    } else if (body.width > 0) {
      ctx.save()
      ctx.translate(vx + vw, vy)
      ctx.scale(-1, 1)
      ctx.drawImage(body, 0, 0, vw, vh)
      ctx.restore()
    }
    ctx.lineWidth = 4
    ctx.strokeStyle = 'white'
    ctx.strokeRect(vx, vy, vw, vh)

    if (framing.settings.auto && document.activeElement !== this.zoom) {
      this.zoom.value = String(framing.view.zoom)
    }
  }
}
