/*
 * Each player number has a color and a shape: 0 Blue circle, 1 Pink triangle, 2 Green square,
 * 3 Orange diamond. A game that tells the players apart by color (balloons of your color, the
 * score of each player, a marker over each kid) draws the shape too, so a color-blind kid can
 * tell them apart. scripts/colors.test.mjs checks that the colors stay apart for protanopia
 * and deuteranopia as well.
 */

/** The player colors of the games: Blue, Pink, Green, Orange (player 1 to 4). */
export const PLAYER_COLORS = ['#4FA3FF', '#FF7EB6', '#3DDC97', '#FF9F1C'] as const

export type PlayerShape = 'circle' | 'triangle' | 'square' | 'diamond'

/** The shape of each player number, in the order of PLAYER_COLORS. */
export const PLAYER_SHAPES: readonly PlayerShape[] = ['circle', 'triangle', 'square', 'diamond']

/** The shapes as text, for the HTML of the shell (the same order). */
export const PLAYER_SYMBOLS: readonly string[] = ['●', '▲', '■', '◆']

/** Adds the outline of `shape` around (x, y), `r` from the middle to the corners, to the path. */
function shapePath(ctx: CanvasRenderingContext2D, shape: PlayerShape, x: number, y: number, r: number): void {
  switch (shape) {
    case 'circle':
      ctx.arc(x, y, r * 0.85, 0, Math.PI * 2)
      break
    case 'triangle':
      ctx.moveTo(x, y - r)
      ctx.lineTo(x + r * 0.95, y + r * 0.7)
      ctx.lineTo(x - r * 0.95, y + r * 0.7)
      ctx.closePath()
      break
    case 'square':
      ctx.rect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5)
      break
    case 'diamond':
      ctx.moveTo(x, y - r)
      ctx.lineTo(x + r, y)
      ctx.lineTo(x, y + r)
      ctx.lineTo(x - r, y)
      ctx.closePath()
      break
  }
}

/**
 * Draws the shape of player `slot` around (x, y): filled with `fill` (default the player
 * color) and outlined in `outline`, so it shows on any background.
 */
export function drawPlayerMark(
  ctx: CanvasRenderingContext2D,
  slot: number,
  x: number,
  y: number,
  r: number,
  fill: string = PLAYER_COLORS[slot % PLAYER_COLORS.length],
  outline = 'white'
): void {
  ctx.save()
  ctx.beginPath()
  shapePath(ctx, PLAYER_SHAPES[slot % PLAYER_SHAPES.length], x, y, r)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(1.5, r * 0.22)
  ctx.strokeStyle = outline
  ctx.stroke()
  ctx.restore()
}
