import { browser, cast, enableProdMode, expandDims, getBackend, image as tfImage, ready, setBackend, tidy, zeros, type Tensor } from '@tensorflow/tfjs-core'
import '@tensorflow/tfjs-backend-webgl'
import { loadGraphModel, type GraphModel } from '@tensorflow/tfjs-converter'
import { imageSize, type VisionImage } from '../vision/image'
import { FrameColors } from './appearance'
import { moveNetInputSize, moveNetPeople } from './moveNetPoints'
import { PoseFrameBuilder, type PoseFrame } from './PoseDetector'

/*
 * MoveNet MultiPose Lightning (Google, Apache-2.0) through TensorFlow.js, for Party mode
 * (vision/party): one model run finds up to 6 people, and more people cost no more time. It
 * gives 17 points per person and no masks; pose/moveNetPoints maps them to the 33 points of the
 * games. The same tracker and shirt colors as the MediaPipe pose model (pose/PoseLandmarker)
 * keep each kid's number.
 *
 * This file and TF.js load only in Party mode (vision/VisionModels.loadParty), on the thread
 * that runs the models. The game serves TF.js and the model from its own origin (/tfjs/,
 * public/models, PRIVACY.md); TF.js sends nothing anywhere.
 */

/** How long a person stays after the model misses them; as pose/PoseLandmarker. */
const HOLD_MS = 200
/** The model files, on the game's own origin (scripts/models.mjs). */
const MODEL_FILE = 'models/movenet/multipose/lightning/1/model.json'

export class MoveNetDetector {
  private model: GraphModel | null = null
  private readonly frames = new PoseFrameBuilder({ smooth: true, holdMs: HOLD_MS })
  /** The shirt colors for the tracker, read from the torso box: MoveNet makes no masks. */
  private readonly colors = new FrameColors()
  private lastTimestamp = 0
  /** The TF.js backend, for `?stats`. */
  backend = '-'

  /** Starts the WebGL backend of TF.js and loads the model. */
  async load(): Promise<void> {
    if (this.model) return
    enableProdMode()
    // WebGL only: without it Party mode falls back to the MediaPipe pose model (CameraVision)
    if (!await setBackend('webgl')) throw new Error('TF.js: no WebGL backend')
    await ready()
    this.backend = getBackend()
    const model = await loadGraphModel(import.meta.env.BASE_URL + MODEL_FILE)
    // A run for each common camera shape (4:3 and 16:9) before the first frame: the first run
    // of a size builds its WebGL programs, which would stall the game for a moment
    for (const shape of [[640, 480], [640, 360]]) {
      const size = moveNetInputSize(shape[0], shape[1])
      tidy(() => model.execute(zeros([1, size.height, size.width, 3], 'int32')))
    }
    this.model = model
  }

  /** At most this many people go out, counting held ones (the model finds up to 6). */
  setMaxPeople(count: number): void {
    this.frames.maxPeople = count
  }

  /** Finds the people in the camera frame (or the view cut out of it), like PoseDetector.detect. */
  detect(picture: VisionImage, timestamp: number): PoseFrame {
    this.lastTimestamp = Math.max(timestamp, this.lastTimestamp + 1)
    const model = this.model
    const { width, height } = imageSize(picture)
    if (!model || !width || !height) return this.frames.build([], this.lastTimestamp)
    const size = moveNetInputSize(width, height)
    const output = tidy(() => {
      // TF.js reads a video, a canvas, an OffscreenCanvas or an ImageBitmap (the worker)
      const pixels = browser.fromPixels(picture as HTMLCanvasElement)
      const input = cast(expandDims(tfImage.resizeBilinear(pixels, [size.height, size.width]), 0), 'int32')
      return model.execute(input) as Tensor
    })
    // Synchronous, like the MediaPipe models: in the worker it holds only the worker
    const data = output.dataSync()
    output.dispose()
    this.colors.start(picture, [])
    const frame = this.frames.build(moveNetPeople(data), this.lastTimestamp, this.colors.read)
    this.colors.stop()
    return frame
  }

  /** Forgets the people and their shirt colors, when the camera closes. */
  forget(): void {
    this.frames.forget()
    this.colors.clear()
  }

  destroy(): void {
    this.model?.dispose()
    this.model = null
  }
}
