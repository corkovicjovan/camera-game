import type { MPMask } from '@mediapipe/tasks-vision'
import { maskSize, writeMaskPixels } from '../segmentation/maskPixels'
import { visionRuntime } from './fileset'
import { hasWebGL2, workerDelegate } from './visionPath'
import { VisionModels } from './VisionModels'
import type { FromWorker, ToWorker, WorkerFrame, WorkerObjects } from './WorkerModels'

/**
 * The camera models on a second thread (vision/visionPath), like Google's samples
 * (mediapipe-samples-web, pose-landmarker.worker.ts and base-worker.ts): the GPU delegate runs
 * on an OffscreenCanvas of this worker when it has WebGL2, else the CPU delegate runs here.
 * The main thread sends each camera frame as an ImageBitmap and gets back the PoseFrame (the
 * same objects the main-thread path gives the games) and, when the display mode needs them,
 * the silhouettes as one small ImageBitmap. Nothing leaves the device (PRIVACY.md).
 */

/** The worker scope; the project types only the DOM, not the WebWorker library. */
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null
  postMessage(message: FromWorker, transfer?: Transferable[]): void
}

let models: VisionModels | null = null
/** Messages run one after the other: a frame never runs while setOptions rebuilds a model. */
let queue: Promise<void> = Promise.resolve()

scope.onmessage = ({ data }) => {
  const received = performance.now()
  // MoveNet (Party mode) downloads 10 MB the first time: the frames of MediaPipe go on meanwhile.
  // It rebuilds no model that a frame uses; the frames use it only once it has loaded. The
  // pose model file only downloads here; its build (setPose) waits in the queue.
  if (data.type === 'party') void handle(data, received)
  else if (data.type === 'preload') models?.preloadPose()
  else queue = queue.then(() => handle(data, received))
}

async function handle(message: Exclude<ToWorker, { type: 'preload' }>, received: number): Promise<void> {
  if (message.type === 'frame') return runFrame(message, received)
  if (message.type === 'forget') return models?.forget()
  try {
    scope.postMessage({ type: 'done', id: message.id, value: await setup(message) })
  } catch (error) {
    scope.postMessage({ type: 'done', id: message.id, error: String(error) })
  }
}

function setup(message: Exclude<ToWorker, { type: 'frame' | 'forget' | 'preload' }>): Promise<unknown> {
  if (message.type === 'init') {
    // A module worker cannot importScripts the classic WASM loader; the package has an ES module one
    visionRuntime.module = true
    visionRuntime.gpu = workerDelegate(hasWebGL2()) === 'GPU'
    models = new VisionModels(message.options)
    return models.init(progress)
  }
  if (!models) throw new Error('Vision worker: init first')
  switch (message.type) {
    case 'pose': return models.setPose(message.count, message.spare, message.masks, progress)
    case 'masks': return models.setMasks(message.on)
    case 'hands': return models.loadHands(message.count)
    case 'faces': return models.loadFaces(message.kind)
    case 'objects': return models.loadObjects()
    case 'toy': return models.loadToy()
    case 'clothes': return models.loadClothes()
    case 'party': return models.loadParty(message.count)
    case 'cut': return models.cutToy(message.bitmap, message.x, message.y).finally(() => message.bitmap.close())
  }
}

/** Download progress to the main thread (WorkerModels.onProgress). */
function progress(fraction: number): void {
  scope.postMessage({ type: 'progress', fraction })
}

/**
 * Runs the models of one camera frame and sends the PoseFrame back. A job with `objects` runs
 * the object model after that, on the same picture, and sends its things in a message of
 * their own: the points of this frame do not wait for the object model, and the next frame
 * waits for it here (a queue of one) instead of being dropped.
 */
function runFrame({ bitmap, job, generation }: Extract<ToWorker, { type: 'frame' }>, received: number): void {
  const result: WorkerFrame = {
    type: 'frame', generation, frame: null, mask: null, clothes: null,
    times: { pose: 0, hands: 0, faces: 0, objects: 0, clothes: 0 }, maskMs: 0, workerMs: 0
  }
  try {
    if (!models) throw new Error('Vision worker: init first')
    const { frame, times, clothes } = models.run(bitmap, { ...job, objects: false }, (masks) => {
      const start = performance.now()
      result.mask = maskPicture(masks)
      result.maskMs = performance.now() - start
    })
    result.frame = frame
    result.times = times
    result.clothes = clothes
  } catch (error) {
    result.error = String(error)
  }
  result.workerMs = performance.now() - received
  const transfer: Transferable[] = result.mask ? [result.mask] : []
  if (result.clothes) transfer.push(result.clothes.owner.buffer)
  scope.postMessage(result, transfer)
  if (job.objects) {
    const start = performance.now()
    let objects: WorkerObjects['objects'] = []
    try {
      objects = models?.detectObjects(bitmap) ?? []
    } catch (error) {
      console.warn('Object model failed', error)
    }
    scope.postMessage({ type: 'objects', generation, objects, ms: performance.now() - start })
  }
  // The color reader, the face crops and the object model are done with the frame
  bitmap.close()
}

/** The silhouette picture; one canvas and one pixel buffer for all frames. */
let maskCanvas: OffscreenCanvas | null = null
let maskCtx: OffscreenCanvasRenderingContext2D | null = null
let maskImage: ImageData | null = null
let maskPixels: Uint32Array | null = null

/**
 * This frame's masks (one per person) as one small white silhouette picture with soft alpha,
 * the picture that BodySegmenter makes on the main thread. The masks are valid only during the
 * model call, so this runs inside it. Null when nobody was found.
 */
function maskPicture(masks: readonly MPMask[]): ImageBitmap | null {
  if (masks.length === 0) return null
  const { width, height } = masks[0]
  const size = maskSize(width, height)
  if (!maskImage || maskImage.width !== size.width || maskImage.height !== size.height) {
    maskCanvas = new OffscreenCanvas(size.width, size.height)
    maskCtx = maskCanvas.getContext('2d')
    maskImage = new ImageData(size.width, size.height)
    maskPixels = new Uint32Array(maskImage.data.buffer)
  }
  if (!maskCanvas || !maskCtx || !maskPixels) return null
  for (let m = 0; m < masks.length; m++) writeMaskPixels(maskPixels, m, masks[m].getAsFloat32Array(), width, height, size.step)
  maskCtx.putImageData(maskImage, 0, 0)
  return maskCanvas.transferToImageBitmap()
}
