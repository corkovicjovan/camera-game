import { drawSilhouette, type BodyLayers } from './body'
import { MadeCache } from './tint'

const silhouettes = new MadeCache()

/** Loaded only by the games that separate two kids. Match by tracker id, not detection
 * order or left/right position. Null keeps the game's old clip without both masks. */
export function playerLayers(layers: BodyLayers, slot: number): BodyLayers | null {
  const { frame, maskAtlas, bodyCanvas, glowCanvas, revision } = layers
  if (!maskAtlas || frame?.maskIds?.length !== 2) return null
  const players = frame.players ?? frame.people
  const id = players[slot]?.id
  const other = players[1 - slot]?.id
  if (id === undefined || other === undefined || id === other || !frame.maskIds.includes(other)) return null
  const index = frame.maskIds.indexOf(id)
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
