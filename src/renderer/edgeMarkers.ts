import { forEachOutside } from '../game/edgeHints'
import { MARKER_RADIUS } from '../game/edgeTuning'
import type { BodyNeed } from '../modes/types'
import type { TrackedPerson } from '../pose/PoseDetector'
import type { ViewPart } from '../vision/screenRect'

/** The player colors of the games: Blue, Pink, Green, Orange (player 1 to 4). */
const PLAYER_COLORS = ['#4FA3FF', '#FF7EB6', '#3DDC97', '#FF9F1C']
const ICONS = { head: '🙂', hand: '✋', foot: '🦶' } as const

/**
 * Ghost markers: a half circle in the player color at the screen edge where a head, a hand or
 * a foot of a player is out of the screen, so a kid sees where the edge is without words. The
 * screen cuts off the outer half of each circle. `part` is the part of the view that the
 * screen shows (vision/screenRect); `players` are the players by number, as in GameFrame.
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
  players.forEach((person, i) => {
    if (!person) return
    ctx.fillStyle = PLAYER_COLORS[i % PLAYER_COLORS.length]
    forEachOutside(person.landmarks, part, body, (what, sx, sy) => {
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
      ctx.fillText(ICONS[what], x + inX * r * 0.5, y + inY * r * 0.5)
    })
  })
  ctx.restore()
}
