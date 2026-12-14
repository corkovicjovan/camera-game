/*
 * Helpers for the glow pictures of the players (renderer/body, renderer/player and
 * renderer/avatar): a glow color without its alpha, so a glow that pulses in alpha (Beat
 * Blocks) keeps one tinted picture, and a small cache of pictures made from the players'
 * layers, so a display frame (60 a second) does not make again what the last camera frame
 * (30 a second) already made. No DOM at import time, so `node --test` can test it.
 */

/** A glow color split into the opaque color to tint with and the alpha to draw the tint with. */
export interface SplitColor {
  readonly rgb: string
  readonly alpha: number
}

const RGBA = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/
/** Colors split so far; a pulsing glow makes a new string every frame, so the list starts again when full. */
const split = new Map<string, SplitColor>()
const MAX_SPLIT = 64

/**
 * `rgba(r, g, b, a)` → `rgb(r, g, b)` and `a`. Tinting with the opaque color and drawing the
 * tint at alpha `a` gives the same pixels as tinting with the rgba color. Other colors keep alpha 1.
 */
export function splitAlpha(color: string): SplitColor {
  let result = split.get(color)
  if (result) return result
  const m = RGBA.exec(color)
  result = m ? { rgb: `rgb(${m[1]}, ${m[2]}, ${m[3]})`, alpha: Math.max(0, Math.min(1, Number(m[4]))) } : { rgb: color, alpha: 1 }
  if (split.size >= MAX_SPLIT) split.clear()
  split.set(color, result)
  return result
}

/**
 * One picture made from a source canvas: it stays valid while the source has the same
 * revision (BodyLayers.revision) and the same color and numbers (alphas) were asked for.
 */
export interface Made {
  readonly canvas: HTMLCanvasElement
  readonly ctx: CanvasRenderingContext2D
  /** True when `take` gave it for a new key: draw it, then use it. */
  stale: boolean
}

interface Slot extends Made {
  source: object | null
  revision: number
  color: string
  a: number
  b: number
  used: number
}

/**
 * A few made pictures of one kind, the least recently used one reused (repainted in place,
 * never a new canvas) for a new key. Two slots: a game draws the players at most twice in a
 * frame (two players in their own colors; Freeze: everyone, then who moved in red).
 */
export class MadeCache {
  private readonly slots: Slot[] = []
  private clock = 0

  constructor(private readonly size = 2) {}

  take(source: object, revision: number, color: string, a = 0, b = 0): Made {
    this.clock++
    let slot = this.slots.find((s) => s.source === source && s.revision === revision && s.color === color && s.a === a && s.b === b)
    if (slot) {
      slot.stale = false
    } else {
      slot = this.slots.length < this.size ? this.add() : this.slots.reduce((old, s) => (s.used < old.used ? s : old))
      Object.assign(slot, { source, revision, color, a, b, stale: true })
    }
    slot.used = this.clock
    return slot
  }

  private add(): Slot {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get 2D context')
    const slot: Slot = { canvas, ctx, stale: true, source: null, revision: -1, color: '', a: 0, b: 0, used: 0 }
    this.slots.push(slot)
    return slot
  }
}
