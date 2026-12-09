import { PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import { getVisionFileset } from '../vision/fileset'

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
  landmarks: readonly Landmark[] // LANDMARK_COUNT points, see LM
  bounds: BodyBounds
}

/** All people seen in one camera frame, sorted left to right on screen. */
export interface PoseFrame {
  people: TrackedPerson[]
  timestamp: number
}

const JUMP_COOLDOWN_MS = 500
const SMOOTHING = 0.7

/** Smoothing and jump state for one screen slot (0 = leftmost person). */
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

/** Builds a PoseFrame from raw people: sorts them left to right and fills in bounds per slot. */
export class PoseFrameBuilder {
  private readonly slots: Slot[] = []

  build(people: Landmark[][], timestamp: number): PoseFrame {
    // Shoulder midpoints; x grows to the right of the screen
    people.sort((a, b) =>
      a[LM.leftShoulder].x + a[LM.rightShoulder].x - b[LM.leftShoulder].x - b[LM.rightShoulder].x)
    return {
      timestamp,
      people: people.map((landmarks, i) => {
        this.slots[i] ??= newSlot()
        return { landmarks, bounds: updateBounds(this.slots[i], landmarks, timestamp) }
      })
    }
  }
}

export class PoseDetector {
  private poseLandmarker: PoseLandmarker | null = null
  private maxPeople = 1
  private readonly frames = new PoseFrameBuilder()

  async init(): Promise<void> {
    this.poseLandmarker = await PoseLandmarker.createFromOptions(await getVisionFileset(), {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
        delegate: 'GPU'
      },
      runningMode: 'VIDEO',
      numPoses: this.maxPeople
    })
  }

  /** How many people to look for; more people cost more time per frame. */
  async setMaxPeople(count: number): Promise<void> {
    if (count === this.maxPeople) return
    this.maxPeople = count
    await this.poseLandmarker?.setOptions({ numPoses: count })
  }

  /** Runs pose detection on the current video frame. */
  detect(video: HTMLVideoElement, timestamp: number): PoseFrame {
    const people = this.poseLandmarker?.detectForVideo(video, timestamp).landmarks ?? []
    const mirrored = people.map((points: NormalizedLandmark[]) =>
      points.map(p => ({ x: 1 - p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1 })))
    return this.frames.build(mirrored, timestamp)
  }

  destroy(): void {
    this.poseLandmarker?.close()
    this.poseLandmarker = null
  }
}
