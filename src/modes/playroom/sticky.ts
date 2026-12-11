import type { HitPoint } from '../../game/hitPoints'
import type { World } from './PlayroomState'

/*
 * Things that fall and land on the players: snowflakes and leaves. A falling bit that reaches
 * the silhouette sticks to the nearest body point and moves with it, and the next bits pile up
 * on it. A fast move of that body point shakes its bits off.
 */

export interface Bit {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  spin: number
  phase: number
  /** Look of the bit: a color or a shape, chosen by the scene. */
  look: number
  /** The body point it sits on, or null while it falls. */
  anchor: HitPoint | null
  ox: number
  oy: number
  /** It may not stick again before this time (ms), after a shake. */
  freeAt: number
  /** Lying on the floor. */
  resting: boolean
}

export function newBits(count: number): Bit[] {
  return Array.from({ length: count }, () => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, rot: 0, spin: 0, phase: 0, look: 0,
    anchor: null, ox: 0, oy: 0, freeAt: 0, resting: false
  }))
}

export interface StickOptions {
  /** A body point faster than this (share of World.unit per 60 Hz frame) shakes its bits off. */
  shake: number
  /** Most bits on the players at once. */
  maxStuck: number
  /** Bits overlap this much when they pile up (1: they just touch). */
  pile: number
}

/** A bit that lands must be this close to a body point (share of World.unit). */
const ANCHOR_REACH = 0.3
/** After a shake a bit falls freely this long. */
const FREE_MS = 700

/**
 * Moves the bits that sit on a body point with it, shakes off the ones on a fast point, and
 * sticks falling bits that touch the silhouette or a pile. The scene moves the falling bits
 * itself, before this call. Returns how many bits were shaken off.
 */
export function stickBits(bits: Bit[], world: World, now: number, options: StickOptions): number {
  let shaken = 0
  let stuck = 0
  const shake = options.shake * world.unit
  for (const b of bits) {
    if (!b.active || !b.anchor) continue
    const a = b.anchor
    if (!a.visible || Math.hypot(a.vx, a.vy) > shake) {
      if (a.visible) shaken++
      b.anchor = null
      b.vx = a.visible ? a.vx * 0.6 + (Math.random() - 0.5) * 3 : 0
      b.vy = a.visible ? a.vy * 0.6 - Math.random() * 2 : 0
      b.freeAt = now + FREE_MS
      continue
    }
    b.x = a.x + b.ox
    b.y = a.y + b.oy
    stuck++
  }

  if (world.points.length === 0) return shaken
  const reach = ANCHOR_REACH * world.unit
  for (const b of bits) {
    if (!b.active || b.anchor || b.resting || now < b.freeAt || stuck >= options.maxStuck || b.vy <= 0) continue
    let anchor: HitPoint | null = null
    // Only on top of a body: a bit that a moving body swallows from the side falls on through
    if (world.mask.solid(b.x, b.y + b.size * 0.4) && !world.mask.solid(b.x, b.y - b.size * 2)) {
      let best = reach * reach
      for (const pt of world.points) {
        const d = (pt.x - b.x) ** 2 + (pt.y - b.y) ** 2
        if (d < best) {
          best = d
          anchor = pt
        }
      }
    } else {
      // On top of a bit that already sits on someone: the pile grows
      for (const s of bits) {
        if (!s.active || !s.anchor) continue
        const touch = (b.size + s.size) * 0.5 * options.pile
        const dy = s.y - b.y
        if (dy > 0 && dy < touch && Math.abs(s.x - b.x) < touch) {
          anchor = s.anchor
          break
        }
      }
    }
    if (!anchor) continue
    b.anchor = anchor
    b.ox = b.x - anchor.x
    b.oy = b.y - anchor.y
    b.vx = b.vy = 0
    stuck++
  }
  return shaken
}
