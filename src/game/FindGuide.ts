import { LM, MIN_VISIBILITY, type Landmark, type TrackedPerson } from '../pose/PoseDetector'
import type { Rect } from '../renderer/body'

/**
 * While the game waits for the players: one dashed body outline per player, where that player
 * should stand. The head, the hands and the feet of an outline turn green when the camera
 * sees them on the player who stands nearest to it, so a kid sees what is still missing.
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
  players: number,
  people: readonly TrackedPerson[]
): void {
  const h = Math.min(height * HEIGHT, (width / players) * 1.6)
  const top = (height - h) / 2
  for (let i = 0; i < players; i++) {
    const cx = (width * (i + 1)) / (players + 1)
    const person = nearest(people, rect, cx)
    const seen = (part: Part): boolean => person !== null && partSeen(person.landmarks, part)
    drawOutline(ctx, cx, top, h, seen)
  }
}

function nearest(people: readonly TrackedPerson[], rect: Rect, x: number): TrackedPerson | null {
  let best: TrackedPerson | null = null
  let bestDistance = Infinity
  for (const person of people) {
    const lm = person.landmarks
    const px = rect.x + ((lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2) * rect.width
    const distance = Math.abs(px - x)
    if (distance < bestDistance) {
      best = person
      bestDistance = distance
    }
  }
  return best
}

function inView(p: Landmark): boolean {
  return p.visibility >= MIN_VISIBILITY && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1
}

function partSeen(lm: readonly Landmark[], part: Part): boolean {
  if (part === 'head') return inView(lm[LM.nose])
  if (part === 'hands') return inView(lm[LM.leftWrist]) && inView(lm[LM.rightWrist])
  return inView(lm[LM.leftAnkle]) && inView(lm[LM.rightAnkle])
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
