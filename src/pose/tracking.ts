import { colorDistance, SIGNATURE_SIZE, type ColorReader } from './appearance'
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
 * People are matched in stages, like ByteTrack (Zhang et al. 2022). Sure detections (the
 * torso points are clear) pick their tracks first; unsure ones (a kid half hidden behind
 * another) then get the tracks still open, so a hidden kid cannot take the track of the kid in
 * front. Then the people left over are compared with the lost tracks: people the model missed
 * for longer than the hold, kept for TrackShape.memoryMs, so a kid who was hidden for a second
 * comes back as the same person. An unsure detection on top of a person already seen in this
 * frame makes no new track: it is that person seen twice.
 *
 * Colors (pose/appearance): each person's track keeps the mean color of their shirt. When two
 * matches are about as good by position (TIE), or a lost track comes back, the colors decide;
 * a lost track does not take a person in a clearly different shirt. Two kids in the same shirt
 * are matched by position alone, as before.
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

/** A detection is sure when its torso points have at least this mean visibility; else unsure. */
const SURE_DETECTION = 0.5
/** An unsure detection this close (torso lengths) to a person seen in this frame is that person again. */
const GHOST = 0.15
/** Keep a lost person this long after the hold, to know them again when they come back. */
const LOST_MS = 2000
/** Match costs (frame widths) closer than this are a tie: the colors decide. */
const TIE = 0.08
/** Color distance (appearance.colorDistance) from which two shirts count as different. */
const COLOR_CAP = 0.1
/**
 * Cost per unit of color distance. A same shirt makes a match up to COLOR_WEIGHT * COLOR_CAP / 2
 * (0.04 frame widths) cheaper, a different one that much dearer: enough to break a tie, never
 * enough to beat a clearly better position.
 */
const COLOR_WEIGHT = 0.8
/** Each person's shirt color is read again this often, when they stand clear of the others. */
const COLOR_REFRESH_MS = 250
/** How much a new reading moves the kept color. */
const COLOR_BLEND = 0.3
/**
 * Two people closer than this (torso lengths, side to side) overlap: the torso area of the
 * one behind shows the shirt of the one in front.
 */
const OVERLAP = 0.35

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
  /** How sure the model is of a whole detection, 0-1; unset: always sure. */
  presence?(points: readonly Landmark[]): number
  /** Keep a lost track this long after the hold, to know it again; unset: forget at once. */
  memoryMs?: number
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

/** Mean visibility of the shoulders and hips. */
function torsoPresence(points: readonly Landmark[]): number {
  return (points[L_SHOULDER].visibility + points[R_SHOULDER].visibility + points[L_HIP].visibility + points[R_HIP].visibility) / 4
}

/** A person: 33 pose points, matched by torso. */
export const BODY_SHAPE: TrackShape = { count: 33, anchor: torso, matchMax: 0.3, presence: torsoPresence, memoryMs: LOST_MS }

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
  /** Shirt color signature (pose/appearance), valid once `colorKnown`. Memory only. */
  readonly color = new Float32Array(SIGNATURE_SIZE)
  colorKnown = false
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

  /** Blends a new reading of the shirt color into the kept one. */
  see(color: Float32Array): void {
    const k = this.colorKnown ? COLOR_BLEND : 1
    for (let i = 0; i < SIGNATURE_SIZE; i++) this.color[i] += k * (color[i] - this.color[i])
    this.colorKnown = true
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

/** A possible match: `place` is the cost by position and size, `cost` adds the colors. */
interface Pair {
  place: number
  cost: number
  track: Track
  person: number
}

/** Which detections a matching stage takes. */
type Stage = 'sure' | 'unsure' | 'any'

const NO_PEOPLE: readonly (readonly Landmark[])[] = []

export class Tracker {
  /** Live tracks, in no particular order. */
  readonly tracks: Track[] = []
  /** Tracks updated by the last frame; the others are being held. */
  readonly seen = new Set<Track>()
  /** Tracks past the hold: not given out, kept for TrackShape.memoryMs to know the person again. */
  private readonly lost: Track[] = []
  private nextId = 1
  private nextColorAt = 0
  // The current frame, during `update`: per detection its anchor, sure or not, its track,
  // and its color (colorState 0: not read yet, 1: read, -1: cannot be read)
  private people: readonly (readonly Landmark[])[] = NO_PEOPLE
  private read: ColorReader | null = null
  private readonly anchors: Anchor[] = []
  private readonly sure: boolean[] = []
  private readonly matched: (Track | null)[] = []
  private readonly colorState: number[] = []
  private readonly colors: Float32Array[] = []
  private readonly pairs: Pair[] = []
  private readonly pool: Pair[] = []

  constructor(
    private readonly smooth: boolean,
    private readonly holdMs: number,
    private readonly shape: TrackShape = BODY_SHAPE
  ) {}

  /** `read` gives the shirt colors of this frame's people; without it they are matched by position alone. */
  update(people: readonly (readonly Landmark[])[], timestamp: number, read: ColorReader | null = null): void {
    this.seen.clear()
    this.people = people
    this.read = read
    const n = people.length
    for (let p = 0; p < n; p++) {
      this.shape.anchor(people[p], this.anchors[p] ??= { x: 0, y: 0, size: 0 })
      this.sure[p] = !this.shape.presence || this.shape.presence(people[p]) >= SURE_DETECTION
      this.matched[p] = null
      this.colorState[p] = 0
    }
    // 1. Sure detections to the live tracks, 2. unsure ones to the live tracks still open,
    // 3. the rest to the lost tracks (people hidden for a moment who come back)
    this.match(this.tracks, 'sure', timestamp)
    this.match(this.tracks, 'unsure', timestamp)
    if (this.lost.length > 0) this.match(this.lost, 'any', timestamp)
    // New people: each sure detection left, and an unsure one away from the people seen now
    for (let p = 0; p < n; p++) {
      if (this.matched[p] || (!this.sure[p] && this.ghost(p))) continue
      const track = new Track(this.nextId++, people[p], timestamp, this.smooth, this.shape)
      this.tracks.push(track)
      this.seen.add(track)
      this.matched[p] = track
    }
    if (read && timestamp >= this.nextColorAt) this.readColors(timestamp)
    // People not seen for a while are lost, then forgotten
    const memory = this.shape.memoryMs ?? 0
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const track = this.tracks[i]
      if (timestamp - track.lastSeen <= this.holdMs) continue
      this.tracks.splice(i, 1)
      if (memory > 0) this.lost.push(track)
    }
    for (let i = this.lost.length - 1; i >= 0; i--) {
      if (timestamp - this.lost[i].lastSeen > this.holdMs + memory) this.lost.splice(i, 1)
    }
    this.people = NO_PEOPLE
    this.read = null
  }

  /** Forgets everybody, with their colors. */
  clear(): void {
    this.tracks.length = 0
    this.lost.length = 0
    this.seen.clear()
    this.nextColorAt = 0
  }

  /** Greedy matching by lowest cost, of the detections of `stage` to the open tracks of `tracks`. */
  private match(tracks: Track[], stage: Stage, timestamp: number): void {
    const lost = tracks === this.lost
    const pairs = this.pairs
    pairs.length = 0
    for (let p = 0; p < this.people.length; p++) {
      if (this.matched[p] || (stage === 'sure' && !this.sure[p]) || (stage === 'unsure' && this.sure[p])) continue
      for (const track of tracks) {
        if (this.seen.has(track)) continue
        const cost = track.cost(this.anchors[p], timestamp)
        if (cost === Infinity) continue
        const pair = this.pool[pairs.length] ??= { place: 0, cost: 0, track, person: 0 }
        pair.place = pair.cost = cost
        pair.track = track
        pair.person = p
        pairs.push(pair)
      }
    }
    if (pairs.length === 0) return
    if (this.read) this.addColors(lost)
    pairs.sort((a, b) => a.cost - b.cost)
    for (const { cost, track, person } of pairs) {
      if (cost === Infinity || this.seen.has(track) || this.matched[person]) continue
      track.update(this.people[person], timestamp)
      this.seen.add(track)
      this.matched[person] = track
      if (lost) {
        this.lost.splice(this.lost.indexOf(track), 1)
        this.tracks.push(track)
      }
    }
  }

  /**
   * Colors for the ties (and for every lost track): a same shirt makes a match cheaper, a
   * different one dearer; a lost track does not take a clearly different shirt.
   */
  private addColors(lost: boolean): void {
    const pairs = this.pairs
    for (const a of pairs) {
      if (!a.track.colorKnown) continue
      let tie = lost
      for (let j = 0; !tie && j < pairs.length; j++) {
        const b = pairs[j]
        tie = b !== a && (b.person === a.person || b.track === a.track) && Math.abs(b.place - a.place) < TIE
      }
      if (!tie || !this.colorOf(a.person)) continue
      const distance = Math.min(COLOR_CAP, colorDistance(this.colors[a.person], a.track.color))
      a.cost = lost && distance >= COLOR_CAP ? Infinity : a.cost + COLOR_WEIGHT * (distance - COLOR_CAP / 2)
    }
  }

  /** Reads the color of detection p, once per frame; false when it cannot be read. */
  private colorOf(p: number): boolean {
    if (this.colorState[p] === 0) {
      const out = this.colors[p] ??= new Float32Array(SIGNATURE_SIZE)
      this.colorState[p] = this.read && this.ownTorso(p, false) && this.read(this.people[p], p, out) ? 1 : -1
    }
    return this.colorState[p] === 1
  }

  /**
   * Whether the torso area of detection p shows p's own shirt: nobody overlaps p, or (unless
   * `alone`) p is sure and only unsure people, behind p, do.
   */
  private ownTorso(p: number, alone: boolean): boolean {
    const a = this.anchors[p]
    for (let q = 0; q < this.people.length; q++) {
      if (q === p) continue
      const b = this.anchors[q]
      const size = Math.max(a.size, b.size)
      if (Math.abs(a.x - b.x) >= OVERLAP * size || Math.abs(a.y - b.y) >= size) continue
      if (alone || !this.sure[p] || this.sure[q]) return false
    }
    return true
  }

  /** The shirt colors of the people who stand clear of the others, a few times a second. */
  private readColors(timestamp: number): void {
    this.nextColorAt = timestamp + COLOR_REFRESH_MS
    for (let p = 0; p < this.people.length; p++) {
      const track = this.matched[p]
      if (track && this.sure[p] && this.ownTorso(p, true) && this.colorOf(p)) track.see(this.colors[p])
    }
  }

  /** Whether detection p sits on a person seen in this frame (the same body found twice). */
  private ghost(p: number): boolean {
    const a = this.anchors[p]
    for (const track of this.seen) {
      const b = track.anchor
      if (Math.hypot(a.x - b.x, a.y - b.y) < GHOST * Math.max(a.size, b.size)) return true
    }
    return false
  }
}
