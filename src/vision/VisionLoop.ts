import type { BodyBounds, PoseDetector } from '../pose/PoseDetector'
import type { BodySegmenter } from '../segmentation/BodySegmenter'

/**
 * Runs the ML models once per new camera frame (not per display frame), and
 * alternates them so pose and segmentation never run in the same frame.
 * At a 30 fps camera this gives ~15 Hz each, independent of a 60/120 Hz display.
 */
export class VisionLoop {
  private handle = 0
  private running = false
  private frame = 0

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly pose: PoseDetector,
    private readonly segmenter: BodySegmenter,
    private readonly onPose: (bounds: BodyBounds | null) => void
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

  private step = (now: number): void => {
    if (!this.running) return
    if (this.frame++ % 2 === 0) {
      this.onPose(this.pose.detect(this.video, now))
    } else {
      this.segmenter.segment(this.video, now)
    }
    this.handle = this.video.requestVideoFrameCallback(this.step)
  }
}
