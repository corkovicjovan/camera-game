import { forEachOutside } from '../game/edgeHints'
import { MARKER_RADIUS } from '../game/edgeTuning'
import type { BodyNeed } from '../modes/types'
import type { TrackedPerson } from '../pose/PoseDetector'
import type { ViewPart } from '../vision/screenRect'
import { drawPlayerMark, PLAYER_COLORS } from './playerMarks'

const ICONS = { head: '🙂', hand: '✋', foot: '🦶' } as const

/**
 * Ghost markers: a half circle in the player color at the screen edge where a head, a hand or
 * a foot of a player is out of the screen, so a kid sees where the edge is without words. The
 * screen cuts off the outer half of each circle. With more than one player, the shape of the
 * player (renderer/playerMarks) sits next to the icon, so the color is not the only sign.
 * `part` is the part of the view that the screen shows (vision/screenRect); `players` are the
 * players by number, as in GameFrame.
 */
export function drawEdgeMarkers(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  part: ViewPart,
  players: readonly (TrackedPerson | null)[],
  body: BodyNeed
): void {
  const r = Math.min(width, height) * MARKER_RADIUS
  ctx.save()
  ctx.lineWidth = Math.max(2, r * 0.12)
  ctx.strokeStyle = 'white'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${Math.round(r * 0.8)}px system-ui, sans-serif`
  const several = players.length > 1
  players.forEach((person, i) => {
    if (!person) return
    forEachOutside(person.landmarks, part, body, (what, sx, sy) => {
      ctx.fillStyle = PLAYER_COLORS[i % PLAYER_COLORS.length]
      const x = Math.min(1, Math.max(0, sx)) * width
      const y = Math.min(1, Math.max(0, sy)) * height
      ctx.globalAlpha = 0.85
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      // The icon sits in the half that shows, pushed in from each edge it touches
      const inX = sx < 0 ? 1 : sx > 1 ? -1 : 0
      const inY = sy < 0 ? 1 : sy > 1 ? -1 : 0
      ctx.globalAlpha = 1
      // An emoji keeps its own colors: the fill color stays the player color
      const iconX = x + inX * r * 0.5
      const iconY = y + inY * r * 0.5
      ctx.fillText(ICONS[what], iconX, iconY)
      // The shape of the player, on the inner side of the icon
      if (several) drawPlayerMark(ctx, i, iconX + (inX || 1) * r * 0.55, iconY + (inY || 1) * r * 0.45, r * 0.28, PLAYER_COLORS[i % PLAYER_COLORS.length], '#2B2D5B')
    })
  })
  ctx.restore()
}
