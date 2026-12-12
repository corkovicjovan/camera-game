import type { GestureRecognizer, NormalizedLandmark } from '@mediapipe/tasks-vision'
import { createTask, getVisionFileset, loadVisionTasks, type Delegate } from '../vision/fileset'
import { makeCanvas, type VisionImage } from '../vision/image'
import { HandFrameBuilder, type RawHand, type TrackedHand } from './HandDetector'
import { GESTURES, MIN_GESTURE_SCORE, type Gesture } from './gestures'

/*
 * The MediaPipe hand model. A file of its own, apart from the hand types and constants in
 * pose/HandDetector that the games use: it loads with the models (vision/VisionModels), on the
 * thread that runs them, not with the menu.
 */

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
  delegate: Delegate | '-' = '-'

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
    const { task, delegate } = await createTask((delegate) => GestureRecognizer.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: import.meta.env.BASE_URL + MODEL_FILE, delegate },
      runningMode: 'VIDEO',
      numHands: this.maxHands
    }), 'Hands')
    this.recognizer = task
    this.delegate = delegate
    this.warmUp()
  }

  /** One run on an empty picture, so the first real frame does not stall (see PoseDetector). */
  private warmUp(): void {
    this.recognizer?.recognizeForVideo(makeCanvas(64, 64), ++this.lastTimestamp)
  }

  /** How many hands to look for. */
  async setMaxHands(count: number): Promise<void> {
    if (count === this.maxHands) return
    this.maxHands = count
    await this.recognizer?.setOptions({ numHands: count })
    this.warmUp()
  }

  /** Finds the hands in the picture the pose model gets (the view cut out of the video). */
  detect(image: VisionImage, timestamp: number): TrackedHand[] {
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
