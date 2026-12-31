import type { MPMask, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision'
import { downloadFile } from '../vision/download'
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
/** The fewest people the model looks for, see configure. */
const SPARE_PEOPLE = 2

/** The game serves the models itself, under its base URL (public/models, scripts/models.mjs, PRIVACY.md). */
const MODEL_FILE = {
  lite: 'models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'
}

/** The options the pose model is built with; a change rebuilds it (setOptions). */
interface PoseOptions {
  numPoses: number
  masks: boolean
}

export class PoseDetector {
  private poseLandmarker: PoseLandmarker | null = null
  /** The load of the model, from the first `configure` on. */
  private loading: Promise<PoseLandmarker> | null = null
  /** The model file; its download can start before the options are known (preload). */
  private download: Promise<Uint8Array> | null = null
  /** Gets the part of the model file downloaded so far; the last `configure` sets it. */
  private onProgress?: (fraction: number) => void
  /** The options the games want (configure, setMasks) and the options the model has. */
  private readonly wanted: PoseOptions = { numPoses: SPARE_PEOPLE, masks: true }
  private built: PoseOptions | null = null
  private lastTimestamp = 0
  private readonly frames = new PoseFrameBuilder({ smooth: true, holdMs: HOLD_MS })
  /** The shirt colors for the tracker, read from the picture and the masks of each run. */
  private readonly colors = new FrameColors()
  /** 'GPU', or 'CPU' when the GPU could not start. */
  delegate: Delegate = 'GPU'

  /** How many people the model looks for, see configure. */
  get numPoses(): number {
    return this.wanted.numPoses
  }

  /** `presence`: see PRESENCE and presenceParam. */
  constructor(private readonly model: PoseModel = 'lite', private readonly presence = PRESENCE) {}

  /**
   * Starts the download of the model file (6 MB), when a game that finds people is picked: the
   * cards before the start (allow the camera, the display mode) do not wait for it.
   */
  preload(): void {
    // Once the model loads, it has the file: no second download
    if (!this.loading) void this.fetchModel().catch(() => {})
  }

  private fetchModel(): Promise<Uint8Array> {
    this.download ??= downloadFile(import.meta.env.BASE_URL + MODEL_FILE[this.model], (fraction) => this.onProgress?.(fraction))
      .catch((error: unknown) => {
        this.download = null
        throw error
      })
    return this.download
  }

  /**
   * Sets what the model looks for, before a game starts. The first call loads the model with
   * these options at once, so it is built once, not built and then rebuilt; later calls
   * rebuild it only when an option changed. `onProgress` gets the part of the model file
   * downloaded so far, 0-1, when the size is known.
   *
   * `count`: how many people to look for; more people cost more time per frame. The model
   * looks for at least two: in a 1-player game a second person who walks in then gets a
   * track of their own, instead of the model jumping from the player to them, and the shell
   * keeps following the player (pose/players). `spare` false (the Lite profile, see
   * vision/lite) looks for exactly `count` people, which costs less on a slow device.
   * `masks`: see setMasks.
   */
  async configure(count: number, spare: boolean, masks: boolean, onProgress?: (fraction: number) => void): Promise<void> {
    const look = spare ? Math.max(SPARE_PEOPLE, count) : count
    this.frames.maxPeople = look
    this.wanted.numPoses = look
    this.wanted.masks = masks
    this.onProgress = onProgress
    this.loading ??= this.create().catch((error: unknown) => {
      this.loading = null
      throw error
    })
    await this.apply(await this.loading)
  }

  private async create(): Promise<PoseLandmarker> {
    const [{ PoseLandmarker }, fileset, model] = await Promise.all([loadVisionTasks(), getVisionFileset(), this.fetchModel()])
    const options = { ...this.wanted }
    const { task, delegate } = await createTask((delegate) => PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: model, delegate },
      runningMode: 'VIDEO',
      numPoses: options.numPoses,
      minPosePresenceConfidence: this.presence,
      // The silhouette of each person, used instead of a second model
      outputSegmentationMasks: options.masks
    }), 'Pose') // i18n-ignore: a console text
    // The model has its own copy of the file now
    this.download = null
    this.poseLandmarker = task
    this.built = options
    this.delegate = delegate
    this.warmUp()
    return task
  }

  /** Rebuilds the model once for all the options that changed since it was built. */
  private async apply(task: PoseLandmarker): Promise<void> {
    const built = this.built
    if (!built) return
    const { numPoses, masks } = this.wanted
    if (built.numPoses === numPoses && built.masks === masks) return
    this.built = { numPoses, masks }
    await task.setOptions({ numPoses, outputSegmentationMasks: masks })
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
   * Whether the model makes the people's silhouettes. A display mode that does not show
   * them (Avatar) turns them off: that saves the mask work on every frame. A change
   * rebuilds a loaded model, like configure, so call it before a game starts, or for a new
   * display mode. Before the model loads, its first build takes it.
   */
  async setMasks(on: boolean): Promise<void> {
    this.wanted.masks = on
    if (this.poseLandmarker) await this.apply(this.poseLandmarker)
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
      try {
        if (onMasks) {
          const masks = result.segmentationMasks ?? []
          const ids = masks.map((_, i) => this.frames.idOf(people[i]))
          frame.maskIds = only === null ? ids : ids.filter(id => id === only)
          onMasks(only === null ? masks : masks.filter((_, i) => ids[i] === only))
        }
      } finally {
        result.close()
      }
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
