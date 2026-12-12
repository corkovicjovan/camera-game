import type { MPMask } from '@mediapipe/tasks-vision'
import type { HandDetector } from '../pose/HandDetector'
import type { FaceFinder } from '../pose/faces'
import type { PoseDetector, PoseFrame } from '../pose/PoseDetector'
import { displayShowsCamera } from '../renderer/player'
import type { BodySegmenter } from '../segmentation/BodySegmenter'
import type { FrameCropper } from './FrameCropper'
import type { Framing } from './Framing'
import { layerPlan } from './layerPlan'
import { visionStats } from './VisionStats'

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

/**
 * Runs the pose model once per new camera frame (not per display frame), on the view
 * the room setup picked (see Framing). The pose model also makes the players'
 * silhouettes, so one model run gives both, in step. When a run takes longer than the
 * device can afford, frames are skipped.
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
  /** Zoom the camera itself applies, around the center of its widest picture. */
  cameraZoom = 1
  /** Run the pose model; off for hands-only games. */
  runPose = true
  /** Look for this many hands; 0 does not run the hand model. */
  maxHands = 0
  /** The face model, to look for the face of each person; null does not run it. */
  faces: FaceFinder | null = null
  /** Fill the players' layers (renderer/body); off when the display mode does not draw them. */
  masks = true
  /** Lite profile: the pose model makes no masks, so the layers are cut with a figure drawn from the points. */
  lite = false
  /** Tracker id of the one person the layers show; null shows everyone (VisionSource.showOnly). */
  showOnly: number | null = null
  /** Called once when the pose rate stays low (see SLOW_HZ); null: no check. */
  onSlow: ((poseHz: number) => void) | null = null
  /** The current window of the slow check. */
  private readonly rate = { start: 0, runs: 0, skips: 0, slowWindows: 0 }

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly pose: PoseDetector,
    private readonly hands: HandDetector,
    private readonly segmenter: BodySegmenter,
    private readonly framing: Framing,
    private readonly cropper: FrameCropper,
    private readonly onPose: (frame: PoseFrame) => void
  ) {
    this.image = video
  }

  start(): void {
    if (this.running) return
    this.running = true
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

  private step = (now: number, meta: VideoFrameCallbackMetadata): void => {
    if (!this.running) return
    this.handle = this.video.requestVideoFrameCallback(this.step)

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
    const plan = layerPlan({ runPose: this.runPose, lite: this.lite, masks: this.masks, camera: displayShowsCamera() })
    const frame: PoseFrame = !this.runPose
      ? { people: [], timestamp: captured }
      : this.pose.detect(this.image, captured, plan.source === 'mask' ? this.onMasks : undefined, this.showOnly)
    const posed = performance.now()
    if (this.maxHands > 0) frame.hands = this.hands.detect(this.image, captured)
    const handsAt = performance.now()
    if (this.faces) frame.faces = this.faces.detect(this.image, frame.people)
    const facesAt = performance.now()
    if (plan.source === 'body-figure') {
      const only = this.showOnly
      this.segmenter.figures(only === null ? frame.people : frame.people.filter((p) => p.id === only), this.image, plan.camera)
    } else if (plan.source === 'hand-figure') {
      this.segmenter.hands(frame.hands ?? [], this.image, plan.camera)
    } else if (plan.source === 'none') {
      // No silhouettes: the layers empty themselves, so no old camera picture stays in them
      this.segmenter.update([], this.image, captured)
    }
    const end = performance.now()
    if (visionStats.enabled && (plan.source === 'body-figure' || plan.source === 'hand-figure')) {
      visionStats.silhouetteFrame(end - facesAt)
    }
    // The shell picks the players among the people and lets auto fit frame them (Framing.observe)
    this.onPose(frame)

    const sample = Math.min(MAX_SAMPLE_MS, end - start)
    this.rate.runs++
    this.workMs = this.workMs ? this.workMs * 0.8 + sample * 0.2 : sample
    if (visionStats.enabled) {
      visionStats.firstDetectMs ||= end - start
      visionStats.delivered(end - captured, captured)
      if (this.runPose) visionStats.pose(posed - cropped, frame.people.length)
      if (frame.hands) visionStats.hands(handsAt - posed, frame.hands.length)
      if (frame.faces) visionStats.faceDetect.add(facesAt - handsAt)
      visionStats.crop(this.image === this.video ? 0 : cropped - start, this.framing.view.zoom)
      visionStats.cameraFrame(end - start)
      const first = frame.people[0]
      visionStats.points(first?.rawLandmarks ?? null, first?.landmarks ?? null)
    }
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
