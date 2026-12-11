import type { MPMask } from '@mediapipe/tasks-vision'
import type { HandDetector } from '../pose/HandDetector'
import type { PoseDetector, PoseFrame } from '../pose/PoseDetector'
import type { BodySegmenter } from '../segmentation/BodySegmenter'
import type { FrameCropper } from './FrameCropper'
import type { Framing } from './Framing'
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
 * Runs the pose model once per new camera frame (not per display frame), on the view
 * the room setup picked (see Framing). The pose model also makes the players'
 * silhouettes, so one model run gives both, in step. When a run takes longer than the
 * device can afford, frames are skipped.
 *
 * Games that ask for hands also get the hand model on the same picture, so hand points
 * and body points share one coordinate space. A hands-only game skips the pose model.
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
  /** Fill the players' layers (renderer/body); off when the display mode does not draw them. */
  masks = true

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
      if (visionStats.enabled) visionStats.cameraFrame(0)
      return
    }
    this.skips = 0

    const start = performance.now()
    // Capture time gives the filters the true spacing of the frames
    const captured = meta.captureTime ?? now
    this.lastTimestamp = captured
    this.framing.step(start)
    this.image = this.cropper.frame(this.video, this.framing.crop, this.cameraZoom)
    const cropped = performance.now()
    let frame: PoseFrame
    if (this.runPose) {
      frame = this.pose.detect(this.image, captured, this.onMasks)
    } else {
      // No masks: the layers empty themselves, so no old camera picture stays in them
      if (this.masks) this.segmenter.copy(this.image)
      else this.segmenter.update([], this.image, captured)
      frame = { people: [], timestamp: captured }
    }
    const posed = performance.now()
    if (this.maxHands > 0) frame.hands = this.hands.detect(this.image, captured)
    const end = performance.now()
    this.framing.observe(frame, end)
    this.onPose(frame)

    const sample = Math.min(MAX_SAMPLE_MS, end - start)
    this.workMs = this.workMs ? this.workMs * 0.8 + sample * 0.2 : sample
    if (visionStats.enabled) {
      visionStats.firstDetectMs ||= end - start
      visionStats.delivered(end - captured, captured)
      if (this.runPose) visionStats.pose(posed - cropped, frame.people.length)
      if (frame.hands) visionStats.hands(end - posed, frame.hands.length)
      visionStats.crop(this.image === this.video ? 0 : cropped - start, this.framing.view.zoom)
      visionStats.cameraFrame(end - start)
      const first = frame.people[0]
      visionStats.points(first?.rawLandmarks ?? null, first?.landmarks ?? null)
    }
  }
}
