import type * as VisionTasks from '@mediapipe/tasks-vision'
import type { FilesetResolver } from '@mediapipe/tasks-vision'

declare const __MEDIAPIPE_VERSION__: string

/** MediaPipe's WasmFileset; the package declares it but does not export it. */
export type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>

export type Delegate = 'GPU' | 'CPU'

/**
 * How the models of this thread start. The worker (vision/vision.worker) sets it before the
 * first model loads: it is a module worker, so it needs the ES module WASM loader, and
 * without WebGL2 in the worker the models go straight to the CPU.
 */
export const visionRuntime = {
  /** Try the GPU delegate first; false: the CPU only. */
  gpu: true,
  /** Load the ES module WASM loader (`vision_wasm_module_internal.js`), for module workers. */
  module: false
}

let fileset: Promise<VisionFileset> | undefined

/**
 * The MediaPipe code (about 130 KB) is a chunk of its own: it loads with the models, not
 * with the menu. The detectors take their classes from it.
 */
export function loadVisionTasks(): Promise<typeof VisionTasks> {
  return import('@mediapipe/tasks-vision')
}

// One WASM fileset shared by all models of this thread. The game serves the WASM files itself
// (vite.config.ts copies them from the installed package), so the JS API and the WASM binary
// always match and no file comes from another site (PRIVACY.md). The version in the path is
// the cache key of the service worker.
export function getVisionFileset(): Promise<VisionFileset> {
  fileset ??= loadVisionTasks().then(async ({ FilesetResolver }) => {
    const files = await FilesetResolver.forVisionTasks(
      `${import.meta.env.BASE_URL}mediapipe/${__MEDIAPIPE_VERSION__}/wasm`, visionRuntime.module
    )
    // The package has no ES module build without SIMD: such a browser uses the main thread
    if (visionRuntime.module && files.wasmLoaderPath.includes('nosimd')) throw new Error('No WASM SIMD for the module loader')
    return files
  })
  return fileset
}

/**
 * Makes a MediaPipe task on the GPU, or on the CPU when the GPU cannot start (old GPUs,
 * blocked WebGL) or this thread has no GPU (`visionRuntime.gpu`). `forceCpu` skips the GPU.
 */
export async function createTask<T>(
  create: (delegate: Delegate) => Promise<T>, name: string, forceCpu = false
): Promise<{ task: T; delegate: Delegate }> {
  if (visionRuntime.gpu && !forceCpu) {
    try {
      return { task: await create('GPU'), delegate: 'GPU' }
    } catch (error) {
      console.warn(`${name} on GPU failed, using CPU`, error)
    }
  }
  return { task: await create('CPU'), delegate: 'CPU' }
}
