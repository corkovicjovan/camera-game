/*
 * Pictures in public/art (see ART.md). They are not in src/assets/sprites, so the menu does not
 * wait for them: a game loads its pictures when it is made, and the service worker keeps them
 * after the first load. Until a picture is ready (or when it cannot load, for example offline
 * before the first load), the game draws its own picture in code.
 */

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
