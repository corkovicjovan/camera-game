import type { Landmark } from './PoseDetector'

/*
 * Keeps each person's (or hand's) identity from frame to frame and smooths their points.
 *
 * Identity: each new frame's people are matched to the people of the last frame by
 * torso position (moved on by their speed) and torso size, so two kids who cross keep
 * their own smoothing and jump state. A person the model misses for a moment is held
 * for HOLD_MS, so games do not lose a player for one bad frame. Hands use the same code
 * with their own shape: matched by palm position and size (see HAND_SHAPE).
 *
 * Smoothing: a One Euro filter per point. It smooths hard when a point is still (no
 * shake) and lets go when it moves fast (little lag). Points the model is not sure
 * about (low visibility) are smoothed even harder, so they drift instead of jumping.
 */

// Landmark indices (same as LM in PoseDetector; repeated here to keep this file free of
// runtime imports from it)
const L_SHOULDER = 11
const R_SHOULDER = 12
const L_HIP = 23
const R_HIP = 24

/** One Euro tuning, in normalized frame units per second. */
// MediaPipe already smooths a little in video mode, so this filter is light: on test
// clips it cuts the shake of still points by about 15% and trails moving points by
// about 13 ms (less than half a camera frame).
const MIN_CUTOFF = 1.0 // Hz; lower = less shake when still, more lag
const BETA = 30 // how fast the cutoff opens up with speed
const D_CUTOFF = 1.0 // Hz, for the speed estimate
/** Visibility below which a point starts to be held. */
const SURE = 0.6

/** How much a torso (or palm) size difference counts against a match. */
const SIZE_WEIGHT = 1.5

interface Anchor {
  x: number
  y: number
  size: number
}

/** What is tracked: how many points, and the centre and size used to match detections. */
export interface TrackShape {
  count: number
  anchor(points: readonly Landmark[], out: Anchor): void
  /** A detection matches a track when its anchor is closer than this (frame widths). */
  matchMax: number
}

function alpha(cutoff: number, dt: number): number {
  return 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
}

/**
 * One Euro filter (Casiez et al. 2012) for one value: smooth when the value holds still,
 * quick when it moves. Cutoffs in Hz, `dt` in seconds.
 */
export class OneEuro {
  value = 0
  /** Speed estimate, units per second. */
  speed = 0
  private primed = false

  constructor(readonly minCutoff: number, readonly beta: number, readonly speedCutoff = 1) {}

  reset(): void {
    this.primed = false
  }

  /** Starts over at `value`, at rest. */
  prime(value: number): void {
    this.value = value
    this.speed = 0
    this.primed = true
  }

  /** One step; the cutoff opens up with the value's own speed. */
  filter(value: number, dt: number): number {
    if (!this.primed || dt <= 0) {
      this.prime(value)
      return value
    }
    this.track(value, dt)
    return this.smooth(value, dt, this.minCutoff + this.beta * Math.abs(this.speed))
  }

  /** First half of a step: updates the speed estimate with a new sample. */
  track(value: number, dt: number): void {
    this.speed += alpha(this.speedCutoff, dt) * ((value - this.value) / dt - this.speed)
  }

  /** Second half of a step: moves the value toward the sample, with this cutoff. */
  smooth(value: number, dt: number, cutoff: number): number {
    this.value += alpha(cutoff, dt) * (value - this.value)
    return this.value
  }
}

/** Torso centre and size of a set of points. */
function torso(points: readonly Landmark[], out: Anchor): void {
  const sx = (points[L_SHOULDER].x + points[R_SHOULDER].x) / 2
  const sy = (points[L_SHOULDER].y + points[R_SHOULDER].y) / 2
  const hx = (points[L_HIP].x + points[R_HIP].x) / 2
  const hy = (points[L_HIP].y + points[R_HIP].y) / 2
  out.x = (sx + hx) / 2
  out.y = (sy + hy) / 2
  out.size = Math.hypot(sx - hx, sy - hy)
}

/** A person: 33 pose points, matched by torso. */
export const BODY_SHAPE: TrackShape = { count: 33, anchor: torso, matchMax: 0.3 }

/** A hand: 21 points, matched by the palm (wrist, index, middle and pinky knuckles). */
export const HAND_SHAPE: TrackShape = {
  count: 21,
  anchor(points, out) {
    const w = points[0]
    const m = points[9]
    out.x = (w.x + points[5].x + m.x + points[17].x) / 4
    out.y = (w.y + points[5].y + m.y + points[17].y) / 4
    out.size = Math.hypot(w.x - m.x, w.y - m.y)
  },
  matchMax: 0.2
}

export class Track {
  /** Points the games get. */
  points: readonly Landmark[] = []
  /** Points as the model saw them last. */
  raw: readonly Landmark[] = []
  lastSeen = 0
  readonly anchor: Anchor = { x: 0, y: 0, size: 0 }
  private vx = 0
  private vy = 0
  /** One filter per point and axis: x, y, z. */
  private readonly filters: OneEuro[]
  private readonly visibility: Float64Array

  constructor(
    readonly id: number,
    raw: readonly Landmark[],
    timestamp: number,
    readonly smooth: boolean,
    private readonly shape: TrackShape
  ) {
    this.filters = new Array(shape.count * 3)
    this.visibility = new Float64Array(shape.count)
    for (let i = 0; i < shape.count; i++) {
      const p = raw[i]
      for (let axis = 0; axis < 3; axis++) {
        const filter = this.filters[i * 3 + axis] = new OneEuro(MIN_CUTOFF, BETA, D_CUTOFF)
        filter.prime(axis === 0 ? p.x : axis === 1 ? p.y : p.z)
      }
      this.visibility[i] = p.visibility
    }
    this.points = this.raw = raw
    this.lastSeen = timestamp
    shape.anchor(raw, this.anchor)
  }

  /** How badly a detection fits this track; Infinity when it cannot be this person. */
  cost(detection: Anchor, timestamp: number): number {
    const dt = Math.min(0.2, (timestamp - this.lastSeen) / 1000)
    const distance = Math.hypot(this.anchor.x + this.vx * dt - detection.x, this.anchor.y + this.vy * dt - detection.y)
    const cost = distance + Math.abs(this.anchor.size - detection.size) * SIZE_WEIGHT
    return distance < this.shape.matchMax ? cost : Infinity
  }

  update(raw: readonly Landmark[], timestamp: number): void {
    const dt = Math.max(1e-3, (timestamp - this.lastSeen) / 1000)
    const x = this.anchor.x
    const y = this.anchor.y
    this.shape.anchor(raw, this.anchor)
    // Anchor speed, lightly smoothed, for matching the next frame
    const k = Math.min(1, dt * 15)
    this.vx += ((this.anchor.x - x) / dt - this.vx) * k
    this.vy += ((this.anchor.y - y) / dt - this.vy) * k
    this.lastSeen = timestamp
    this.raw = raw
    this.points = this.smooth ? this.filter(raw, dt) : raw
  }

  private filter(raw: readonly Landmark[], dt: number): Landmark[] {
    const f = this.filters
    const count = this.shape.count
    const out: Landmark[] = new Array(count)
    for (let i = 0; i < count; i++) {
      const p = raw[i]
      const fx = f[i * 3]
      const fy = f[i * 3 + 1]
      const fz = f[i * 3 + 2]
      fx.track(p.x, dt)
      fy.track(p.y, dt)
      fz.track(p.z, dt)
      // One cutoff for all three axes, from the point's speed on screen
      const sure = Math.min(1, Math.max(0.05, p.visibility / SURE))
      const cutoff = (MIN_CUTOFF + BETA * Math.hypot(fx.speed, fy.speed)) * sure
      this.visibility[i] += 0.5 * (p.visibility - this.visibility[i])
      out[i] = { x: fx.smooth(p.x, dt, cutoff), y: fy.smooth(p.y, dt, cutoff), z: fz.smooth(p.z, dt, cutoff), visibility: this.visibility[i] }
    }
    return out
  }
}

export class Tracker {
  /** Live tracks, in no particular order. */
  readonly tracks: Track[] = []
  /** Tracks updated by the last frame; the others are being held. */
  readonly seen = new Set<Track>()
  private nextId = 1
  private readonly detection: Anchor = { x: 0, y: 0, size: 0 }

  constructor(
    private readonly smooth: boolean,
    private readonly holdMs: number,
    private readonly shape: TrackShape = BODY_SHAPE
  ) {}

  update(people: readonly (readonly Landmark[])[], timestamp: number): void {
    this.seen.clear()
    // Greedy matching by lowest cost; good enough for the few people or hands we track
    const pairs: { cost: number; track: Track; person: number }[] = []
    for (let p = 0; p < people.length; p++) {
      this.shape.anchor(people[p], this.detection)
      for (const track of this.tracks) {
        const cost = track.cost(this.detection, timestamp)
        if (cost < Infinity) pairs.push({ cost, track, person: p })
      }
    }
    pairs.sort((a, b) => a.cost - b.cost)
    const used = new Set<number>()
    for (const { track, person } of pairs) {
      if (this.seen.has(track) || used.has(person)) continue
      track.update(people[person], timestamp)
      this.seen.add(track)
      used.add(person)
    }
    for (let p = 0; p < people.length; p++) {
      if (used.has(p)) continue
      const track = new Track(this.nextId++, people[p], timestamp, this.smooth, this.shape)
      this.tracks.push(track)
      this.seen.add(track)
    }
    // Forget people not seen for a while
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      if (timestamp - this.tracks[i].lastSeen > this.holdMs) this.tracks.splice(i, 1)
    }
  }
}
