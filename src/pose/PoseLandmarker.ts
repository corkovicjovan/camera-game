import type { MPMask, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision'
import { createTask, getVisionFileset, loadVisionTasks, type Delegate } from '../vision/fileset'
import { makeCanvas, type VisionImage } from '../vision/image'
import { FrameColors } from './appearance'
import { PoseFrameBuilder, PRESENCE, type Landmark, type PoseFrame, type PoseModel } from './PoseDetector'

/*
 * The MediaPipe pose model, with the tracker and the shirt colors of each person. A file of
 * its own, apart from the pose types and constants in pose/PoseDetector that every game uses:
 * it loads with the models (vision/VisionModels), on the thread that runs them, not with the menu.
 */

/** How long a person stays after the model misses them, so one bad frame does not drop a player. */
const HOLD_MS = 200
/** The fewest people the model looks for, see setMaxPeople. */
const SPARE_PEOPLE = 2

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
  delegate: Delegate = 'GPU'

  /** How many people the model looks for, see setMaxPeople. */
  get numPoses(): number {
    return this.maxPeople
  }

  /** `presence`: see PRESENCE and presenceParam. */
  constructor(private readonly model: PoseModel = 'lite', private readonly presence = PRESENCE) {}

  /** `onProgress` gets the part of the model file downloaded so far, 0-1, when the size is known. */
  async init(onProgress?: (fraction: number) => void): Promise<void> {
    const [{ PoseLandmarker }, fileset, model] = await Promise.all([
      loadVisionTasks(), getVisionFileset(), downloadModel(import.meta.env.BASE_URL + MODEL_FILE[this.model], onProgress)
    ])
    const { task, delegate } = await createTask((delegate) => PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: model, delegate },
      runningMode: 'VIDEO',
      numPoses: this.maxPeople,
      minPosePresenceConfidence: this.presence,
      // The silhouette of each person, used instead of a second model
      outputSegmentationMasks: this.masks
    }), 'Pose') // i18n-ignore: a console text
    this.poseLandmarker = task
    this.delegate = delegate
    this.warmUp()
  }

  /**
   * One run on an empty picture while a loading screen shows. The first run after a
   * (re)build builds GPU programs and would otherwise stall the start of the game.
   */
  private warmUp(): void {
    this.poseLandmarker?.detectForVideo(makeCanvas(64, 64), ++this.lastTimestamp).close()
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
    image: VisionImage, timestamp: number, onMasks?: (masks: MPMask[]) => void, only: number | null = null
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
