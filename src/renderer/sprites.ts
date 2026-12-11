// Pre-rendered 3D sprites (made in Blender, see scripts/blender/render_sprites.py).
// One drawImage per object is much cheaper than paths + gradients + shadowBlur.
//
// Every WebP in src/assets/sprites is a sprite named after its file. A game lists the
// sprites it draws in its meta.ts (`sprites`); they are decoded when the game starts.

const URLS: Record<string, string> = {}
for (const [path, url] of Object.entries(
  import.meta.glob<string>('../assets/sprites/*.webp', { eager: true, query: '?url', import: 'default' })
)) {
  URLS[path.slice(path.lastIndexOf('/') + 1, -'.webp'.length)] = url
}

/** File name of a sprite in src/assets/sprites, without ".webp". */
export type SpriteName = string

/** Every sprite decoded so far, or still decoding. They stay for the next game. */
const images = new Map<SpriteName, { img: HTMLImageElement; decoded: Promise<void> }>()

export function spriteUrl(name: SpriteName): string {
  const url = URLS[name]
  if (!url) throw new Error(`Sprite "${name}" does not exist in src/assets/sprites`)
  return url
}

function load(name: SpriteName): { img: HTMLImageElement; decoded: Promise<void> } {
  let sprite = images.get(name)
  if (!sprite) {
    const img = new Image()
    img.src = spriteUrl(name)
    sprite = { img, decoded: img.decode() }
    images.set(name, sprite)
    // A failed decode (offline, file gone after a deploy) may try again at the next game start
    sprite.decoded.catch(() => images.delete(name))
  }
  return sprite
}

/** Loads and decodes these sprites. Call before the first frame of the game that draws them. */
export async function loadSprites(names: readonly SpriteName[]): Promise<void> {
  await Promise.all(names.map((name) => load(name).decoded))
}

/**
 * A sprite that `loadSprites` decoded. Any other sprite starts to load now and draws nothing
 * until it is ready; in development that is an error, so the list in meta.ts gets fixed.
 */
export function getSprite(name: SpriteName): HTMLImageElement {
  const sprite = images.get(name)
  if (sprite) return sprite.img
  if (import.meta.env.DEV) console.error(`Sprite "${name}" was not decoded at the game start: add it to \`sprites\` in the game's meta.ts`)
  return load(name).img
}

/** Draws a square sprite centered on (x, y). scaleX < 1 squashes it, e.g. for a spinning coin. */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  name: SpriteName,
  x: number,
  y: number,
  size: number,
  rotation: number = 0,
  scaleX: number = 1
): void {
  const img = getSprite(name)
  const half = size / 2
  if (rotation === 0 && scaleX === 1) {
    ctx.drawImage(img, x - half, y - half, size, size)
    return
  }
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rotation)
  ctx.scale(scaleX, 1)
  ctx.drawImage(img, -half, -half, size, size)
  ctx.restore()
}

/** Tiles the hills strip across the full width with its bottom edge at `bottom`. */
export function drawHills(ctx: CanvasRenderingContext2D, width: number, bottom: number, height: number): void {
  const img = getSprite('hills')
  const tileWidth = height * (img.width / img.height)
  // Start off-center so the seam is not in the middle of the screen
  for (let x = -tileWidth * 0.3; x < width; x += tileWidth) {
    ctx.drawImage(img, x, bottom - height, tileWidth, height)
  }
}
