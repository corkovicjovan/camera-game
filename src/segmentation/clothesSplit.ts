import { LM } from '../pose/PoseDetector'
import type { ShirtPaint } from './clothes'
import { maskSize } from './maskPixels'

/**
 * The Selfie Multiclass model gives one mask for the whole picture: per pixel, one of its six
 * classes. The pose model gives one mask per person. Together they give the clothes of each
 * person (`splitClothes`). No DOM, so the worker and the main thread both run it.
 */

/** The classes of the Selfie Multiclass model, in the order of the values of its category mask. */
export const SELFIE_CLASSES = ['background', 'hair', 'body-skin', 'face-skin', 'clothes', 'others'] as const
/** The category value of clothes. */
export const CLOTHES = 4

/** A pose mask above this confidence is the person. */
const PERSON = 0.5

/** The clothes of the people in one picture, at most 256 pixels wide (maskPixels). */
export interface ClothesMap {
  readonly width: number
  readonly height: number
  /** Per pixel, row by row: 0 no clothes (or clothes of nobody), k + 1 the clothes of the person of pose mask k. */
  readonly owner: Uint8Array
  /**
   * The middle of the clothes of pose mask k at [2k] and [2k + 1]: x and y in 0-1 of the
   * picture (not mirrored), NaN when that person has no clothes in the picture.
   */
  readonly centers: Float32Array
}

/** A copied category mask of the Selfie Multiclass model (segmentation/ClothesSegmenter). */
export interface CategoryMask {
  readonly width: number
  readonly height: number
  readonly values: Uint8Array | Uint8ClampedArray
}

/**
 * The clothes of each person: a pixel is the clothes of person k when the category mask says
 * clothes there and pose mask k is the surest person there. Clothes on nobody (a jacket on a
 * chair) stay unpainted. `people` are the pose masks (`width` x `height`, confidence 0-1), in
 * the order of the pose model; the category mask may have another size.
 */
export function splitClothes(
  category: CategoryMask, people: readonly Float32Array[], width: number, height: number
): ClothesMap {
  const size = maskSize(width, height)
  const owner = new Uint8Array(size.width * size.height)
  const count = Math.min(people.length, 255)
  const sums = new Float64Array(count * 3)
  const { values, width: cw, height: ch } = category
  let i = 0
  for (let oy = 0; oy < size.height; oy++) {
    const y = oy * size.step
    const row = y * width
    const categoryRow = Math.min(ch - 1, Math.floor(((y + 0.5) * ch) / height)) * cw
    for (let ox = 0; ox < size.width; ox++, i++) {
      const x = ox * size.step
      if (values[categoryRow + Math.min(cw - 1, Math.floor(((x + 0.5) * cw) / width))] !== CLOTHES) continue
      let best = PERSON
      let k = -1
      for (let m = 0; m < count; m++) {
        const confidence = people[m][row + x]
        if (confidence > best) {
          best = confidence
          k = m
        }
      }
      if (k < 0) continue
      owner[i] = k + 1
      sums[k * 3] += ox
      sums[k * 3 + 1] += oy
      sums[k * 3 + 2]++
    }
  }
  const centers = new Float32Array(people.length * 2).fill(NaN)
  for (let k = 0; k < count; k++) {
    const n = sums[k * 3 + 2]
    if (n === 0) continue
    centers[k * 2] = (sums[k * 3] / n + 0.5) / size.width
    centers[k * 2 + 1] = (sums[k * 3 + 1] / n + 0.5) / size.height
  }
  return { width: size.width, height: size.height, owner, centers }
}

/** A person of the pose frame for `ownerIds`: the tracker id and the points (mirrored, like the games get them). */
export interface PersonPoints {
  readonly id?: number
  readonly landmarks: readonly { readonly x: number; readonly y: number }[]
}

const TORSO = [LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip]

/**
 * The tracker id of the person of each pose mask, by the middle of their clothes: the nearest
 * torso of the same frame, each person once. -1 for a mask without clothes or without a
 * person. The masks come in the order of the pose model, the people sorted left to right, so
 * the order alone does not tell.
 */
export function ownerIds(map: ClothesMap, people: readonly PersonPoints[]): number[] {
  const masks = map.centers.length / 2
  const ids = new Array<number>(masks).fill(-1)
  const pairs: { k: number; p: number; distance: number }[] = []
  for (let p = 0; p < people.length; p++) {
    const lm = people[p].landmarks
    // The points are mirrored (x = 0 is the left of the screen), the map is not
    let x = 0
    let y = 0
    for (const i of TORSO) {
      x += 1 - lm[i].x
      y += lm[i].y
    }
    x /= TORSO.length
    y /= TORSO.length
    for (let k = 0; k < masks; k++) {
      const cx = map.centers[k * 2]
      if (Number.isNaN(cx)) continue
      pairs.push({ k, p, distance: Math.hypot(cx - x, map.centers[k * 2 + 1] - y) })
    }
  }
  pairs.sort((a, b) => a.distance - b.distance)
  const masksDone = new Set<number>()
  const peopleDone = new Set<number>()
  for (const { k, p } of pairs) {
    if (masksDone.has(k) || peopleDone.has(p)) continue
    masksDone.add(k)
    peopleDone.add(p)
    ids[k] = people[p].id ?? -1
  }
  return ids
}

/** `ownerPaint`: the clothes of this pose mask get the fill of "Paint my shirt". */
export const FILL = 1

/**
 * What the clothes of each pose mask get, from the tracker ids of `ownerIds`: 0 nothing,
 * FILL the fill of "Paint my shirt", else the team color as an RGBA pixel word (`packColor`).
 * A team color wins over the fill; a person who is no player gets the fill, if any.
 */
export function ownerPaint(ids: readonly number[], paint: ShirtPaint): number[] {
  return ids.map((id) => {
    const team = paint.team && id >= 0 ? paint.team(id) : null
    return team ? packColor(team) : paint.fill ? FILL : 0
  })
}

/**
 * Writes the paint of each clothes pixel: white into `fill` (the shape that the fill pattern
 * goes into), the team color into `team`. The other pixels (no clothes: skin, face, hair, the
 * room) stay 0, clear. `kinds` comes from `ownerPaint`; the buffers have the size of the map.
 */
export function writePaint(owner: Uint8Array, kinds: readonly number[], fill: Uint32Array | null, team: Uint32Array | null): void {
  fill?.fill(0)
  team?.fill(0)
  for (let i = 0; i < owner.length; i++) {
    const k = owner[i]
    if (k === 0) continue
    const kind = kinds[k - 1]
    if (kind === FILL) {
      if (fill) fill[i] = 0xffffffff
    } else if (kind !== 0 && team) {
      team[i] = kind
    }
  }
}

/** A CSS hex color (#RRGGBB) as a fully opaque RGBA pixel word of a little-endian device. */
export function packColor(hex: string): number {
  const value = parseInt(hex.slice(1, 7), 16)
  return (0xff000000 | ((value & 0xff) << 16) | (value & 0xff00) | ((value >> 16) & 0xff)) >>> 0
}
