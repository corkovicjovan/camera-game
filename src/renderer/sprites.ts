// Pre-rendered 3D sprites (made in Blender, see scripts/blender/render_sprites.py).
// One drawImage per object is much cheaper than paths + gradients + shadowBlur.

const SPRITE_NAMES = [
  'star', 'heart', 'storm', 'x',
  'pu-magnet', 'pu-shield', 'pu-slowmo', 'pu-double',
  'coin', 'gem', 'barrier', 'rock',
  'hills'
] as const

export type SpriteName = (typeof SPRITE_NAMES)[number]

const images = new Map<SpriteName, HTMLImageElement>()

export function spriteUrl(name: SpriteName): string {
  return `/sprites/${name}.webp`
}

/** Loads and decodes every sprite. Call once before the first frame. */
export async function loadSprites(): Promise<void> {
  await Promise.all(SPRITE_NAMES.map(async (name) => {
    const img = new Image()
    img.src = spriteUrl(name)
    await img.decode()
    images.set(name, img)
  }))
}

export function getSprite(name: SpriteName): HTMLImageElement {
  const img = images.get(name)
  if (!img) throw new Error(`Sprite "${name}" is not loaded`)
  return img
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
