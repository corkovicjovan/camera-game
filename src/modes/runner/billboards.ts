import { artImage } from '../../game/art'
import { getSprite, type SpriteName } from '../../renderer/sprites'

/** A pixel with more alpha than this belongs to the picture; less is its empty border. */
const ALPHA_MIN = 24
/** The smallest copy is at least this many pixels wide and tall. */
const MIN_COPY = 24

/**
 * A picture that the street draws as a flat cut-out (a billboard). When the picture arrives,
 * it is cut to its opaque pixels and halved a few times. A far, small draw then reads a small
 * copy: that is faster, and it does not flicker.
 */
export class Billboard {
  /** The cut picture, then each half of the one before it. Null while the picture loads. */
  private copies: HTMLCanvasElement[] | null = null

  private constructor(private readonly source: () => HTMLImageElement | null) {}

  /** A picture in public/art, for example 'runner/city-a.webp'. */
  static art(path: string): Billboard {
    return new Billboard(() => artImage(path))
  }

  /** A sprite (src/assets/sprites) that the game's meta.ts lists. */
  static sprite(name: SpriteName): Billboard {
    return new Billboard(() => {
      const image = getSprite(name)
      return image.complete && image.naturalWidth > 0 ? image : null
    })
  }

  /** Width over height of the cut picture. 0 while the picture loads. */
  get aspect(): number {
    const copies = this.ready()
    return copies ? copies[0].width / copies[0].height : 0
  }

  /**
   * The smallest copy that is at least `pixels` device pixels wide, so the browser only scales
   * it down a little. Null while the picture loads.
   */
  copy(pixels: number): HTMLCanvasElement | null {
    const copies = this.ready()
    if (!copies) return null
    const level = Math.floor(Math.log2(copies[0].width / Math.max(pixels, 1)))
    return copies[Math.min(Math.max(level, 0), copies.length - 1)]
  }

  /**
   * Draws the picture into the screen rectangle (x, y, w, h). `pixel` is device pixels per
   * screen unit. `flip` mirrors it left to right. False while the picture loads.
   */
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, pixel: number, flip = false): boolean {
    const image = this.copy(w * pixel)
    if (!image) return false
    if (flip) {
      ctx.save()
      ctx.translate(x + w, y)
      ctx.scale(-1, 1)
      ctx.drawImage(image, 0, 0, w, h)
      ctx.restore()
    } else {
      ctx.drawImage(image, x, y, w, h)
    }
    return true
  }

  private ready(): HTMLCanvasElement[] | null {
    if (this.copies) return this.copies
    const image = this.source()
    if (!image) return null
    this.copies = cut(image)
    return this.copies
  }
}

/** The picture cut to its opaque pixels, then halved until it is small. */
function cut(image: HTMLImageElement): HTMLCanvasElement[] {
  const width = image.naturalWidth
  const height = image.naturalHeight
  const full = canvas(width, height)
  const fctx = full.getContext('2d', { willReadFrequently: true })!
  fctx.drawImage(image, 0, 0)
  const data = fctx.getImageData(0, 0, width, height).data
  let left = width
  let right = -1
  let top = height
  let bottom = -1
  for (let y = 0; y < height; y++) {
    const row = y * width * 4 + 3
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4] <= ALPHA_MIN) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      bottom = y
    }
  }
  // A picture with no opaque pixel keeps its full size
  if (right < 0) {
    left = top = 0
    right = width - 1
    bottom = height - 1
  }
  const copies = [canvas(right - left + 1, bottom - top + 1)]
  copies[0].getContext('2d')!.drawImage(full, left, top, copies[0].width, copies[0].height, 0, 0, copies[0].width, copies[0].height)
  for (let last = copies[0]; last.width >= MIN_COPY * 2 && last.height >= MIN_COPY * 2;) {
    const half = canvas(Math.round(last.width / 2), Math.round(last.height / 2))
    const hctx = half.getContext('2d')!
    hctx.imageSmoothingQuality = 'high'
    hctx.drawImage(last, 0, 0, half.width, half.height)
    copies.push(half)
    last = half
  }
  return copies
}

function canvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c
}
