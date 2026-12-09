import type { Landmark } from './PoseDetector'

/*
 * Keeps each person's identity from frame to frame and smooths their points.
 *
 * Identity: each new frame's people are matched to the people of the last frame by
 * torso position (moved on by their speed) and torso size, so two kids who cross keep
 * their own smoothing and jump state. A person the model misses for a moment is held
 * for HOLD_MS, so games do not lose a player for one bad frame.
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

const COUNT = 33

/** One Euro tuning, in normalized frame units per second. */
// MediaPipe already smooths a little in video mode, so this filter is light: on test
// clips it cuts the shake of still points by about 15% and trails moving points by
// about 13 ms (less than half a camera frame).
const MIN_CUTOFF = 1.0 // Hz; lower = less shake when still, more lag
const BETA = 30 // how fast the cutoff opens up with speed
const D_CUTOFF = 1.0 // Hz, for the speed estimate
/** Visibility below which a point starts to be held. */
const SURE = 0.6

/** A detection matches a track when the torso is closer than this (frame widths). */
const MATCH_MAX = 0.3
/** How much a torso size difference counts against a match. */
const SIZE_WEIGHT = 1.5

function alpha(cutoff: number, dt: number): number {
  return 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
}

/** Torso centre and size of a set of points. */
function torso(points: readonly Landmark[], out: { x: number; y: number; size: number }): void {
  const sx = (points[L_SHOULDER].x + points[R_SHOULDER].x) / 2
  const sy = (points[L_SHOULDER].y + points[R_SHOULDER].y) / 2
  const hx = (points[L_HIP].x + points[R_HIP].x) / 2
  const hy = (points[L_HIP].y + points[R_HIP].y) / 2
  out.x = (sx + hx) / 2
  out.y = (sy + hy) / 2
  out.size = Math.hypot(sx - hx, sy - hy)
}

export class Track {
  /** Points the games get. */
  points: readonly Landmark[] = []
  /** Points as the model saw them last. */
  raw: readonly Landmark[] = []
  lastSeen = 0
  readonly torso = { x: 0, y: 0, size: 0 }
  private vx = 0
  private vy = 0
  // Per point: x, y, z, then speed estimates dx, dy, dz
  private readonly state = new Float64Array(COUNT * 6)
  private readonly visibility = new Float64Array(COUNT)

  constructor(readonly id: number, raw: readonly Landmark[], timestamp: number, readonly smooth: boolean) {
    for (let i = 0; i < COUNT; i++) {
      const p = raw[i]
      this.state[i * 6] = p.x
      this.state[i * 6 + 1] = p.y
      this.state[i * 6 + 2] = p.z
      this.visibility[i] = p.visibility
    }
    this.points = this.raw = raw
    this.lastSeen = timestamp
    torso(raw, this.torso)
  }

  /** How badly a detection fits this track; Infinity when it cannot be this person. */
  cost(detection: { x: number; y: number; size: number }, timestamp: number): number {
    const dt = Math.min(0.2, (timestamp - this.lastSeen) / 1000)
    const distance = Math.hypot(this.torso.x + this.vx * dt - detection.x, this.torso.y + this.vy * dt - detection.y)
    const cost = distance + Math.abs(this.torso.size - detection.size) * SIZE_WEIGHT
    return distance < MATCH_MAX ? cost : Infinity
  }

  update(raw: readonly Landmark[], timestamp: number): void {
    const dt = Math.max(1e-3, (timestamp - this.lastSeen) / 1000)
    const x = this.torso.x
    const y = this.torso.y
    torso(raw, this.torso)
    // Torso speed, lightly smoothed, for matching the next frame
    const k = Math.min(1, dt * 15)
    this.vx += ((this.torso.x - x) / dt - this.vx) * k
    this.vy += ((this.torso.y - y) / dt - this.vy) * k
    this.lastSeen = timestamp
    this.raw = raw
    this.points = this.smooth ? this.filter(raw, dt) : raw
  }

  private filter(raw: readonly Landmark[], dt: number): Landmark[] {
    const s = this.state
    const ad = alpha(D_CUTOFF, dt)
    const out: Landmark[] = new Array(COUNT)
    for (let i = 0; i < COUNT; i++) {
      const p = raw[i]
      const o = i * 6
      s[o + 3] += ad * ((p.x - s[o]) / dt - s[o + 3])
      s[o + 4] += ad * ((p.y - s[o + 1]) / dt - s[o + 4])
      s[o + 5] += ad * ((p.z - s[o + 2]) / dt - s[o + 5])
      const speed = Math.hypot(s[o + 3], s[o + 4])
      const sure = Math.min(1, Math.max(0.05, p.visibility / SURE))
      const a = alpha((MIN_CUTOFF + BETA * speed) * sure, dt)
      s[o] += a * (p.x - s[o])
      s[o + 1] += a * (p.y - s[o + 1])
      s[o + 2] += a * (p.z - s[o + 2])
      this.visibility[i] += 0.5 * (p.visibility - this.visibility[i])
      out[i] = { x: s[o], y: s[o + 1], z: s[o + 2], visibility: this.visibility[i] }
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
  private readonly detection = { x: 0, y: 0, size: 0 }

  constructor(private readonly smooth: boolean, private readonly holdMs: number) {}

  update(people: readonly (readonly Landmark[])[], timestamp: number): void {
    this.seen.clear()
    // Greedy matching by lowest cost; optimal for the one or two people we track
    const pairs: { cost: number; track: Track; person: number }[] = []
    for (let p = 0; p < people.length; p++) {
      torso(people[p], this.detection)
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
      const track = new Track(this.nextId++, people[p], timestamp, this.smooth)
      this.tracks.push(track)
      this.seen.add(track)
    }
    // Forget people not seen for a while
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      if (timestamp - this.tracks[i].lastSeen > this.holdMs) this.tracks.splice(i, 1)
    }
  }
}
