import type { Rect } from '../../renderer/body'
import { BACK_RIGHT, type Viewport } from '../../renderer/canvas'

/** Screen space to keep clear, including the hair and a little room for motion. */
export interface Head {
  x: number
  radius: number
  top: number
  bottom: number
}

export function headBox(p: { head: { x: number; y: number }; torso: number }, rect: Rect): Head {
  const unit = p.torso * rect.height
  const top = rect.y + p.head.y * rect.height
  return { x: rect.x + p.head.x * rect.width, radius: unit * 0.45, top: top + unit * 0.1 - 4, bottom: top + unit }
}

/** Prefer a gap between kids over a similar gap near an edge. Never slide through a face. */
export function stageGap(heads: { x: number; radius: number }[], left: number, right: number) {
  const center = (left + right) / 2
  let best = { x: center, width: 0 }
  function consider(end: number) {
    const width = end - left
    const x = left + width / 2
    const central = Math.abs(x - center) < Math.abs(best.x - center) - 8
    if (width > best.width * (central ? 0.8 : 1.25)) best = { x, width }
  }
  for (const head of heads.sort((a, b) => a.x - b.x)) {
    consider(Math.min(right, head.x - head.radius))
    left = Math.max(left, head.x + head.radius)
  }
  consider(right)
  return best
}

/** A large first beat, then the top row beside Back. If a close face already fills that
 * row, use a gap beside it, or the first clear line below it on a crowded screen. */
export function callRow(view: Viewport, heads: Head[], elapsed: number, large: number, small: number, lines: number) {
  const narrow = view.width < 600
  const left = view.safe.left + (narrow ? 12 : BACK_RIGHT + 8)
  const right = view.width - view.safe.right - 12
  let top = view.safe.top + (narrow ? 70 : 4)
  const room = Math.min(...heads.map(head => head.top)) - top - 15
  const fit = Math.floor(room / lines)
  const size = Math.round(elapsed < 800 ? large : fit >= 22 ? Math.min(small, fit) : small)
  const h = size * lines + 15
  const high = heads.filter(head => head.top < top + h)
  const gap = stageGap(high, left, right)
  if (gap.width >= (right - left) * 0.7) return { ...gap, top, size }
  for (const head of heads.sort((a, b) => a.top - b.top)) {
    if (head.top < top + h) top = Math.max(top, head.bottom + 4)
  }
  return { x: view.width / 2, width: view.width - 32, top: Math.max(top, view.safe.top + 70), size }
}
