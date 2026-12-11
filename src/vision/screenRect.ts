/**
 * The part of the view that the screen shows. Games draw the view with a cover fit
 * (`coverRect` in renderer/body): the view fills the screen, and the screen cuts off what does
 * not fit, the same amount on both sides. A phone held upright shows only about 60 % of the
 * view width. Auto fit (Framing), Room setup, the edge hints and the edge markers use this
 * part, so "in the picture" means "on the screen", not only "in the view".
 *
 * The module reads no browser API, so `node --test` can test it.
 */

/** A rectangle in view coordinates (0-1, mirrored like the landmarks). */
export interface ViewPart {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export const WHOLE_VIEW: ViewPart = { x: 0, y: 0, w: 1, h: 1 }

/**
 * The part of a view with `viewAspect` (width / height) that a screen with `screenAspect`
 * shows. A size that is not known yet (0) gives the whole view.
 */
export function screenPart(viewAspect: number, screenAspect: number): ViewPart {
  if (!(viewAspect > 0) || !(screenAspect > 0)) return WHOLE_VIEW
  const w = Math.min(1, screenAspect / viewAspect)
  const h = Math.min(1, viewAspect / screenAspect)
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }
}

/** A view x as a part of the screen width: 0 is the left screen edge, 1 the right one. */
export function screenX(part: ViewPart, x: number): number {
  return (x - part.x) / part.w
}

/** A view y as a part of the screen height: 0 is the top screen edge, 1 the bottom one. */
export function screenY(part: ViewPart, y: number): number {
  return (y - part.y) / part.h
}
