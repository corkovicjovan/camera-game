import type { FaceKind } from '../pose/faces'
import type { SeenObject } from '../pose/objects'
import type { PoseFrame } from '../pose/PoseDetector'
import type { ClothesMap } from '../segmentation/clothesSplit'
import type { ToyMask } from '../segmentation/ToySegmenter'
import type { Delegate } from './fileset'
import type { FrameJob, FrameTimes, ModelHost, ModelOptions, PoseSetup } from './VisionModels'

/** Messages from the main thread to the worker (vision/vision.worker). */
export type ToWorker =
  | { type: 'init'; id: number; options: ModelOptions }
  | { type: 'pose'; id: number; count: number; spare: boolean; masks: boolean }
  | { type: 'masks'; id: number; on: boolean }
  | { type: 'hands'; id: number; count: number }
  | { type: 'faces'; id: number; kind: FaceKind }
  | { type: 'objects'; id: number }
  | { type: 'toy'; id: number }
  | { type: 'clothes'; id: number }
  | { type: 'party'; id: number; count: number }
  /** Toy Hero: one picture of the view to cut the toy out of; the bitmap is moved, not copied. */
  | { type: 'cut'; id: number; bitmap: ImageBitmap; x: number; y: number }
  /** Starts the download of the pose model file; no answer. */
  | { type: 'preload' }
  | { type: 'forget' }
  /** One camera frame; the bitmap is moved to the worker, not copied. */
  | { type: 'frame'; bitmap: ImageBitmap; job: FrameJob; generation: number }

/**
 * The things the object model found in a frame whose job asked for them. The worker sends the
 * PoseFrame first and runs the object model after it, so the points never wait for it.
 */
export interface WorkerObjects {
  type: 'objects'
  generation: number
  objects: SeenObject[]
  /** Time of the object model, ms. */
  ms: number
}

/** The result of one camera frame, from the worker. */
export interface WorkerFrame {
  type: 'frame'
  /** VisionLoop's start count when the frame was sent, so a late frame of an earlier run is dropped. */
  generation: number
  /** Null when the run failed; `error` says why. */
  frame: PoseFrame | null
  /** The silhouette picture (segmentation/maskPixels), moved, not copied; null without masks. */
  mask: ImageBitmap | null
  /** The clothes of each person when the job ran the clothes model; its pixels are moved, not copied. */
  clothes: ClothesMap | null
  times: FrameTimes
  /** Time in the worker to make the silhouette picture from the masks, ms. */
  maskMs: number
  /** Time in the worker from the frame message to this message, ms. */
  workerMs: number
  error?: string
}

/** Messages from the worker to the main thread. */
export type FromWorker =
  | { type: 'progress'; fraction: number }
  | { type: 'done'; id: number; value?: unknown; error?: string }
  | WorkerFrame
  | WorkerObjects

/** Setup calls that the worker answers with a 'done' message (all but 'preload', 'forget' and 'frame'). */
type Call = Extract<ToWorker, { id: number }>
type Spread<T> = T extends unknown ? Omit<T, 'id'> : never

/**
 * The main-thread side of the worker path (vision/visionPath): the same setup calls as
 * VisionModels, sent to the models in a dedicated Web Worker. Camera frames go with `send`;
 * their results come back to `onFrame`.
 */
export class WorkerModels implements ModelHost {
  readonly path = 'worker'
  /**
   * Gets each frame result, with the time the two messages took (the frame to the worker and
   * the result back): the round trip on this thread's clock minus the time in the worker, ms.
   */
  onFrame: (result: WorkerFrame, messageMs: number) => void = (result) => result.mask?.close()
  /** Gets the things of a frame whose job ran the object model, after its `onFrame`. */
  onObjects: (result: WorkerObjects) => void = () => {}
  private readonly worker: Worker
  /** When the frame in the worker was sent (one at a time, see visionPath.FrameGate). */
  private sentAt = 0
  private nextId = 1
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
  /** Gets the download progress of the call that downloads now (init, setPose). */
  private onProgress?: (fraction: number) => void

  constructor(private readonly options: ModelOptions) {
    // A file of the game's own origin (CSP worker-src 'self'), a module worker (vite.config.ts worker.format)
    this.worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'frame') {
        this.onFrame(data, performance.now() - this.sentAt - data.workerMs)
      } else if (data.type === 'objects') {
        this.onObjects(data)
      } else if (data.type === 'progress') {
        this.onProgress?.(data.fraction)
      } else {
        const call = this.pending.get(data.id)
        this.pending.delete(data.id)
        if (data.error === undefined) call?.resolve(data.value)
        else call?.reject(new Error(data.error))
      }
    }
    // The script did not load or start (no module workers, for example): every open call fails,
    // so CameraVision.init takes the main-thread path
    this.worker.onerror = (event) => {
      event.preventDefault()
      this.failAll(new Error(`Vision worker: ${event.message || 'did not start'}`))
    }
  }

  private call<T>(message: Spread<Call>, transfer: Transferable[] = []): Promise<T> {
    const id = this.nextId++
    // Not Promise.withResolvers: Chrome before 119 and Safari before 17.4 run this path too
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
      this.worker.postMessage({ ...message, id }, transfer)
    })
  }

  private failAll(error: Error): void {
    for (const call of this.pending.values()) call.reject(error)
    this.pending.clear()
  }

  /** The worker picks its delegate (visionPath.workerDelegate) and loads what every model needs. */
  init(onProgress?: (fraction: number) => void): Promise<Delegate> {
    this.onProgress = onProgress
    return this.call({ type: 'init', options: this.options })
  }

  preloadPose(): void {
    const message: ToWorker = { type: 'preload' }
    this.worker.postMessage(message)
  }

  setPose(count: number, spare: boolean, masks: boolean, onProgress?: (fraction: number) => void): Promise<PoseSetup> {
    this.onProgress = onProgress
    return this.call({ type: 'pose', count, spare, masks })
  }

  setMasks(on: boolean): Promise<void> {
    return this.call({ type: 'masks', on })
  }

  loadHands(count: number): Promise<Delegate | '-'> {
    return this.call({ type: 'hands', count })
  }

  loadFaces(kind: FaceKind): Promise<Delegate | '-'> {
    return this.call({ type: 'faces', kind })
  }

  loadObjects(): Promise<Delegate | '-'> {
    return this.call({ type: 'objects' })
  }

  loadToy(): Promise<Delegate | '-'> {
    return this.call({ type: 'toy' })
  }

  loadClothes(): Promise<Delegate | '-'> {
    return this.call({ type: 'clothes' })
  }

  /** TF.js and MoveNet load in the worker, with the WebGL2 of its OffscreenCanvas. */
  loadParty(count: number): Promise<string> {
    return this.call({ type: 'party', count })
  }

  /** The picture goes to the worker as an ImageBitmap; the worker runs the model between two frames. */
  async cutToy(picture: HTMLCanvasElement, x: number, y: number): Promise<ToyMask | null> {
    const bitmap = await createImageBitmap(picture)
    return this.call({ type: 'cut', bitmap, x, y }, [bitmap])
  }

  /** Moves the camera frame to the worker; the result comes back to `onFrame`. */
  send(bitmap: ImageBitmap, job: FrameJob, generation: number): void {
    const message: ToWorker = { type: 'frame', bitmap, job, generation }
    this.sentAt = performance.now()
    this.worker.postMessage(message, [bitmap])
  }

  forget(): void {
    const message: ToWorker = { type: 'forget' }
    this.worker.postMessage(message)
  }

  /** Stops the worker; the models and their GPU memory go with it. */
  destroy(): void {
    this.worker.terminate()
    this.failAll(new Error('Vision worker stopped'))
  }
}
