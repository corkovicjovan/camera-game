import { artImage } from '../../game/art'
import { LM, MIN_VISIBILITY, type Landmark } from '../../pose/PoseDetector'
import type { Costume } from '../../renderer/avatar'
import type { TextKey } from './text'

/*
 * What the runner can wear: one costume (the pictures in public/art/costumes, the same that the
 * Avatar mode robot wears) and one glow color. Both are bought with coins in the runner shop.
 */

export type Hat = Exclude<Costume, 'none'>
export type GlowId = 'white' | 'gold' | 'pink' | 'mint' | 'purple' | 'sky'

export interface ShopItem {
  /** Saved in the list of things the player owns. */
  readonly id: string
  /** Key of its name in text.ts. */
  readonly label: TextKey
  readonly price: number
  /** A costume picture (public/art/costumes) or a glow color. */
  readonly costume?: Hat
  readonly glow?: GlowId
}

/** The halo color of each glow. White is free and is the default. */
export const GLOWS: Record<GlowId, string> = {
  white: 'rgba(255, 255, 255, 0.9)',
  gold: 'rgba(255, 201, 60, 0.95)',
  pink: 'rgba(255, 93, 143, 0.95)',
  mint: 'rgba(61, 190, 122, 0.95)',
  purple: 'rgba(181, 123, 255, 0.95)',
  sky: 'rgba(94, 200, 242, 0.95)'
}

/** In shop order. */
export const SHOP: readonly ShopItem[] = [
  { id: 'cat-ears', label: 'item.catEars', price: 150, costume: 'cat-ears' },
  { id: 'cape', label: 'item.cape', price: 250, costume: 'cape' },
  { id: 'crown', label: 'item.crown', price: 350, costume: 'crown' },
  { id: 'helmet', label: 'item.helmet', price: 500, costume: 'helmet' },
  { id: 'glow-gold', label: 'item.goldGlow', price: 60, glow: 'gold' },
  { id: 'glow-pink', label: 'item.pinkGlow', price: 60, glow: 'pink' },
  { id: 'glow-mint', label: 'item.mintGlow', price: 60, glow: 'mint' },
  { id: 'glow-purple', label: 'item.purpleGlow', price: 60, glow: 'purple' },
  { id: 'glow-sky', label: 'item.skyGlow', price: 60, glow: 'sky' }
]

/** Glow items have no costume, so `undefined` must not count as a hat. */
export function isHat(value: unknown): value is Hat {
  return typeof value === 'string' && SHOP.some((item) => item.costume === value)
}

export function isGlow(value: unknown): value is GlowId {
  return typeof value === 'string' && value in GLOWS
}

export function costumePath(hat: Hat): string {
  return `costumes/${hat}.webp`
}

/**
 * Where a costume sits on a real body (Camera and Shadow mode). `pivot` is the point of the
 * 512 x 512 picture that goes on `at`. Hats: `at` and `size` are in head widths, from the nose.
 * Cape: in shoulder widths, from the middle of the shoulders. `size` is the picture width.
 * `behind`: drawn before the player, so the head or body covers its middle.
 */
const FIT: Record<Hat, { on: 'head' | 'shoulders'; behind: boolean; pivot: readonly [number, number]; at: readonly [number, number]; size: number }> = {
  crown: { on: 'head', behind: false, pivot: [256, 430], at: [0, -0.62], size: 1.3 },
  'cat-ears': { on: 'head', behind: true, pivot: [256, 140], at: [0, -0.8], size: 1.65 },
  helmet: { on: 'head', behind: true, pivot: [256, 270], at: [0, 0.05], size: 2 },
  cape: { on: 'shoulders', behind: true, pivot: [256, 96], at: [0, -0.12], size: 2.3 }
}
const PICTURE = 512
/** Head width from the ear distance, and from the shoulder width when the ears are not seen. */
const HEAD_PER_EARS = 1.2
const HEAD_PER_SHOULDERS = 0.45

/**
 * Draws a costume on a player from the pose points, for Camera and Shadow mode. `points` are
 * the mirrored, normalized pose points (as the player is drawn); a point (x, y) is at
 * (originX + x * width, originY + y * height) on the canvas. `behind` picks the costumes that go
 * behind the player (call before drawing the player) or in front (after).
 */
export function drawCostumeOnBody(
  ctx: CanvasRenderingContext2D, hat: Hat, points: readonly Landmark[], behind: boolean,
  originX: number, originY: number, width: number, height: number
): void {
  const fit = FIT[hat]
  if (fit.behind !== behind) return
  const img = artImage(costumePath(hat))
  if (!img) return
  const X = (i: number) => originX + points[i].x * width
  const Y = (i: number) => originY + points[i].y * height
  const ls = LM.leftShoulder
  const rs = LM.rightShoulder
  if (points[ls].visibility < MIN_VISIBILITY || points[rs].visibility < MIN_VISIBILITY) return
  const shoulders = Math.hypot(X(rs) - X(ls), Y(rs) - Y(ls))
  if (shoulders < 2) return

  let x: number
  let y: number
  let unit: number
  let angle: number
  if (fit.on === 'shoulders') {
    x = (X(ls) + X(rs)) / 2
    y = (Y(ls) + Y(rs)) / 2
    unit = shoulders
    angle = Math.atan2(Y(rs) - Y(ls), X(rs) - X(ls))
  } else {
    if (points[LM.nose].visibility < MIN_VISIBILITY) return
    x = X(LM.nose)
    y = Y(LM.nose)
    const le = LM.leftEar
    const re = LM.rightEar
    if (points[le].visibility >= MIN_VISIBILITY && points[re].visibility >= MIN_VISIBILITY) {
      unit = Math.hypot(X(re) - X(le), Y(re) - Y(le)) * HEAD_PER_EARS
      angle = Math.atan2(Y(re) - Y(le), X(re) - X(le))
    } else {
      unit = shoulders * HEAD_PER_SHOULDERS
      angle = Math.atan2(Y(rs) - Y(ls), X(rs) - X(ls))
    }
    // A side view gives a short ear line: never let the hat shrink below a third of the shoulders
    unit = Math.max(unit, shoulders * 0.3)
  }
  // The mirrored points can give the ear line pointing left; a hat stays upright either way
  if (angle > Math.PI / 2) angle -= Math.PI
  else if (angle < -Math.PI / 2) angle += Math.PI

  const scale = (fit.size * unit) / PICTURE
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(Math.max(-0.6, Math.min(0.6, angle)))
  ctx.translate(fit.at[0] * unit, fit.at[1] * unit)
  ctx.scale(scale, scale)
  ctx.drawImage(img, -fit.pivot[0], -fit.pivot[1], PICTURE, PICTURE)
  ctx.restore()
}
