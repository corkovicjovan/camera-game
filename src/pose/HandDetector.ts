import type { GestureRecognizer, NormalizedLandmark } from '@mediapipe/tasks-vision'
import { getVisionFileset, loadVisionTasks } from '../vision/fileset'
import type { Landmark } from './PoseDetector'
import { GESTURES, MIN_GESTURE_SCORE, type Gesture } from './gestures'
import { HAND_SHAPE, Tracker } from './tracking'

/** MediaPipe hand landmark indices: the wrist, then 4 points per finger from the palm out. */
export const HAND = {
  wrist: 0,
  thumbBase: 1,
  thumbKnuckle: 2,
  thumbTip: 4,
  indexKnuckle: 5,
  indexTip: 8,
  middleKnuckle: 9,
  middleTip: 12,
  ringKnuckle: 13,
  ringTip: 16,
  pinkyKnuckle: 17,
  pinkyTip: 20
} as const

export const HAND_POINT_COUNT = 21

/** One hand, in the same mirrored, normalized view coordinates as the body landmarks. */
export interface TrackedHand {
  /** Same number for the same hand from frame to frame; a new number means a new hand. */
  id: number
  /** HAND_POINT_COUNT points, see HAND; lightly smoothed. `visibility` is always 1. */
  landmarks: readonly Landmark[]
  /** The player's own hand: 'Right' is the right hand, which is on the right of the mirrored screen. */
  handedness: 'Left' | 'Right'
  /** 0-1, how sure the model is that this is a hand. */
  score: number
  /**
   * The gesture of the hand in this frame (pose/gestures). `None` when the model is not sure
   * (MIN_GESTURE_SCORE), and in a frame where the model missed the hand.
   */
  gesture: Gesture
}

/** A hand the model found in one frame, before tracking. */
export interface RawHand {
  points: Landmark[]
  handedness: 'Left' | 'Right'
  score: number
  gesture: Gesture
}

/** How long a hand stays after the model misses it, so one bad frame does not drop a puppet. */
const HOLD_MS = 250

/**
 * Keeps each hand's id across frames (matched by palm position, like people), smooths
 * its points, and steadies the left/right guess, which can flip for a frame.
 */
export class HandFrameBuilder {
  private readonly tracker: Tracker
  /** Per hand id: -1 sure it is a left hand ... 1 sure it is a right hand. */
  private readonly sides = new Map<number, number>()

  constructor(smooth: boolean, holdMs: number = HOLD_MS) {
    this.tracker = new Tracker(smooth, holdMs, HAND_SHAPE)
  }

  build(hands: readonly RawHand[], timestamp: number): TrackedHand[] {
    const { tracks, seen } = this.tracker
    this.tracker.update(hands.map(h => h.points), timestamp)
    const out: TrackedHand[] = []
    for (const track of tracks) {
      // A seen track holds the very array the detection came in
      const hand = seen.has(track) ? hands.find(h => h.points === track.raw) : undefined
      let side = this.sides.get(track.id) ?? 0
      if (hand) side += ((hand.handedness === 'Right' ? 1 : -1) - side) * 0.4 * hand.score
      this.sides.set(track.id, side)
      out.push({
        id: track.id,
        landmarks: track.points,
        handedness: side >= 0 ? 'Right' : 'Left', // i18n-ignore: a hand side, not text
        score: hand?.score ?? 0,
        gesture: hand?.gesture ?? 'None' // i18n-ignore: a gesture name
      })
    }
    for (const id of this.sides.keys()) {
      if (!tracks.some(t => t.id === id)) this.sides.delete(id)
    }
    return out
  }
}

/**
 * Version 1, like the pose models, so a new model release cannot change the games. The game
 * serves the model itself (public/models, scripts/models.mjs, PRIVACY.md). It holds the hand
 * landmark model (the same 21 points and hand side as the MediaPipe HandLandmarker) and a
 * small classifier that names a gesture per hand.
 */
const MODEL_FILE = 'models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task'

/**
 * MediaPipe GestureRecognizer: the hand points, the hand side and a gesture per hand, from one
 * model. It loads only when a game that needs hands starts, so the other games do not
 * download or run it.
 */
export class HandDetector {
  private recognizer: GestureRecognizer | null = null
  private loading: Promise<void> | null = null
  private maxHands = 2
  private lastTimestamp = 0
  private readonly frames = new HandFrameBuilder(true)
  /** 'GPU', 'CPU' when the GPU could not start, '-' before the model loads. */
  delegate: 'GPU' | 'CPU' | '-' = '-'

  /** Loads the model once; later calls wait for the same load. A failed load can be tried again. */
  load(): Promise<void> {
    this.loading ??= this.create().catch((error: unknown) => {
      this.loading = null
      throw error
    })
    return this.loading
  }

  private async create(): Promise<void> {
    const [{ GestureRecognizer }, fileset] = await Promise.all([loadVisionTasks(), getVisionFileset()])
    const create = (delegate: 'GPU' | 'CPU') => GestureRecognizer.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: import.meta.env.BASE_URL + MODEL_FILE, delegate },
      runningMode: 'VIDEO',
      numHands: this.maxHands
    })
    try {
      this.recognizer = await create('GPU')
      this.delegate = 'GPU'
    } catch (error) {
      console.warn('Hands on GPU failed, using CPU', error)
      this.recognizer = await create('CPU')
      this.delegate = 'CPU'
    }
    this.warmUp()
  }

  /** One run on an empty picture, so the first real frame does not stall (see PoseDetector). */
  private warmUp(): void {
    const blank = document.createElement('canvas')
    blank.width = blank.height = 64
    this.recognizer?.recognizeForVideo(blank, ++this.lastTimestamp)
  }

  /** How many hands to look for. */
  async setMaxHands(count: number): Promise<void> {
    if (count === this.maxHands) return
    this.maxHands = count
    await this.recognizer?.setOptions({ numHands: count })
    this.warmUp()
  }

  /** Finds the hands in the picture the pose model gets (the view cut out of the video). */
  detect(image: HTMLVideoElement | HTMLCanvasElement, timestamp: number): TrackedHand[] {
    this.lastTimestamp = Math.max(timestamp, this.lastTimestamp + 1)
    const hands: RawHand[] = []
    const result = this.recognizer?.recognizeForVideo(image, this.lastTimestamp)
    if (result) {
      result.landmarks.forEach((points: NormalizedLandmark[], i) => {
        const category = result.handedness[i]?.[0]
        const gesture = result.gestures[i]?.[0]
        hands.push({
          points: points.map(p => ({ x: 1 - p.x, y: p.y, z: p.z, visibility: 1 })),
          // MediaPipe names the hands as if the picture were mirrored. Ours is not (we
          // mirror the points above), so its 'Left' is the player's right hand.
          handedness: category?.categoryName === 'Left' ? 'Right' : 'Left', // i18n-ignore: a hand side
          score: category?.score ?? 1,
          // The gesture names do not depend on the hand side, so the mirror changes nothing here
          gesture: gesture && gesture.score >= MIN_GESTURE_SCORE ? gestureOf(gesture.categoryName) : 'None' // i18n-ignore
        })
      })
    }
    return this.frames.build(hands, this.lastTimestamp)
  }

  destroy(): void {
    this.recognizer?.close()
    this.recognizer = null
    this.loading = null
  }
}

/** The model's gesture name, or `None` for a name this game does not know. */
function gestureOf(name: string): Gesture {
  return (GESTURES as readonly string[]).includes(name) ? name as Gesture : 'None' // i18n-ignore: a gesture name
}
