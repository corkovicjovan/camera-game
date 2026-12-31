import type { ColorReader } from './appearance'
import type { TrackedHand } from './HandDetector'
import type { TrackedFace } from './faces'
import type { SeenObject } from './objects'
import { Tracker } from './tracking'

/**
 * One body landmark in mirrored, normalized camera coordinates: x = 0 is the left edge
 * of the screen, y = 0 is the top. Map to the screen with `coverRect` from renderer/body.
 */
export interface Landmark {
  x: number
  y: number
  z: number
  visibility: number // 0-1, how sure the model is that the point is in view
}

/**
 * MediaPipe pose landmark indices. "left" is the player's own left side; because the
 * view is mirrored, it is also on the left of the screen when the player faces it.
 */
export const LM = {
  nose: 0,
  leftEye: 2,
  rightEye: 5,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftIndex: 19,
  rightIndex: 20,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftFootIndex: 31,
  rightFootIndex: 32
} as const

export const LANDMARK_COUNT = 33

/**
 * A point counts as seen from this visibility (the model's 0-1 guess that the point is in
 * view). Used where a game reads a pose that holds still: dance moves, copied poses, the
 * freeze, the race steps.
 */
export const MIN_VISIBILITY = 0.5
/**
 * The looser cut for a wrist in a fast or stretched-out arm move (bow, slice, calibration):
 * the model gives a blurred or far-out wrist a low visibility, and the stricter cut would
 * drop the hand in the middle of the move.
 */
export const MIN_HAND_VISIBILITY = 0.3

export interface BodyBounds {
  // Smoothed values (for visual rendering - no jitter)
  centerX: number    // 0-1 normalized, smoothed
  leftEdge: number   // 0-1 normalized, smoothed
  rightEdge: number  // 0-1 normalized, smoothed
  headY: number      // 0-1 normalized (top of head position), smoothed

  // Raw values (for collision - immediate response, no center drift)
  rawCenterX: number   // 0-1 normalized, unsmoothed
  rawLeftEdge: number  // 0-1 normalized, unsmoothed
  rawRightEdge: number // 0-1 normalized, unsmoothed
  rawBodyWidth: number // actual detected body width (0-1)

  isJumping: boolean // true when both hands raised above shoulders
}

export interface TrackedPerson {
  landmarks: readonly Landmark[] // LANDMARK_COUNT points, see LM; smoothed with low lag
  bounds: BodyBounds
  /**
   * Same number for the same person from frame to frame, also when players cross and
   * their left-to-right order changes. A new number means a new person.
   */
  id?: number
  /** The points as the model saw them in this frame, without smoothing. */
  rawLandmarks?: readonly Landmark[]
}

/**
 * All people seen in one camera frame, sorted left to right on screen. A person the
 * model misses for a moment (up to about 0.2 s) stays in the list with their last pose.
 */
export interface PoseFrame {
  people: TrackedPerson[]
  /** Tracker ids in mask order, not screen order. A held track has no mask. */
  maskIds?: number[]
  timestamp: number
  /** The hands seen in this frame, only for games that ask for hands (ModeInfo.hands). */
  hands?: TrackedHand[]
  /** The faces seen in this frame, one at most per person, only for games that ask for faces (ModeInfo.faces). */
  faces?: TrackedFace[]
  /**
   * The things the object model found in a recent frame, only for games that ask for them
   * (ModeInfo.objects), and only in the frames after a model run (see objectInterval in
   * vision/visionPath): no field means no news, an empty list means nothing found.
   */
  objects?: SeenObject[]
}

const JUMP_COOLDOWN_MS = 500
const SMOOTHING = 0.7

/** Bounds smoothing and jump state for one person. */
interface Slot {
  bounds: BodyBounds
  jumpCooldownUntil: number
}

function newSlot(): Slot {
  return {
    bounds: {
      centerX: 0.5, leftEdge: 0.4, rightEdge: 0.6, headY: 0.4,
      rawCenterX: 0.5, rawLeftEdge: 0.4, rawRightEdge: 0.6, rawBodyWidth: 0.2,
      isJumping: false
    },
    jumpCooldownUntil: 0
  }
}

/** Derives body bounds and the hands-up jump from mirrored landmarks. */
function updateBounds(slot: Slot, landmarks: readonly Landmark[], timestamp: number): BodyBounds {
  const nose = landmarks[LM.nose]
  const leftShoulder = landmarks[LM.leftShoulder]
  const rightShoulder = landmarks[LM.rightShoulder]
  const leftWrist = landmarks[LM.leftWrist]
  const rightWrist = landmarks[LM.rightWrist]

  const rawCenterX = (leftShoulder.x + rightShoulder.x) / 2

  // Body width based on shoulders - shrink by 30% total for tighter bounds
  const halfWidth = Math.abs(rightShoulder.x - leftShoulder.x) * 0.35
  const rawLeft = rawCenterX - halfWidth
  const rawRight = rawCenterX + halfWidth

  // Slightly above nose for head top
  const rawHeadY = nose.y - 0.05

  const keep = 1 - SMOOTHING
  const last = slot.bounds
  const smoothedCenter = last.centerX * keep + rawCenterX * SMOOTHING
  const smoothedLeft = last.leftEdge * keep + rawLeft * SMOOTHING
  const smoothedRight = last.rightEdge * keep + rawRight * SMOOTHING
  const smoothedHeadY = last.headY * keep + rawHeadY * SMOOTHING

  // Jump: both wrists near or above shoulder height (forgiving for kids)
  const shoulderY = (leftShoulder.y + rightShoulder.y) / 2
  const bothHandsUp = leftWrist.y < shoulderY + 0.05 && rightWrist.y < shoulderY + 0.05
  let isJumping = false
  if (bothHandsUp && timestamp > slot.jumpCooldownUntil) {
    isJumping = true
    slot.jumpCooldownUntil = timestamp + JUMP_COOLDOWN_MS
  }

  slot.bounds = {
    centerX: smoothedCenter,
    leftEdge: Math.max(0, smoothedLeft),
    rightEdge: Math.min(1, smoothedRight),
    headY: Math.max(0.1, Math.min(0.8, smoothedHeadY)),

    rawCenterX: Math.max(0, Math.min(1, rawCenterX)),
    rawLeftEdge: Math.max(0, rawLeft),
    rawRightEdge: Math.min(1, rawRight),
    rawBodyWidth: Math.abs(rawRight - rawLeft),

    isJumping
  }
  return slot.bounds
}

/** Shoulder midpoint x, times two; only used for sorting. */
function screenX(person: TrackedPerson): number {
  return person.landmarks[LM.leftShoulder].x + person.landmarks[LM.rightShoulder].x
}

export interface PoseFrameOptions {
  /** Smooth the points (One Euro filter). Off for the simulator, whose points are clean. */
  smooth?: boolean
  /** Keep a person this long after the model last saw them. */
  holdMs?: number
}

/**
 * Builds a PoseFrame from raw people: keeps each person's identity across frames,
 * smooths their points, fills in bounds, and sorts them left to right.
 */
export class PoseFrameBuilder {
  /** At most this many people go out, counting held ones. */
  maxPeople = Infinity
  private readonly tracker: Tracker
  private readonly slots = new Map<number, Slot>()

  constructor(options: PoseFrameOptions = {}) {
    this.tracker = new Tracker(options.smooth ?? false, options.holdMs ?? 0)
  }

  /** Tracker id of the person that these raw points (an entry of the last `build`) belong to; -1 for none. */
  idOf(raw: readonly Landmark[]): number {
    return this.tracker.tracks.find((track) => track.raw === raw)?.id ?? -1
  }

  /** Forgets everybody, with their shirt colors. */
  forget(): void {
    this.tracker.clear()
    this.slots.clear()
  }

  /** `read` gives the shirt colors of the people (pose/appearance), for the tracker's color cue. */
  build(people: Landmark[][], timestamp: number, read: ColorReader | null = null): PoseFrame {
    const { tracks, seen } = this.tracker
    this.tracker.update(people, timestamp, read)
    for (const id of this.slots.keys()) {
      if (!tracks.some(t => t.id === id)) this.slots.delete(id)
    }

    // Too many people (a held one plus a new one): keep the most recently seen
    const kept = tracks.length > this.maxPeople
      ? [...tracks].sort((a, b) => b.lastSeen - a.lastSeen).slice(0, this.maxPeople)
      : tracks
    const out: TrackedPerson[] = []
    for (const track of kept) {
      let slot = this.slots.get(track.id)
      if (!slot) this.slots.set(track.id, slot = newSlot())
      // Held people keep their last bounds, without starting a new jump
      const bounds = seen.has(track) ? updateBounds(slot, track.raw, timestamp) : { ...slot.bounds, isJumping: false }
      out.push({ landmarks: track.points, bounds, id: track.id, rawLandmarks: track.raw })
    }
    out.sort((a, b) => screenX(a) - screenX(b))
    return { timestamp, people: out }
  }
}

/**
 * How sure the pose model must be that a person it found is there, 0-1
 * (`minPosePresenceConfidence`; 0.5 is the MediaPipe default). MediaPipe can drop one of two
 * people who stand less than about 75 cm apart (MediaPipe issue 4681); with 0.9 the reporter of
 * that issue got the gap down to 50 cm. `?presence=0.9` in the address sets it for this page.
 * The real-camera test C10 (TESTING.md) decides the default.
 */
export const PRESENCE = 0.5

/** PRESENCE, or the `?presence=` value of the address (`params`, read on the main thread). */
export function presenceParam(params: URLSearchParams): number {
  const value = Number(params.get('presence'))
  return value > 0 && value <= 1 ? value : PRESENCE
}

/** The pose model file: lite, or full with `?model=full` (the class is in pose/PoseLandmarker). */
export type PoseModel = 'lite' | 'full'
