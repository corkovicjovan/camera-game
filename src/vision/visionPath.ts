// i18n-ignore-file: the reasons are `?stats` text for developers, in English

/**
 * Where the camera models run: in a Web Worker (a second thread), so the game draws smoothly
 * while a model runs, or on the main thread, as before. The choice is made once, when the
 * models load (CameraVision.init). Both paths stay in the code: old browsers (Safari 16.3 and
 * older, iOS 15) have no OffscreenCanvas in a worker, and `?vision=main` in the address forces
 * the main thread, for the real-phone comparison (TESTING.md).
 *
 * No DOM at import time, so `node --test` can test it (scripts/vision.test.mjs).
 */
export type VisionPath = 'worker' | 'main'

/** What the browser offers for the worker path. */
export interface PathSupport {
  /** `Worker`: a dedicated Web Worker. */
  worker: boolean
  /** `OffscreenCanvas`: a canvas without a page, for the GPU and the 2D copies in the worker. */
  offscreenCanvas: boolean
  /** `createImageBitmap`: the camera frame goes to the worker as an ImageBitmap, moved, not copied. */
  imageBitmap: boolean
}

/** The path, and why the main thread when it is the main thread (for `?stats`). */
export interface PathChoice {
  path: VisionPath
  reason: string
}

/** `forced`: the `?vision=` value of the address; 'main' forces the main thread. */
export function chooseVisionPath(forced: string | null, support: PathSupport): PathChoice {
  if (forced === 'main') return { path: 'main', reason: '?vision=main' }
  if (!support.worker) return { path: 'main', reason: 'no Worker' }
  if (!support.offscreenCanvas) return { path: 'main', reason: 'no OffscreenCanvas' }
  if (!support.imageBitmap) return { path: 'main', reason: 'no createImageBitmap' }
  return { path: 'worker', reason: '' }
}

/** What this browser offers; read on the main thread. */
export function browserSupport(): PathSupport {
  return {
    worker: typeof Worker === 'function',
    offscreenCanvas: typeof OffscreenCanvas === 'function',
    imageBitmap: typeof createImageBitmap === 'function'
  }
}

/**
 * The MediaPipe delegate in the worker: the GPU needs WebGL2 on an OffscreenCanvas there
 * (Safari 16, for example, has OffscreenCanvas but no WebGL in it). Without it the models
 * run on the CPU of the worker, which still keeps the main thread free.
 */
export function workerDelegate(webgl2: boolean): 'GPU' | 'CPU' {
  return webgl2 ? 'GPU' : 'CPU'
}

/** True when an OffscreenCanvas of this thread gives a WebGL2 context. */
export function hasWebGL2(): boolean {
  try {
    return typeof OffscreenCanvas === 'function' && new OffscreenCanvas(1, 1).getContext('webgl2') !== null
  } catch {
    return false
  }
}

/**
 * The object model (Show and Find, Feed the Monster) is an optional job: a kid holds a thing up
 * still for a while, so it need not run on every frame, and the moves of the body must not
 * wait for it. It takes at most this share of the model time...
 */
export const OBJECT_SHARE = 0.25
/** ...but runs no more often than this (ms between runs; about every 3rd frame at 30 fps)... */
export const MIN_OBJECT_MS = 100
/**
 * ...and never less often, however slow it is: a hold of a thing survives one missed run
 * (OBJECT_GAP_MS, 450 ms, in modes/showfind/ShowFindState), so two runs must fit in it.
 */
export const MAX_OBJECT_MS = 200

/** Ms from one object model run to the next, for an object model that takes `objectMs` (0: not measured yet). */
export function objectInterval(objectMs: number): number {
  return Math.min(MAX_OBJECT_MS, Math.max(MIN_OBJECT_MS, objectMs / OBJECT_SHARE))
}

/**
 * One camera frame at a time goes to the worker. A new camera frame that comes while the worker
 * still runs the models on the last one is dropped, not queued: a queue only adds latency.
 */
export class FrameGate {
  private busy = false
  /** Frames sent to the worker. */
  sent = 0
  /** Frames dropped because the worker was busy. */
  dropped = 0

  /** True when the worker is free: the frame goes, and the gate is busy until `done`. */
  tryStart(): boolean {
    if (this.busy) {
      this.dropped++
      return false
    }
    this.busy = true
    this.sent++
    return true
  }

  /** The worker sent its result back, or the frame never left. */
  done(): void {
    this.busy = false
  }

  get isBusy(): boolean {
    return this.busy
  }
}
