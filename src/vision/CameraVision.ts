import { CameraManager } from '../camera/CameraManager'
import { PoseDetector, type PoseFrame } from '../pose/PoseDetector'
import { BodySegmenter } from '../segmentation/BodySegmenter'
import { VisionLoop } from './VisionLoop'
import type { VisionSource } from './VisionSource'

export class CameraVision implements VisionSource {
  private readonly camera: CameraManager
  private readonly pose = new PoseDetector()
  private readonly segmenter = new BodySegmenter()
  private onFrame: (frame: PoseFrame) => void = () => {}
  private readonly loop: VisionLoop

  readonly layers = this.segmenter

  constructor(private readonly video: HTMLVideoElement) {
    this.camera = new CameraManager(video)
    this.loop = new VisionLoop(video, this.pose, this.segmenter, (frame) => this.onFrame(frame))
  }

  get aspect(): number {
    return this.video.videoWidth / this.video.videoHeight || 4 / 3
  }

  async init(): Promise<void> {
    await Promise.all([this.pose.init(), this.segmenter.init()])
  }

  async open(maxPeople: number, onFrame: (frame: PoseFrame) => void): Promise<void> {
    this.onFrame = onFrame
    await Promise.all([this.camera.start(), this.pose.setMaxPeople(maxPeople)])
    this.loop.start()
  }

  close(): void {
    this.loop.stop()
    this.camera.stop()
  }

  pause(): void {
    this.loop.stop()
  }

  resume(): void {
    this.loop.start()
  }

  destroy(): void {
    this.close()
    this.pose.destroy()
    this.segmenter.destroy()
  }
}
