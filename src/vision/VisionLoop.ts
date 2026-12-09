import type { MPMask } from '@mediapipe/tasks-vision'
import type { PoseDetector, PoseFrame } from '../pose/PoseDetector'
import type { BodySegmenter } from '../segmentation/BodySegmenter'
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
 * Runs the pose model once per new camera frame (not per display frame). The pose
 * model also makes the players' silhouettes, so one model run gives both, in step.
 * When a run takes longer than the device can afford, frames are skipped.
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

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly pose: PoseDetector,
    private readonly segmenter: BodySegmenter,
    private readonly onPose: (frame: PoseFrame) => void
  ) {}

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
    this.segmenter.update(masks, this.video, this.lastTimestamp)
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
    const frame = this.pose.detect(this.video, captured, this.onMasks)
    const end = performance.now()
    this.onPose(frame)

    const sample = Math.min(MAX_SAMPLE_MS, end - start)
    this.workMs = this.workMs ? this.workMs * 0.8 + sample * 0.2 : sample
    if (visionStats.enabled) {
      visionStats.firstDetectMs ||= end - start
      visionStats.pose(end - start, end - captured, frame.people.length, captured)
      visionStats.cameraFrame(end - start)
      const first = frame.people[0]
      visionStats.points(first?.rawLandmarks ?? null, first?.landmarks ?? null)
    }
  }
}
