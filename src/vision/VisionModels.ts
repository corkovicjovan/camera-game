import type { MPMask } from '@mediapipe/tasks-vision'
import type { FaceFinder, FaceKind } from '../pose/faces'
import { HandDetector } from '../pose/GestureRecognizer'
import type { MoveNetDetector } from '../pose/MoveNet'
import type { ObjectDetector } from '../pose/ObjectDetector'
import type { SeenObject } from '../pose/objects'
import type { PoseFrame, PoseModel } from '../pose/PoseDetector'
import { PoseDetector } from '../pose/PoseLandmarker'
import type { ClothesSegmenter } from '../segmentation/ClothesSegmenter'
import { splitClothes, type ClothesMap } from '../segmentation/clothesSplit'
import { MaskPicture } from '../segmentation/MaskPicture'
import type { ToyMask, ToySegmenter } from '../segmentation/ToySegmenter'
import { loadVisionRuntime, visionRuntime, type Delegate } from './fileset'
import type { AnyCanvas, VisionImage } from './image'

/**
 * The camera models of one thread: the pose model, the hand model, the face models, the
 * object model and the clothes model, and one run of them on a camera frame. The main-thread
 * path uses it directly; the worker path runs it in vision/vision.worker, and the main thread
 * talks to it through vision/WorkerModels. No DOM and no main-thread state here, so both
 * threads can run it.
 */

/** The settings of the models, read from the address on the main thread (CameraVision). */
export interface ModelOptions {
  model: PoseModel
  /** `minPosePresenceConfidence`, see PRESENCE in pose/PoseDetector. */
  presence: number
  /** Run the Face Landmarker on the CPU (`?face=cpu`), see pose/FaceLandmarker. */
  faceCpu: boolean
}

/** What to look for in one camera frame. */
export interface FrameJob {
  /** Capture time of the frame, ms; the filters and the trackers use it. */
  timestamp: number
  /** Run the pose model; off in hands-only games. */
  pose: boolean
  /** Party mode (vision/party): MoveNet finds the people, not the MediaPipe pose model. No masks. */
  party: boolean
  /** Make the silhouettes of the people (layerPlan source 'mask'). */
  masks: boolean
  /** Only the silhouette of the person with this tracker id; null: everyone. */
  only: number | null
  /** Run the hand model. */
  hands: boolean
  /** Run this face model on the heads of the people; null: none. */
  faces: FaceKind | null
  /** Run the object model on the whole picture. */
  objects: boolean
  /** Run the clothes model and split its clothes with the masks of the people (needs `masks`). */
  clothes: boolean
}

/** Time of each model in one run, ms. */
export interface FrameTimes {
  pose: number
  hands: number
  faces: number
  objects: number
  clothes: number
}

/** The result of one run on a camera frame. */
export interface FrameRun {
  frame: PoseFrame
  times: FrameTimes
  /** The clothes of each person, when the job ran the clothes model and found people. */
  clothes: ClothesMap | null
}

/** Setup calls that both paths offer; vision/WorkerModels sends them to the worker. */
export interface ModelHost {
  readonly path: 'main' | 'worker'
  /**
   * Loads what every model of this thread needs (vision/fileset loadVisionRuntime), no model
   * yet; gives the delegate the models will try first.
   */
  init(onProgress?: (fraction: number) => void): Promise<Delegate>
  /** Starts the download of the pose model file, for a game that finds people (PoseDetector.preload). */
  preloadPose(): void
  /**
   * What the pose model looks for (PoseDetector.configure): its first call loads it with these
   * options. Gives the number of people it looks for and its delegate.
   */
  setPose(count: number, spare: boolean, masks: boolean, onProgress?: (fraction: number) => void): Promise<PoseSetup>
  /** Masks on or off (PoseDetector.setMasks). */
  setMasks(on: boolean): Promise<void>
  /** Loads the hand model the first time and sets the number of hands; gives its delegate. */
  loadHands(count: number): Promise<Delegate | '-'>
  /** Loads a face model the first time; gives its delegate. */
  loadFaces(kind: FaceKind): Promise<Delegate | '-'>
  /** Loads the object model the first time; gives its delegate. */
  loadObjects(): Promise<Delegate | '-'>
  /** Loads the toy model of Toy Hero the first time (ToySegmenter); gives its delegate. */
  loadToy(): Promise<Delegate | '-'>
  /** Loads the clothes model the first time (ClothesSegmenter); gives its delegate. */
  loadClothes(): Promise<Delegate | '-'>
  /**
   * Party mode: loads TF.js and MoveNet the first time (pose/MoveNet) and lets `count` people
   * out; gives the TF.js backend. Only Party mode calls it, so TF.js never loads without it.
   */
  loadParty(count: number): Promise<string>
  /**
   * Toy Hero: the mask of the thing at (x, y) of this picture of the view (normalized, not
   * mirrored), or null. Loads the toy model first when it has not loaded.
   */
  cutToy(picture: HTMLCanvasElement, x: number, y: number): Promise<ToyMask | null>
  /** Forgets the people and their shirt colors, when the camera closes. */
  forget(): void
  destroy(): void
}

/** The pose model after setPose. */
export interface PoseSetup {
  numPoses: number
  delegate: Delegate
}

export class VisionModels implements ModelHost {
  readonly path = 'main'
  private readonly pose: PoseDetector
  private picture: MaskPicture | null = null
  private readonly hands = new HandDetector()
  /** The face models by kind; each one's code loads with it, the first time a game needs it. */
  private readonly faces = new Map<FaceKind, FaceFinder>()
  /** The object model; its code loads with it, the first time a game needs it. */
  private objects: ObjectDetector | null = null
  /** The toy model and its code, loaded the first time Toy Hero needs it. */
  private toy: Promise<ToySegmenter> | null = null
  /** The clothes model; its code loads with it, the first time a game paints clothes. */
  private clothes: ClothesSegmenter | null = null
  /** MoveNet and TF.js, loaded the first time a Party mode game starts. */
  private party: Promise<MoveNetDetector> | null = null
  /** The loaded MoveNet, for `run`. */
  private moveNet: MoveNetDetector | null = null

  constructor(private readonly options: ModelOptions) {
    this.pose = new PoseDetector(options.model, options.presence)
  }

  async init(onProgress?: (fraction: number) => void): Promise<Delegate> {
    await loadVisionRuntime(onProgress)
    return visionRuntime.gpu ? 'GPU' : 'CPU'
  }

  preloadPose(): void {
    this.pose.preload()
  }

  async setPose(count: number, spare: boolean, masks: boolean, onProgress?: (fraction: number) => void): Promise<PoseSetup> {
    await this.pose.configure(count, spare, masks, onProgress)
    return { numPoses: this.pose.numPoses, delegate: this.pose.delegate }
  }

  setMasks(on: boolean): Promise<void> {
    return this.pose.setMasks(on)
  }

  async loadHands(count: number): Promise<Delegate | '-'> {
    await this.hands.load()
    await this.hands.setMaxHands(count)
    return this.hands.delegate
  }

  /**
   * Loads a face model and its code once; later calls wait for the same load. The code is a
   * chunk of its own, so the first menu does not download it (scripts/size-budget.json).
   */
  async loadFaces(kind: FaceKind): Promise<Delegate | '-'> {
    if (!this.faces.has(kind)) {
      const model = kind === 'expressions'
        ? new (await import('../pose/FaceLandmarker')).FaceLandmarker(this.options.faceCpu)
        : new (await import('../pose/FaceDetector')).FaceDetector()
      if (!this.faces.has(kind)) this.faces.set(kind, model)
    }
    const face = this.faces.get(kind)!
    await face.load()
    return face.delegate
  }

  /** Loads the object model and its code once, a chunk of its own like the face models. */
  async loadObjects(): Promise<Delegate | '-'> {
    if (!this.objects) {
      const model = new (await import('../pose/ObjectDetector')).ObjectDetector()
      this.objects ??= model
    }
    await this.objects.load()
    return this.objects.delegate
  }

  /**
   * Loads the clothes model and its code once. A dynamic import on purpose: a chunk of its
   * own, like the object model, so games without paint never download it.
   */
  async loadClothes(): Promise<Delegate | '-'> {
    if (!this.clothes) {
      const model = new (await import('../segmentation/ClothesSegmenter')).ClothesSegmenter()
      this.clothes ??= model
    }
    await this.clothes.load()
    return this.clothes.delegate
  }

  async loadToy(): Promise<Delegate | '-'> {
    this.toy ??= import('../segmentation/ToySegmenter').then(({ ToySegmenter }) => new ToySegmenter())
    // Code that did not load (offline) loads again at the next call
    const toy = await this.toy.catch((error: unknown) => {
      this.toy = null
      throw error
    })
    await toy.load()
    return toy.delegate
  }

  async loadParty(count: number): Promise<string> {
    this.party ??= import('../pose/MoveNet').then(async ({ MoveNetDetector }) => {
      const detector = new MoveNetDetector()
      await detector.load()
      return detector
    })
    // A load that failed (offline, no WebGL) tries again at the next Party game
    const detector = await this.party.catch((error: unknown) => {
      this.party = null
      throw error
    })
    detector.setMaxPeople(count)
    this.moveNet = detector
    return detector.backend
  }

  /** On this thread the picture is the canvas; in the worker an ImageBitmap of it. */
  async cutToy(picture: VisionImage, x: number, y: number): Promise<ToyMask | null> {
    await this.loadToy()
    return (await this.toy!).cut(picture, x, y)
  }

  /**
   * The object model alone. The worker runs it after it sent the PoseFrame of the same camera
   * frame (a job with `objects` there), so the points do not wait for it.
   */
  detectObjects(image: VisionImage): SeenObject[] {
    return this.objects?.detect(image) ?? []
  }

  /**
   * Runs the models of `job` on one camera frame (or the view cut out of it). `onMasks` gets
   * the small silhouette picture, mask count and start time for the silhouette stats.
   */
  run(image: VisionImage, job: FrameJob, onMasks?: (mask: AnyCanvas | null, count: number, start: number) => void): FrameRun {
    const start = performance.now()
    // Before the pose model: its masks are valid only during its call, where the split runs
    const category = job.clothes && job.masks ? this.clothes?.segment(image) ?? null : null
    const clothesAt = performance.now()
    let clothes: ClothesMap | null = null
    const masked = (masks: MPMask[]): void => {
      if (category && masks.length > 0) {
        clothes = splitClothes(category, masks.map((mask) => mask.getAsFloat32Array()), masks[0].width, masks[0].height)
      }
      const start = performance.now()
      onMasks?.((this.picture ??= new MaskPicture()).draw(masks), masks.length, start)
    }
    const frame: PoseFrame = !job.pose
      ? { people: [], timestamp: job.timestamp }
      : job.party && this.moveNet
        ? this.moveNet.detect(image, job.timestamp)
        : this.pose.detect(image, job.timestamp, job.masks ? masked : undefined, job.only)
    const posed = performance.now()
    if (job.hands) frame.hands = this.hands.detect(image, job.timestamp)
    const handsAt = performance.now()
    const face = job.faces && this.faces.get(job.faces)
    if (face) frame.faces = face.detect(image, frame.people)
    const facesAt = performance.now()
    if (job.objects && this.objects) frame.objects = this.objects.detect(image)
    const times = {
      pose: posed - clothesAt, hands: handsAt - posed, faces: facesAt - handsAt, objects: performance.now() - facesAt,
      clothes: clothesAt - start
    }
    return { frame, times, clothes }
  }

  forget(): void {
    this.pose.forget()
    this.clothes?.forget()
    this.moveNet?.forget()
  }

  destroy(): void {
    this.pose.destroy()
    this.hands.destroy()
    for (const face of this.faces.values()) face.destroy()
    this.objects?.destroy()
    this.clothes?.destroy()
    void this.toy?.then((toy) => toy.destroy())
    void this.party?.then((party) => party.destroy(), () => {})
  }
}
