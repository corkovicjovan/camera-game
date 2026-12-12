import type { ViewPoint } from '../pose/objects'
import { LM, MIN_VISIBILITY, type Landmark } from '../pose/PoseDetector'

/*
 * Toy Hero (src/modes/toyhero): where the toy is, from the pose, and the mask of the toy cut
 * (src/segmentation/ToySegmenter). No DOM and no model here, so `node --test` can test it
 * (scripts/toy.test.mjs).
 */

/**
 * Where to cut the toy. `point` is on the toy. `wrist` and `up` give the wrist line: the line
 * through the wrist, across the forearm. The cut keeps the part of the mask on the toy side
 * of the line, so the hand and the arm that hold the toy go away (`trimHand`).
 */
export interface ToyAim {
  point: ViewPoint
  /** Null: no wrist line, nothing is trimmed (a grown-up tapped the toy). */
  wrist: ViewPoint | null
  /**
   * Unit direction from the wrist to the toy, in units of the view height on both axes
   * (x times the aspect), so that a turn of 45 degrees is 45 degrees on the screen.
   */
  up: ViewPoint
}

/** A wrist counts as raised this many shoulder widths above the higher shoulder. */
const RAISE = 0.5
/**
 * The cut point is this many shoulder widths past the wrist: just above the knuckles, so it
 * lands on a small toy in the hand too, not on the wall behind it.
 */
const ABOVE = 0.45
/** Two raised wrists closer than this many shoulder widths hold one toy together. */
const TOGETHER = 1.5
/** Shoulders closer than this (view heights) are too far away or seen from the side. */
const MIN_SHOULDERS = 0.04
/** The cut point must be this far inside the view. */
const EDGE = 0.02

/**
 * The point just above the raised hand that holds the toy, from the pose points of one person.
 * Null when no hand is up high (above the shoulders), when the shoulders are not in view,
 * or when the point would be outside the view. With both hands up and close together, the
 * point is above the middle of the two hands. `aspect` is the view width / height.
 */
export function toyAim(landmarks: readonly Landmark[], aspect: number): ToyAim | null {
  const seen = (i: number): boolean => (landmarks[i]?.visibility ?? 0) >= MIN_VISIBILITY
  const at = (i: number): ViewPoint => ({ x: landmarks[i].x * aspect, y: landmarks[i].y })
  if (!seen(LM.leftShoulder) || !seen(LM.rightShoulder)) return null
  const ls = at(LM.leftShoulder)
  const rs = at(LM.rightShoulder)
  const width = Math.hypot(ls.x - rs.x, ls.y - rs.y)
  if (width < MIN_SHOULDERS) return null
  const top = Math.min(ls.y, rs.y) - RAISE * width

  const hands: { wrist: ViewPoint; up: ViewPoint }[] = []
  for (const [w, e] of [[LM.leftWrist, LM.leftElbow], [LM.rightWrist, LM.rightElbow]]) {
    if (!seen(w)) continue
    const wrist = at(w)
    if (wrist.y >= top) continue
    // Along the forearm, pulled toward straight up: a toy held up stands above the fist
    const elbow = seen(e) ? at(e) : null
    const arm = elbow ? unit(wrist.x - elbow.x, wrist.y - elbow.y) : { x: 0, y: -1 }
    hands.push({ wrist, up: unit(arm.x, arm.y - 1) })
  }
  if (hands.length === 0) return null

  let hand = hands[0]
  if (hands.length === 2) {
    const [a, b] = hands
    hand = Math.hypot(a.wrist.x - b.wrist.x, a.wrist.y - b.wrist.y) < TOGETHER * width
      ? { wrist: { x: (a.wrist.x + b.wrist.x) / 2, y: (a.wrist.y + b.wrist.y) / 2 }, up: unit(a.up.x + b.up.x, a.up.y + b.up.y) }
      : a.wrist.y < b.wrist.y ? a : b
  }
  const point = { x: (hand.wrist.x + hand.up.x * ABOVE * width) / aspect, y: hand.wrist.y + hand.up.y * ABOVE * width }
  if (point.x < EDGE || point.x > 1 - EDGE || point.y < EDGE || point.y > 1 - EDGE) return null
  return { point, wrist: { x: hand.wrist.x / aspect, y: hand.wrist.y }, up: hand.up }
}

function unit(x: number, y: number): ViewPoint {
  const length = Math.hypot(x, y)
  return length > 1e-6 ? { x: x / length, y: y / length } : { x: 0, y: -1 }
}

/** A line in the pixels of a mask: through (x, y); (dx, dy) is the unit normal to the side that stays. */
export interface MaskLine {
  x: number
  y: number
  dx: number
  dy: number
}

/**
 * The wrist line of `aim` in the pixels of a `width` x `height` mask of the view. The mask is
 * not mirrored (the camera picture), so x turns around. Null without a wrist.
 */
export function wristLine(aim: ToyAim, width: number, height: number, aspect: number): MaskLine | null {
  if (!aim.wrist) return null
  // `up` is in view heights on both axes: to normalized x, then to pixels of this mask
  const dir = unit((-aim.up.x / aspect) * width, aim.up.y * height)
  return { x: (1 - aim.wrist.x) * width, y: aim.wrist.y * height, dx: dir.x, dy: dir.y }
}

/** Confidence under this is not the toy; over `SURE` it is. Between them the edge is soft. */
const UNSURE = 0.3
const SURE = 0.6

/** The confidence mask of the model (0-1 per pixel) as the alpha of the cut-out, 0-255. */
export function maskAlpha(confidence: Float32Array): Uint8ClampedArray {
  const alpha = new Uint8ClampedArray(confidence.length)
  const scale = 255 / (SURE - UNSURE)
  for (let i = 0; i < confidence.length; i++) alpha[i] = (confidence[i] - UNSURE) * scale
  return alpha
}

/** A pixel with at least this alpha is part of the toy, for the counts and the box. */
const SOLID = 128
/** The trim keeps at least this part of the toy, else the line was wrong and nothing is trimmed. */
const MIN_KEEP = 0.3
/** The cut edge at the wrist line fades over this many pixels. */
const FEATHER = 3

/**
 * Trims the hand and the arm off the toy: clears the alpha on the far side of the wrist line,
 * with a soft edge. When less than MIN_KEEP of the toy would stay (the toy hangs below the
 * hand, or the pose was wrong), the mask stays as it was. True when it trimmed.
 */
export function trimHand(alpha: Uint8ClampedArray, width: number, height: number, line: MaskLine): boolean {
  let total = 0
  let kept = 0
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (alpha[i] < SOLID) continue
      total++
      if ((x + 0.5 - line.x) * line.dx + (y + 0.5 - line.y) * line.dy > 0) kept++
    }
  }
  if (total === 0 || kept === total || kept < total * MIN_KEEP) return false
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const side = (x + 0.5 - line.x) * line.dx + (y + 0.5 - line.y) * line.dy
      if (side < FEATHER) alpha[i] = side <= 0 ? 0 : alpha[i] * (side / FEATHER)
    }
  }
  return true
}

/** The box around the solid part of a mask, in its pixels, with the count of solid pixels. */
export interface MaskBox {
  x: number
  y: number
  width: number
  height: number
  area: number
}

/** The box around the solid pixels; null when the mask has none. */
export function maskBox(alpha: Uint8ClampedArray, width: number, height: number): MaskBox | null {
  let left = width
  let right = -1
  let top = height
  let bottom = -1
  let area = 0
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (alpha[i] < SOLID) continue
      area++
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      bottom = y
    }
  }
  return area === 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1, area }
}

/**
 * A toy covers at least this part of the view: less is a speck, not a toy. At most MAX_TOY:
 * more is the room or the kid, not a toy held up.
 */
const MIN_TOY = 0.002
const MAX_TOY = 0.4

/** True when a cut of `area` solid pixels in a `width` x `height` mask looks like a toy. */
export function toySized(area: number, width: number, height: number): boolean {
  const part = area / (width * height)
  return part >= MIN_TOY && part <= MAX_TOY
}
