import { LM, MIN_VISIBILITY, type Landmark } from '../pose/PoseDetector'
import { avatarAspect } from './avatar'
import type { BodyLayers } from './body'
import { displayMode, drawPlayer } from './player'

interface GroundScene {
  /** Sky or stage light, as #RRGGBB. The player color still owns the rim. */
  light: string
  /** Track each standing height in camera games. Projected tracks supply their own ground Y. */
  floor: 'standing' | number
  /** One numbered player, for scenes that draw the camera once per player. */
  slot?: number
}

/** Games with ground load the shadow code here, not in the menu or room setup. */
export function drawGroundedPlayer(
  ctx: CanvasRenderingContext2D, layers: BodyLayers, centerX: number, top: number, height: number, color: string, scene: GroundScene
): void {
  floorShadows(ctx, layers, centerX, top, height, scene, displayMode() === 'avatar' ? avatarAspect() : undefined)
  drawPlayer(ctx, layers, centerX, top, height, color, scene)
}

/** A feathered oval, on the floor even during a jump. No blur filter or camera-sized surface. */
export function contactShadow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, strength: number): void {
  if (strength <= 0 || radius <= 0) return
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(radius, radius * 0.18)
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  shade.addColorStop(0, 'rgba(27, 20, 57, 0.42)')
  shade.addColorStop(0.55, 'rgba(27, 20, 57, 0.26)')
  shade.addColorStop(1, 'rgba(27, 20, 57, 0)')
  ctx.globalAlpha *= strength
  ctx.fillStyle = shade
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

interface Footing { y: number; seen: number; contact: number }
const floors = new WeakMap<HTMLCanvasElement, Map<number, Footing>>()

/** Remember the standing sole in camera coordinates, independently of draw order and zoom.
 * Ignore a lift for the duration of a jump. A sustained step away resets the contact height. */
function standingFloor(canvas: HTMLCanvasElement, id: number, sole: number, now: number): number {
  let kids = floors.get(canvas)
  if (!kids) floors.set(canvas, kids = new Map())
  for (const [key, foot] of kids) if (now - foot.seen > 1000 || now < foot.seen) kids.delete(key)
  let foot = kids.get(id)
  if (!foot) {
    foot = { y: sole, seen: now, contact: now }
    kids.set(id, foot)
  } else if (now > foot.seen) {
    const delta = sole - foot.y
    if (delta >= -0.025 || now - foot.contact > 900) {
      // Track small changes smoothly. Catch a lower landing without a floating shadow.
      foot.y += delta * (delta > 0.025 ? 1 : Math.min(1, (now - foot.seen) / 150))
      if (delta >= -0.025) foot.contact = now
    }
    foot.seen = now
  }
  return foot.y
}

export function floorShadows(
  ctx: CanvasRenderingContext2D, layers: BodyLayers, centerX: number, top: number, height: number, scene: GroundScene,
  aspect = layers.bodyCanvas.width / layers.bodyCanvas.height
): void {
  const { frame } = layers
  if (!frame || !(aspect > 0)) return
  const width = height * aspect
  // Cover-fit can crop feet even when they are inside the camera picture.
  const m = ctx.getTransform()
  const visible = (p: Landmark): boolean => {
    if (!(p.visibility >= MIN_VISIBILITY && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) return false
    const x = centerX + (p.x - 0.5) * width, y = top + p.y * height
    const u = m.a * x + m.c * y + m.e, v = m.b * x + m.d * y + m.f
    return u >= 0 && u <= ctx.canvas.width && v >= 0 && v <= ctx.canvas.height
  }
  const players = frame.players ?? frame.people
  for (let i = 0; i < players.length; i++) {
    if (scene.slot !== undefined && scene.slot !== i) continue
    const p = players[i]
    if (!p || (frame.maskIds && !frame.maskIds.includes(p.id ?? -1))) continue
    const lm = p.rawLandmarks ?? p.landmarks
    const a = lm[LM.leftAnkle], b = lm[LM.rightAnkle]
    if (!visible(a) || !visible(b)) continue
    const x = centerX + ((a.x + b.x) / 2 - 0.5) * width
    const feet = Math.max(a.y, b.y) + 0.02
    const sole = top + feet * height
    const floor = scene.floor === 'standing'
      ? top + standingFloor(layers.bodyCanvas, p.id ?? i, feet, frame.timestamp) * height
      : Math.max(sole, scene.floor)
    const air = Math.min(1, Math.max(0, (floor - sole) / (height * 0.26)))
    const radius = Math.min(height * 0.27, Math.abs(a.x - b.x) * width * 0.5 + height * 0.11)
    contactShadow(ctx, x, floor, radius * (1 - 0.45 * air), 1 - 0.8 * air)
  }
}
