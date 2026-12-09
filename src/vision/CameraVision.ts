import { CameraManager } from '../camera/CameraManager'
import { PoseDetector, type PoseFrame, type PoseModel } from '../pose/PoseDetector'
import { BodySegmenter } from '../segmentation/BodySegmenter'
import { VisionLoop } from './VisionLoop'
import type { VisionSource } from './VisionSource'
import { visionStats } from './VisionStats'

// Tuning switches for measuring (see the README): ?model=full, ?people=2
const params = new URLSearchParams(location.search)
const MODEL: PoseModel = params.get('model') === 'full' ? 'full' : 'lite'
/** Look for at least this many people, to measure two players in a one-player game. */
const MIN_PEOPLE = Number(params.get('people')) || 0

export class CameraVision implements VisionSource {
  private readonly camera: CameraManager
  private readonly pose = new PoseDetector(MODEL)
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
    const start = performance.now()
    await this.pose.init()
    visionStats.delegate = this.pose.delegate
    visionStats.model = MODEL
    visionStats.initMs = performance.now() - start
  }

  async open(maxPeople: number, onFrame: (frame: PoseFrame) => void): Promise<void> {
    this.onFrame = onFrame
    const people = Math.max(maxPeople, MIN_PEOPLE)
    visionStats.maxPeople = people
    await Promise.all([this.camera.start(), this.pose.setMaxPeople(people)])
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
  }
}
