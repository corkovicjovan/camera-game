import type { TrackedPerson } from '../pose/PoseDetector'
import { drawSilhouette, type BodyLayers, type Rect } from './body'
import { MadeCache } from './tint'

const silhouettes = new MadeCache()

/** Duel and Volley color by side. Resolve the tracker chosen by Sides for both the mask
 * and the shadow (including Lite, which has no masks). Other games use numbered slots. */
export function sideSlot(layers: BodyLayers, side: number, person: TrackedPerson | null): number {
  if (person?.id === undefined) return side
  const { frame, heldMasks } = layers
  const slot = heldMasks ? heldMasks.players.indexOf(person.id)
    : (frame?.players ?? frame?.people)?.findIndex(p => p?.id === person.id)
  return slot === 0 || slot === 1 ? slot : side
}

/** Resolve an individual layer only when both assigned players have matching masks. */
export function playerLayers(layers: BodyLayers, slot: number): BodyLayers | null {
  const { frame, maskAtlas, heldMasks, bodyCanvas, glowCanvas, revision } = layers
  const masks = heldMasks?.masks ?? frame?.maskIds
  if (!maskAtlas || !frame || masks?.length !== 2) return null
  const players = frame.players ?? frame.people
  const id = heldMasks ? heldMasks.players[slot] : players[slot]?.id
  const other = heldMasks ? heldMasks.players[1 - slot] : players[1 - slot]?.id
  if (id === undefined || other === undefined || id === other || !masks.includes(other)) return null
  const index = masks.indexOf(id)
  if (index < 0) return null
  const glow = silhouettes.take(glowCanvas, revision, '', index)
  const own = { bodyCanvas, glowCanvas: glow.canvas, revision, frame, maskAtlas, maskRow: index }
  if (glow.stale) {
    if (glow.canvas.width !== glowCanvas.width || glow.canvas.height !== glowCanvas.height) {
      glow.canvas.width = glowCanvas.width
      glow.canvas.height = glowCanvas.height
    }
    drawSilhouette(glow.ctx, own)
  }
  return own
}

/** Avoid stretching two full-screen pictures. Use the unsmoothed pose of the mask,
 * including fingertips and feet, plus room for the head, clothing and soft rim. */
export function clipReach(ctx: CanvasRenderingContext2D, rect: Rect, person: TrackedPerson | null): void {
  if (!person) return
  let left = 1, right = 0
  for (const p of person.rawLandmarks ?? person.landmarks) {
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
  }
  const margin = rect.height * 0.13
  ctx.beginPath()
  ctx.rect(rect.x + left * rect.width - margin, rect.y - margin, (right - left) * rect.width + 2 * margin, rect.height + 2 * margin)
  ctx.clip()
}
