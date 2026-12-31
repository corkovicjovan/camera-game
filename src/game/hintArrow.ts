import type { EdgeHint } from './edgeHints'

/** Radius of the arrow badge, as a part of the shorter screen side. */
const RADIUS = 0.05

/** Where the arrow points, in quarter turns clockwise from right; "Move apart" points both ways. */
const TURNS: Partial<Record<EdgeHint, readonly number[]>> = {
  stepRight: [0], stepLeft: [2], stepBack: [1], comeCloser: [3], moveApart: [0, 2]
}

/**
 * A small arrow in the color of a kid, over the head: the edge hints of a round after the first
 * one (game/edgeHints), without words. "Hands in the picture" shows a hand instead of an arrow.
 * `mirror` off, the kid's own left is on the right of the screen.
 */
export function drawHintArrow(
  ctx: CanvasRenderingContext2D, width: number, height: number, x: number, y: number, what: EdgeHint, color: string, mirror: boolean
): void {
  const turns = TURNS[what]
  const r = Math.min(width, height) * RADIUS
  const flip = !mirror && (what === 'stepLeft' || what === 'stepRight') ? 2 : 0
  ctx.save()
  // Inside the screen, also for a head past its edge
  ctx.translate(Math.min(width - r * 1.3, Math.max(r * 1.3, x)), Math.min(height - r * 1.3, Math.max(r * 1.3, y)))
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.lineWidth = r * 0.14
  ctx.strokeStyle = 'white'
  ctx.stroke()
  if (!turns) {
    ctx.font = `${Math.round(r * 1.1)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('✋', 0, 0)
  }
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.lineWidth = r * 0.24
  ctx.strokeStyle = '#2B2D5B'
  for (const turn of turns ?? []) {
    ctx.save()
    ctx.rotate(((turn + flip) * Math.PI) / 2)
    ctx.beginPath()
    ctx.moveTo(-r * (turns!.length > 1 ? 0 : 0.5), 0)
    ctx.lineTo(r * 0.55, 0)
    ctx.moveTo(r * 0.2, -r * 0.35)
    ctx.lineTo(r * 0.55, 0)
    ctx.lineTo(r * 0.2, r * 0.35)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}
