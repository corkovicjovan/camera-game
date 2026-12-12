/**
 * Makes a panel over a game (game over, quick settings, "Leave the game?") fit the screen, so
 * a hand never has to scroll to a button:
 *
 * 1. fitHeadline: the headline gets a smaller font until it has at most HEADLINE_LINES lines
 *    and no word is wider than the headline (long Serbian headlines, "Vreme je isteklo!").
 * 2. Then the panel gets a CSS zoom below 1 when it is still higher or wider than the free part
 *    of its overlay (the overlay box without its padding; the padding keeps the panel clear of
 *    Back, the display targets and the bottom bar).
 *
 * Run it after the panel shows and after each resize: it starts again from the sizes of the CSS.
 */

/** A headline wraps to at most this many lines before its font gets smaller. */
const HEADLINE_LINES = 2
/** The headline font gets no smaller than this share of its CSS size. */
const MIN_HEADLINE = 0.55
/** The panel gets no smaller than this; below, the overlay scrolls as before. */
const MIN_ZOOM = 0.5

/** Fits the panel (a direct child `.panel`) of `overlay`; nothing when it has none or is hidden. */
export function fitPanel(overlay: HTMLElement): void {
  const panel = overlay.querySelector<HTMLElement>(':scope > .panel')
  if (!panel || overlay.clientHeight === 0) return
  panel.style.removeProperty('zoom')
  const title = panel.querySelector<HTMLElement>('.title')
  if (title) fitHeadline(title)
  const style = getComputedStyle(overlay)
  const freeHeight = overlay.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
  const freeWidth = overlay.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const zoom = Math.min(1, freeHeight / panel.offsetHeight, freeWidth / panel.offsetWidth)
  if (zoom < 1) panel.style.zoom = String(Math.max(MIN_ZOOM, Math.floor(zoom * 100) / 100))
}

/** Shrinks the font of `title` until it fits its box (see the header); the CSS size first. */
export function fitHeadline(title: HTMLElement): void {
  title.style.removeProperty('font-size')
  const full = parseFloat(getComputedStyle(title).fontSize)
  for (let size = full; size >= full * MIN_HEADLINE; size -= 2) {
    if (size !== full) title.style.fontSize = `${size}px`
    if (fits(title)) return
  }
}

function fits(title: HTMLElement): boolean {
  if (title.scrollWidth > title.clientWidth + 1) return false
  const style = getComputedStyle(title)
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2
  const height = title.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
  return height <= lineHeight * (HEADLINE_LINES + 0.5)
}
