import type { MPMask, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision'
import { getVisionFileset, loadVisionTasks } from '../vision/fileset'
import { FrameColors, type ColorReader } from './appearance'
import type { TrackedHand } from './HandDetector'
import type { TrackedFace } from './faces'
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
  timestamp: number
  /** The hands seen in this frame, only for games that ask for hands (ModeInfo.hands). */
  hands?: TrackedHand[]
  /** The faces seen in this frame, one at most per person, only for games that ask for faces (ModeInfo.faces). */
  faces?: TrackedFace[]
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

/** How long a person stays after the model misses them, so one bad frame does not drop a player. */
const HOLD_MS = 200
/** The fewest people the model looks for, see setMaxPeople. */
const SPARE_PEOPLE = 2
/**
 * How sure the pose model must be that a person it found is there, 0-1
 * (`minPosePresenceConfidence`; 0.5 is the MediaPipe default). MediaPipe can drop one of two
 * people who stand less than about 75 cm apart (MediaPipe issue 4681); with 0.9 the reporter of
 * that issue got the gap down to 50 cm. `?presence=0.9` in the address sets it for this page.
 * The real-camera test C10 (TESTING.md) decides the default.
 */
const PRESENCE = 0.5

/** PRESENCE, or the `?presence=` value of the address. */
function presence(): number {
  const value = Number(new URLSearchParams(location.search).get('presence'))
  return value > 0 && value <= 1 ? value : PRESENCE
}

export type PoseModel = 'lite' | 'full'

/** The game serves the models itself, under its base URL (public/models, scripts/models.mjs, PRIVACY.md). */
const MODEL_FILE = {
  lite: 'models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'
}

/**
 * Downloads a model file and reports the progress. The service worker caches the file by its
 * URL (the `models` cache in vite.config.ts).
 */
async function downloadModel(url: string, onProgress?: (fraction: number) => void): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`${url}: HTTP ${response.status}`)
  const total = Number(response.headers.get('content-length')) || 0
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.length
    if (total > 0) onProgress?.(Math.min(1, loaded / total))
  }
  const model = new Uint8Array(loaded)
  let at = 0
  for (const chunk of chunks) {
    model.set(chunk, at)
    at += chunk.length
  }
  return model
}

export class PoseDetector {
  private poseLandmarker: PoseLandmarker | null = null
  private maxPeople = 1
  /** Make the people's silhouettes; see setMasks. */
  private masks = true
  private lastTimestamp = 0
  private readonly frames = new PoseFrameBuilder({ smooth: true, holdMs: HOLD_MS })
  /** The shirt colors for the tracker, read from the picture and the masks of each run. */
  private readonly colors = new FrameColors()
  /** 'GPU', or 'CPU' when the GPU could not start. */
  delegate: 'GPU' | 'CPU' = 'GPU'

  /** How many people the model looks for, see setMaxPeople. */
  get numPoses(): number {
    return this.maxPeople
  }

  constructor(private readonly model: PoseModel = 'lite') {}

  /** `onProgress` gets the part of the model file downloaded so far, 0-1, when the size is known. */
  async init(onProgress?: (fraction: number) => void): Promise<void> {
    const [{ PoseLandmarker }, fileset, model] = await Promise.all([
      loadVisionTasks(), getVisionFileset(), downloadModel(import.meta.env.BASE_URL + MODEL_FILE[this.model], onProgress)
    ])
    const create = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: model, delegate },
      runningMode: 'VIDEO',
      numPoses: this.maxPeople,
      minPosePresenceConfidence: presence(),
      // The silhouette of each person, used instead of a second model
      outputSegmentationMasks: this.masks
    })
    try {
      this.poseLandmarker = await create('GPU')
    } catch (error) {
      // Some devices (old GPUs, blocked WebGL) cannot run the GPU delegate
      console.warn('Pose on GPU failed, using CPU', error)
      this.delegate = 'CPU'
      this.poseLandmarker = await create('CPU')
    }
    this.warmUp()
  }

  /**
   * One run on an empty picture while a loading screen shows. The first run after a
   * (re)build builds GPU programs and would otherwise stall the start of the game.
   */
  private warmUp(): void {
    const blank = document.createElement('canvas')
    blank.width = blank.height = 64
    this.poseLandmarker?.detectForVideo(blank, ++this.lastTimestamp).close()
  }

  /**
   * How many people to look for; more people cost more time per frame. The model always
   * looks for at least two: in a 1-player game a second person who walks in then gets a
   * track of their own, instead of the model jumping from the player to them, and the shell
   * keeps following the player (pose/players). `spare` false (the Lite profile, see
   * vision/lite) looks for exactly `count` people, which costs less on a slow device.
   */
  async setMaxPeople(count: number, spare = true): Promise<void> {
    const look = spare ? Math.max(SPARE_PEOPLE, count) : count
    this.frames.maxPeople = look
    if (look === this.maxPeople) return
    this.maxPeople = look
    await this.poseLandmarker?.setOptions({ numPoses: look })
    this.warmUp()
  }

  /**
   * Whether the model makes the people's silhouettes. A display mode that does not show
   * them (Avatar) turns them off: that saves the mask work on every frame. A change
   * rebuilds the model, like setMaxPeople, so call it before a game starts.
   */
  async setMasks(on: boolean): Promise<void> {
    if (on === this.masks) return
    this.masks = on
    if (!this.poseLandmarker) return
    await this.poseLandmarker.setOptions({ outputSegmentationMasks: on })
    this.warmUp()
  }

  /**
   * Runs pose detection on the current video frame (or the view cut out of it). `onMasks`
   * gets the people's silhouettes, none while masks are off; they are only valid during the call.
   * `only` set: only the silhouette of the person with this tracker id (TrackedPerson.id).
   */
  detect(
    image: HTMLVideoElement | HTMLCanvasElement, timestamp: number, onMasks?: (masks: MPMask[]) => void, only: number | null = null
  ): PoseFrame {
    let people: Landmark[][] = []
    // MediaPipe needs every timestamp to be larger than the one before
    this.lastTimestamp = Math.max(timestamp, this.lastTimestamp + 1)
    // The returning form, not the callback form: on the GPU delegate, masks read inside
    // the callback come back empty (tasks-vision 0.10.22)
    const result = this.poseLandmarker?.detectForVideo(image, this.lastTimestamp)
    if (result) {
      people = result.landmarks.map((points: NormalizedLandmark[]) =>
        points.map(p => ({ x: 1 - p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1 })))
    }
    // The frame first: it gives each mask (in the order of the people) its tracker id
    this.colors.start(image, result?.segmentationMasks ?? [])
    const frame = this.frames.build(people, this.lastTimestamp, this.colors.read)
    this.colors.stop()
    if (result) {
      const masks = result.segmentationMasks ?? []
      onMasks?.(only === null ? masks : masks.filter((_, i) => this.frames.idOf(people[i]) === only))
      result.close()
    }
    return frame
  }

  /** Forgets the people and their shirt colors, when the camera closes. */
  forget(): void {
    this.frames.forget()
    this.colors.clear()
  }

  destroy(): void {
    this.poseLandmarker?.close()
    this.poseLandmarker = null
  }
}
