import { LM, MIN_VISIBILITY, type Landmark, type TrackedPerson } from '../pose/PoseDetector'
import type { Rect } from '../renderer/body'
import { screenX, screenY, type ViewPart } from '../vision/screenRect'
import { matchSpots } from './friends'

/**
 * While the game waits for the players: `outlines` dashed body outlines side by side, where the
 * players should stand (outlineCount in game/friends). Each kid gets one outline of their own;
 * its head, hands and feet turn green when the screen shows them, so a kid sees what is still
 * missing, and an outline without a kid stays white.
 * `part` is the part of the view that the screen shows (vision/screenRect): a foot that the
 * camera sees but the screen cuts off stays white.
 */

const SEEN = '#3DDC97'
const NOT_SEEN = 'white'
/** The outline is this part of the screen height (less when the screen is narrow). */
const HEIGHT = 0.72

type Part = 'head' | 'hands' | 'feet'

export function drawFindGuide(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rect: Rect,
  outlines: number,
  players: readonly (TrackedPerson | null)[],
  part: ViewPart,
  feet: boolean
): void {
  const h = Math.min(height * HEIGHT, (width / outlines) * 1.6)
  const top = (height - h) / 2
  const spots = Array.from({ length: outlines }, (_, i) => (width * (i + 1)) / (outlines + 1))
  // From left to right, as the shell numbers the players before a round (pose/players)
  const kids = players.filter((person) => person !== null).slice(0, outlines)
  const at = matchSpots(kids.map((person) => {
    const lm = person.landmarks
    return rect.x + ((lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2) * rect.width
  }), spots)
  spots.forEach((cx, i) => {
    const kid = kids[at.indexOf(i)]
    // A game that does not judge the feet needs no feet: they turn green with the head
    const seen = (what: Part): boolean => kid !== undefined && partSeen(kid.landmarks, what === 'feet' && !feet ? 'head' : what, part)
    drawOutline(ctx, cx, top, h, seen)
  })
}

function onScreen(p: Landmark, part: ViewPart): boolean {
  const x = screenX(part, p.x)
  const y = screenY(part, p.y)
  return p.visibility >= MIN_VISIBILITY && x > 0 && x < 1 && y > 0 && y < 1
}

function partSeen(lm: readonly Landmark[], what: Part, part: ViewPart): boolean {
  if (what === 'head') return onScreen(lm[LM.nose], part)
  if (what === 'hands') return onScreen(lm[LM.leftWrist], part) && onScreen(lm[LM.rightWrist], part)
  return onScreen(lm[LM.leftAnkle], part) && onScreen(lm[LM.rightAnkle], part)
}

/** A standing body, arms a little out, `h` tall from the top of the head to the feet. */
function drawOutline(ctx: CanvasRenderingContext2D, cx: number, top: number, h: number, seen: (part: Part) => boolean): void {
  const u = h / 100
  const headR = 7 * u
  const neck = top + 15 * u
  const hip = top + 52 * u
  const foot = top + h
  const shoulderW = 11 * u
  const hipW = 7 * u
  const line = Math.max(4, 3.2 * u)

  const stroke = (color: string, path: () => void): void => {
    ctx.beginPath()
    path()
    ctx.setLineDash([])
    ctx.lineWidth = line + 6
    ctx.strokeStyle = 'rgba(43, 45, 91, 0.55)'
    ctx.stroke()
    ctx.setLineDash([line * 2.2, line * 1.6])
    ctx.lineWidth = line
    ctx.strokeStyle = color
    ctx.stroke()
  }

  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // Body and arms: they show where to stand; the parts that turn green are drawn on top
  stroke(NOT_SEEN, () => {
    ctx.moveTo(cx, neck)
    ctx.lineTo(cx, hip)
    ctx.moveTo(cx - shoulderW, neck + 3 * u)
    ctx.lineTo(cx + shoulderW, neck + 3 * u)
    ctx.lineTo(cx + shoulderW + 6 * u, hip - 4 * u)
    ctx.moveTo(cx - shoulderW, neck + 3 * u)
    ctx.lineTo(cx - shoulderW - 6 * u, hip - 4 * u)
    ctx.moveTo(cx - hipW, hip)
    ctx.lineTo(cx + hipW, hip)
    ctx.lineTo(cx + hipW + 2 * u, foot - 4 * u)
    ctx.moveTo(cx - hipW, hip)
    ctx.lineTo(cx - hipW - 2 * u, foot - 4 * u)
  })
  stroke(seen('head') ? SEEN : NOT_SEEN, () => ctx.arc(cx, top + headR, headR, 0, Math.PI * 2))
  stroke(seen('hands') ? SEEN : NOT_SEEN, () => {
    ctx.moveTo(cx - shoulderW - 6 * u + 3 * u, hip - 4 * u)
    ctx.arc(cx - shoulderW - 6 * u, hip - 4 * u, 3 * u, 0, Math.PI * 2)
    ctx.moveTo(cx + shoulderW + 6 * u + 3 * u, hip - 4 * u)
    ctx.arc(cx + shoulderW + 6 * u, hip - 4 * u, 3 * u, 0, Math.PI * 2)
  })
  stroke(seen('feet') ? SEEN : NOT_SEEN, () => {
    ctx.moveTo(cx - hipW - 2 * u, foot - 2 * u)
    ctx.lineTo(cx - hipW - 8 * u, foot - 2 * u)
    ctx.moveTo(cx + hipW + 2 * u, foot - 2 * u)
    ctx.lineTo(cx + hipW + 8 * u, foot - 2 * u)
  })
  ctx.setLineDash([])
  ctx.restore()
}
