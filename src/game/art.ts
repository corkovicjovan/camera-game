/*
 * Pictures in public/art (see ART.md). They are not in src/assets/sprites, so the menu does not
 * wait for them: a picture loads the first time a game or a screen asks for it, and the service
 * worker keeps it after the first load. Until a picture is ready (or when it cannot load, for
 * example offline before the first load), the game draws its own picture in code.
 */

import { createLayer, type LayerOptions, type Viewport } from '../renderer/canvas'

/** Address of public/art/<path>, also for files that are not pictures (avatars/robot/rig.json). */
export function artUrl(path: string): string {
  return `${import.meta.env.BASE_URL}art/${path}`
}

/** Starts to load public/art/<path>, for example 'objects/goalie-ball.webp'. */
export function loadArt(path: string): HTMLImageElement {
  const img = new Image()
  img.decoding = 'async'
  img.src = artUrl(path)
  return img
}

/** The picture loaded and can be drawn. */
export function artReady(img: HTMLImageElement): boolean {
  return img.complete && img.naturalWidth > 0
}

const loaded = new Map<string, HTMLImageElement>()

/**
 * The picture public/art/<path> by its path, loaded once for the whole app: null while it loads
 * or when it cannot load. The first call starts the load.
 */
export function artImage(path: string): HTMLImageElement | null {
  let img = loaded.get(path)
  if (!img) {
    img = loadArt(path)
    loaded.set(path, img)
  }
  return artReady(img) ? img : null
}

/** Starts to load pictures that a later screen needs, so they are ready (and cached) when it shows. */
export function preloadArt(...paths: string[]): void {
  for (const path of paths) artImage(path)
}

/**
 * Draws a picture so that it covers width x height with no empty edge, like CSS `object-fit:
 * cover`. `focusY` (0 top, 1 bottom) picks which part stays when the top or bottom is cut.
 */
export function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, width: number, height: number, focusY: number = 0.5): void {
  const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight)
  const w = img.naturalWidth * scale
  const h = img.naturalHeight * scale
  ctx.drawImage(img, (width - w) / 2, (height - h) * focusY, w, h)
}

/** Menu entries with a picture in public/art/cards, named by mode id. */
const CARDS: Record<string, true> = {
  archery: true, bowling: true, 'bowling-solo': true, boxing: true, dance: true, duel: true, freeze: true,
  mirror: true, puppets: true, race: true, runner: true, slice: true, stars: true, volley: true
}

/**
 * Games whose card shows a game object from public/art/objects, because their sprite is the
 * card picture of another game (Balloon Pop has the blue balloon, Time Trial the trophy).
 */
const OBJECT_CARDS: Record<string, string> = {
  bodybop: 'objects/bop-hand.webp',
  sportsday: 'objects/medal-gold.webp'
}

/** The card picture of a game, or undefined for a game without one. */
export function cardArtUrl(modeId: string): string | undefined {
  if (CARDS[modeId]) return artUrl(`cards/${modeId}.webp`)
  const object = OBJECT_CARDS[modeId]
  return object ? artUrl(object) : undefined
}

export interface SceneLook {
  /** Color laid over the picture, e.g. white to soften it or ink to darken it, so players and objects stand out. */
  wash?: string
  /** Blur in CSS pixels, for busy pictures (canvas filter; browsers without it skip the blur). */
  blur?: number
}

/**
 * A painted background picture (public/art/scenes) with an optional portrait version.
 * The game paints it into a layer once per resize; the layer paints again when the
 * picture arrives later than the first paint.
 */
export class Scene {
  private canvas: HTMLCanvasElement | null = null
  private redo: (() => HTMLCanvasElement) | null = null
  /** The picture a paint fell back for, while it still loads. */
  private waitingFor: string | null = null

  constructor(
    private readonly landscape: string,
    private readonly portrait: string | null = null,
    private readonly look: SceneLook = {}
  ) {}

  /**
   * Paints the picture with a cover fit into the rectangle. `focusY` picks the part that shows
   * when the picture is cut at the top and bottom: 0 its top, 1 its bottom. Returns false
   * while the picture loads or when it failed: then the caller paints its drawn background.
   */
  paint(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, focusY = 0.5): boolean {
    const path = `scenes/${this.portrait && h > w ? this.portrait : this.landscape}.webp`
    const img = artImage(path)
    this.waitingFor = img ? null : path
    if (!img) return false
    const blur = this.look.blur ?? 0
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.translate(x, y)
    if (blur > 0) {
      ctx.filter = `blur(${blur}px)`
      // Bigger by the blur, so the soft edge falls outside the rectangle
      const pad = blur * 2
      ctx.translate(-pad, -pad)
      drawCover(ctx, img, w + pad * 2, h + pad * 2, focusY)
      ctx.translate(pad, pad)
      ctx.filter = 'none'
    } else {
      drawCover(ctx, img, w, h, focusY)
    }
    if (this.look.wash) {
      ctx.fillStyle = this.look.wash
      ctx.fillRect(0, 0, w, h)
    }
    ctx.restore()
    return true
  }

  /**
   * Makes the background layer (see createLayer). `paint` draws everything of the layer and
   * calls `scene.paint` for the picture. Read the layer through `layer`.
   */
  setLayer(view: Viewport, paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void, options?: LayerOptions): void {
    this.redo = () => createLayer(view, paint, options)
    this.canvas = this.redo()
  }

  /** The background layer, painted again once the picture it waited for has arrived. */
  get layer(): HTMLCanvasElement | null {
    if (this.redo && this.stale) this.canvas = this.redo()
    return this.canvas
  }

  /** The last paint fell back while the picture loaded, and the picture has arrived since: paint again. */
  get stale(): boolean {
    return this.waitingFor !== null && artImage(this.waitingFor) !== null
  }
}
