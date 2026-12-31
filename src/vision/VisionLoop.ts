import type { MPMask } from '@mediapipe/tasks-vision'
import type { FaceKind } from '../pose/faces'
import type { SeenObject } from '../pose/objects'
import type { PoseFrame } from '../pose/PoseDetector'
import { displayShowsCamera } from '../renderer/player'
import type { BodySegmenter } from '../segmentation/BodySegmenter'
import { ClothesRate } from '../segmentation/clothes'
import type { ClothesMap } from '../segmentation/clothesSplit'
import type { FrameCropper } from './FrameCropper'
import type { Framing } from './Framing'
import { layerPlan, type LayerPlan } from './layerPlan'
import { imageSize } from './image'
import type { FrameJob, FrameTimes, VisionModels } from './VisionModels'
import { FrameGate, objectInterval } from './visionPath'
import { visionStats } from './VisionStats'
import type { WorkerFrame, WorkerModels, WorkerObjects } from './WorkerModels'

/**
 * Most of each camera frame the models may keep the main thread busy. Above this the
 * loop skips camera frames, so slow devices still draw the game smoothly.
 */
const MAX_BUSY = 0.6
/** Never skip more camera frames than this in a row. */
const MAX_SKIPS = 3
/** One slow run (the very first one builds GPU programs) must not slow down later runs. */
const MAX_SAMPLE_MS = 60
/**
 * The slow check of the Lite profile (vision/lite): after a warm-up, a pose rate under
 * SLOW_HZ in SLOW_WINDOWS windows in a row, while the loop skipped camera frames (the model,
 * not the camera, holds it back), finds the device slow.
 */
const SLOW_HZ = 15
const SLOW_WARM_UP_MS = 3000
const SLOW_WINDOW_MS = 4000
const SLOW_WINDOWS = 2

/** The frame that is in the worker now (one at a time, see FrameGate). */
interface InFlight {
  plan: LayerPlan
  captured: number
  /** The job runs the clothes model. */
  clothes: boolean
  /** The result fills the players' layers (not while the round stands still, see `still`). */
  fill: boolean
  /** Time to cut the view out of the camera frame, ms (0 when the whole frame is used). */
  cropMs: number
  /** Main-thread time to send it, ms. */
  sendMs: number
}

/**
 * Runs the pose model once per new camera frame (not per display frame), on the view
 * the room setup picked (see Framing). The pose model also makes the players'
 * silhouettes, so one model run gives both, in step.
 *
 * The models run in a worker (vision/visionPath) or on the main thread. In the worker, a
 * camera frame that comes while the worker is still busy is dropped. On the main thread,
 * when a run takes longer than the device can afford, frames are skipped.
 *
 * Games that ask for hands also get the hand model on the same picture, so hand points
 * and body points share one coordinate space. A hands-only game skips the pose model.
 * Games that ask for faces get a face model on the head of each person the pose model found.
 */
export class VisionLoop {
  private handle = 0
  private running = false
  private lastTimestamp = 0 // capture time of the frame being processed
  private workMs = 0
  private frameMs = 1000 / 30
  private lastFrameAt = 0
  private lastPresented = 0
  private skips = 0
  private image: HTMLVideoElement | HTMLCanvasElement
  /** The models: on this thread, or in the worker; CameraVision.init sets them. */
  private models: VisionModels | WorkerModels | null = null
  private readonly gate = new FrameGate()
  /** Counts the starts, so a worker result of an earlier start is dropped. */
  private generation = 0
  private inFlight: InFlight | null = null
  /** Zoom the camera itself applies, around the center of its widest picture. */
  cameraZoom = 1
  /** Run the pose model; off for hands-only games. */
  runPose = true
  /** Look for this many hands; 0 does not run the hand model. */
  maxHands = 0
  /** The face model, to look for the face of each person; null does not run one. */
  faces: FaceKind | null = null
  /**
   * Look for things with the object model, every objectInterval ms (vision/visionPath): an
   * optional job, which the worker runs after the PoseFrame of its camera frame.
   */
  objects = false
  /** Capture time of the last frame that ran the object model. */
  private objectsAt = -Infinity
  /** Time of the object model, smoothed, ms; 0 until it ran. */
  private objectMs = 0
  /** Worker path: the worker still runs the object model of a frame it sent back. */
  private objectsBusy = false
  /** Worker path: the things of the last object run, for the next PoseFrame. */
  private pendingObjects: SeenObject[] | null = null
  /**
   * Run the clothes model ("Paint my shirt", "Team shirts"), a few times a second
   * (ClothesRate), in Camera mode with the masks of the full profile; CameraVision turns it
   * on once the model and the painter (segmenter.painter) loaded.
   */
  clothes = false
  private readonly clothesRate = new ClothesRate()
  /** Fill the players' layers (renderer/body); off when the display mode does not draw them. */
  masks = true
  /** Lite profile: the pose model makes no masks, so the layers are cut with a figure drawn from the points. */
  lite = false
  /** Party mode (vision/party): MoveNet finds the people; it makes no masks, so the layers are cut as in Lite. */
  party = false
  /** Tracker id of the one person the layers show; null shows everyone (VisionSource.showOnly). */
  showOnly: number | null = null
  /**
   * The round stands still (VisionSource.hold): the pause panel needs only the pose (or hand)
   * points for the hand cursor. No silhouettes, faces, things or clothes, and the layers keep
   * their last picture. `refresh` fills them once more (a new display mode meanwhile).
   */
  still = false
  refresh = false
  /** Called once when the pose rate stays low (see SLOW_HZ); null: no check. */
  onSlow: ((poseHz: number) => void) | null = null
  /** The current window of the slow check. */
  private readonly rate = { start: 0, runs: 0, skips: 0, slowWindows: 0 }

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly segmenter: BodySegmenter,
    private readonly framing: Framing,
    private readonly cropper: FrameCropper,
    private readonly onPose: (frame: PoseFrame) => void
  ) {
    this.image = video
  }

  setModels(models: VisionModels | WorkerModels): void {
    this.models = models
    if (models.path === 'worker') {
      models.onFrame = this.onWorkerFrame
      models.onObjects = this.onWorkerObjects
    }
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.generation++
    this.clothesRate.reset()
    this.objectsAt = -Infinity
    this.objectsBusy = false
    this.pendingObjects = null
    Object.assign(this.rate, { start: performance.now() + SLOW_WARM_UP_MS, runs: 0, skips: 0, slowWindows: 0 })
    this.handle = this.video.requestVideoFrameCallback(this.step)
  }

  stop(): void {
    this.running = false
    this.video.cancelVideoFrameCallback(this.handle)
  }

  private onMasks = (masks: MPMask[]): void => {
    const start = performance.now()
    this.segmenter.update(masks, this.image, this.lastTimestamp)
    if (visionStats.enabled) visionStats.silhouetteFrame(performance.now() - start)
  }

  private plan(): LayerPlan {
    return layerPlan({ runPose: this.runPose, lite: this.lite || this.party, masks: this.masks, camera: displayShowsCamera() })
  }

  /**
   * Whether this frame fills the layers: always, but while the round stands still only once
   * after a `refresh`.
   */
  private takeFill(): boolean {
    if (!this.still) return true
    const fill = this.refresh
    this.refresh = false
    return fill
  }

  /** `fill`: see takeFill; a frame that does not fill the layers runs no optional model either. */
  private job(captured: number, plan: LayerPlan, fill: boolean): FrameJob {
    const objects = this.objects && fill && !this.objectsBusy && captured - this.objectsAt >= objectInterval(this.objectMs)
    if (objects) this.objectsAt = captured
    // The clothes paint goes on the cut-out of Camera mode only, and needs the masks of the people
    const clothes = fill && this.clothes && plan.camera && plan.source === 'mask' && this.clothesRate.take(captured)
    return {
      timestamp: captured, pose: this.runPose, party: this.party, masks: fill && plan.source === 'mask', only: this.showOnly,
      hands: this.maxHands > 0, faces: fill ? this.faces : null, objects, clothes
    }
  }

  /** The object model took `ms`: it sets how often it runs (objectInterval). */
  private objectsRan(ms: number): void {
    this.objectMs = this.objectMs ? this.objectMs * 0.8 + ms * 0.2 : ms
    if (visionStats.enabled) visionStats.objectDetect.add(ms)
  }

  /** After a run: the clothes rate learns the time of the model, and the painter gets the new clothes. */
  private paintClothes(frame: PoseFrame, ran: boolean, times: FrameTimes, map: ClothesMap | null, captured: number): void {
    if (!ran) return
    this.clothesRate.ran(times.clothes)
    if (visionStats.enabled) visionStats.clothesDetect.add(times.clothes)
    if (!map) return
    const { width, height } = imageSize(this.image)
    this.segmenter.painter?.update(map, frame.people, captured, width, height)
  }

  private step = (now: number, meta: VideoFrameCallbackMetadata): void => {
    if (!this.running) return
    this.handle = this.video.requestVideoFrameCallback(this.step)
    const models = this.models
    if (!models) return
    if (models.path === 'worker') {
      this.send(models, now, meta)
      return
    }

    // Time between camera frames, smoothed; a busy page can get one callback for two frames
    const frames = meta.presentedFrames - this.lastPresented
    if (this.lastFrameAt && frames > 0) {
      this.frameMs += (Math.min(100, (now - this.lastFrameAt) / frames) - this.frameMs) * 0.1
    }
    this.lastFrameAt = now
    this.lastPresented = meta.presentedFrames
    // Run on every frame, or every 2nd, 3rd... when one run takes too much of a frame
    const every = Math.ceil(this.workMs / (MAX_BUSY * this.frameMs))
    if (this.skips + 1 < Math.min(every, MAX_SKIPS + 1)) {
      this.skips++
      this.rate.skips++
      if (visionStats.enabled) visionStats.cameraFrame(0)
      return
    }
    this.skips = 0
    if (this.runPose && this.onSlow) this.checkRate(now)

    const start = performance.now()
    // Capture time gives the filters the true spacing of the frames
    const captured = meta.captureTime ?? now
    this.lastTimestamp = captured
    this.framing.step(start)
    this.image = this.cropper.frame(this.video, this.framing.crop, this.cameraZoom)
    const cropped = performance.now()
    const plan = this.plan()
    const fill = this.takeFill()
    const job = this.job(captured, plan, fill)
    const { frame, times, clothes } = models.run(this.image, job, this.onMasks)
    if (fill) this.fillLayers(frame, plan, captured)
    // The cut-out of this frame is made: the new clothes paint from the next frame on
    this.paintClothes(frame, job.clothes, times, clothes, captured)
    if (job.objects) this.objectsRan(times.objects)
    const end = performance.now()
    // The shell picks the players among the people and lets auto fit frame them (Framing.observe)
    this.onPose(frame)

    // The object model is an optional job: its runs do not make the loop skip camera frames
    const sample = Math.min(MAX_SAMPLE_MS, end - start - times.objects)
    this.rate.runs++
    this.workMs = this.workMs ? this.workMs * 0.8 + sample * 0.2 : sample
    if (visionStats.enabled) this.report(frame, times, captured, this.image === this.video ? 0 : cropped - start, end - start, end)
  }

  /** The worker path: moves the camera frame to the worker, unless the worker is still busy. */
  private send(models: WorkerModels, now: number, meta: VideoFrameCallbackMetadata): void {
    // A queue would only add latency: the newest frame goes when the worker is free
    if (!this.gate.tryStart()) {
      // A frame that waits for the object model (an optional job) is no sign of a slow device
      if (!this.objectsBusy) this.rate.skips++
      if (visionStats.enabled) visionStats.dropped(this.objectsBusy)
      return
    }
    if (this.runPose && this.onSlow) this.checkRate(now)
    const start = performance.now()
    const captured = meta.captureTime ?? now
    this.framing.step(start)
    const plan = this.plan()
    const fill = this.takeFill()
    // Camera mode cuts the players out of this picture when the result comes back, so it must
    // stay this frame: the canvas, which nothing draws into before then
    this.image = this.cropper.frame(this.video, this.framing.crop, this.cameraZoom, plan.camera && fill)
    const cropped = performance.now()
    const job = this.job(captured, plan, fill)
    const generation = this.generation
    createImageBitmap(this.image).then((bitmap) => {
      if (generation !== this.generation || !this.running) {
        bitmap.close()
        this.gate.done()
        return
      }
      // The worker sends the things back after the PoseFrame (onWorkerObjects)
      if (job.objects) this.objectsBusy = true
      models.send(bitmap, job, generation)
    }, (error: unknown) => {
      console.warn('Camera frame for the vision worker failed', error)
      this.gate.done()
    })
    this.inFlight = {
      plan, captured, clothes: job.clothes, fill, cropMs: this.image === this.video ? 0 : cropped - start, sendMs: performance.now() - start
    }
  }

  /** A result of the worker path. */
  private onWorkerFrame = (result: WorkerFrame, messageMs: number): void => {
    this.gate.done()
    const sent = this.inFlight
    this.inFlight = null
    const { frame, mask } = result
    if (result.error) console.warn('Vision worker frame failed:', result.error)
    if (!frame || !sent || result.generation !== this.generation || !this.running) {
      mask?.close()
      return
    }
    const start = performance.now()
    this.lastTimestamp = sent.captured
    this.paintClothes(frame, sent.clothes, result.times, result.clothes, sent.captured)
    if (sent.fill) this.fillLayers(frame, sent.plan, sent.captured, mask)
    else mask?.close()
    // The things of the last object run, a frame or two older than these points
    if (this.pendingObjects) {
      frame.objects = this.pendingObjects
      this.pendingObjects = null
    }
    const end = performance.now()
    this.onPose(frame)
    this.rate.runs++
    if (visionStats.enabled) {
      visionStats.worker(result.times, result.maskMs, messageMs, mask !== null)
      this.report(frame, result.times, sent.captured, sent.cropMs, sent.sendMs + end - start, end)
    }
  }

  /** The things of an object run of the worker path; the next PoseFrame takes them to the game. */
  private onWorkerObjects = (result: WorkerObjects): void => {
    this.objectsBusy = false
    if (result.generation !== this.generation || !this.running) return
    this.objectsRan(result.ms)
    this.pendingObjects = result.objects
  }

  /**
   * Fills the players' layers for this frame. The masks of the main-thread path went in during
   * the model run (onMasks); `workerMask` is the silhouette picture of the worker path.
   */
  private fillLayers(frame: PoseFrame, plan: LayerPlan, captured: number, workerMask?: ImageBitmap | null): void {
    const start = performance.now()
    this.segmenter.frame = frame
    if (plan.source === 'mask') {
      if (workerMask === undefined) return
      this.segmenter.updateFromWorker(workerMask, this.image, captured)
    } else if (plan.source === 'body-figure') {
      const only = this.showOnly
      this.segmenter.figures(only === null ? frame.people : frame.people.filter((p) => p.id === only), this.image, plan.camera)
    } else if (plan.source === 'hand-figure') {
      this.segmenter.hands(frame.hands ?? [], this.image, plan.camera)
    } else {
      // No silhouettes: the layers empty themselves, so no old camera picture stays in them
      this.segmenter.update([], this.image, captured)
      return
    }
    if (visionStats.enabled) visionStats.silhouetteFrame(performance.now() - start)
  }

  /** The `?stats` numbers of one delivered frame; `workMs` is the main-thread time it cost. */
  private report(frame: PoseFrame, times: FrameTimes, captured: number, cropMs: number, workMs: number, end: number): void {
    visionStats.firstDetectMs ||= times.pose + times.hands + times.faces + times.objects + times.clothes
    visionStats.delivered(end - captured, captured)
    if (this.runPose) visionStats.pose(times.pose, frame.people.length)
    if (frame.hands) visionStats.hands(times.hands, frame.hands.length)
    if (frame.faces) visionStats.faceDetect.add(times.faces)
    visionStats.crop(cropMs, this.framing.view.zoom)
    visionStats.cameraFrame(workMs)
    const first = frame.people[0]
    visionStats.points(first?.rawLandmarks ?? null, first?.landmarks ?? null)
  }

  /** Closes a window of the slow check when it is full; see SLOW_HZ. */
  private checkRate(now: number): void {
    const rate = this.rate
    const elapsed = now - rate.start
    if (elapsed < SLOW_WINDOW_MS) {
      // Still in the warm-up (elapsed < 0): count nothing yet
      if (elapsed < 0) rate.runs = rate.skips = 0
      return
    }
    const hz = (rate.runs * 1000) / elapsed
    rate.slowWindows = hz < SLOW_HZ && rate.skips > 0 ? rate.slowWindows + 1 : 0
    Object.assign(rate, { start: now, runs: 0, skips: 0 })
    if (rate.slowWindows < SLOW_WINDOWS) return
    const onSlow = this.onSlow
    this.onSlow = null
    onSlow?.(hz)
  }
}
