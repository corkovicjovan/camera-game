import type * as VisionTasks from '@mediapipe/tasks-vision'
import type { FilesetResolver } from '@mediapipe/tasks-vision'
import { warmFile } from './download'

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
/** The factory of the ES module WASM loader (visionRuntime.module), see getVisionFileset. */
let moduleFactory: unknown = null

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
    infoToConsoleInfo()
    const files = await FilesetResolver.forVisionTasks(
      `${import.meta.env.BASE_URL}mediapipe/${__MEDIAPIPE_VERSION__}/wasm`, visionRuntime.module
    )
    if (visionRuntime.module) {
      // The package has no ES module build without SIMD: such a browser uses the main thread
      if (files.wasmLoaderPath.includes('nosimd')) throw new Error('No WASM SIMD for the module loader')
      // MediaPipe imports the loader for each task, takes the factory it sets (self.ModuleFactory)
      // and then clears it. An ES module runs only once, so from the second task on the factory
      // would be missing: createTask sets it again. The URL is known only at run time.
      moduleFactory = (await import(/* @vite-ignore */ files.wasmLoaderPath) as { default: unknown }).default
    }
    return files
  })
  return fileset
}

/**
 * The part every camera game needs, whatever it looks for: the MediaPipe code and its WASM
 * (about 3 MB compressed). The first touch starts it (game/Game loadVision); the models of a
 * game load only when that game starts (CameraVision.open).
 */
export async function loadVisionRuntime(onProgress?: (fraction: number) => void): Promise<void> {
  const files = await getVisionFileset()
  await Promise.all([
    warmFile(files.wasmBinaryPath, onProgress),
    // The module loader has loaded already (getVisionFileset); the classic one loads per task
    visionRuntime.module ? null : warmFile(files.wasmLoaderPath)
  ])
}

/**
 * TensorFlow Lite in the MediaPipe WASM writes lines such as "INFO: Created TensorFlow Lite
 * XNNPACK delegate for CPU." to its error output, and the WASM loader sends that output to
 * console.error. They are no errors, so they go to console.info. Runs before the loader binds
 * console.error; other errors stay errors.
 */
function infoToConsoleInfo(): void {
  const error = console.error.bind(console)
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].startsWith('INFO: ')) console.info(...args)
    else error(...args)
  }
}

/** The task being made; the next one waits for it, see createTask. */
let creating: Promise<unknown> = Promise.resolve()

/**
 * Makes a MediaPipe task on the GPU, or on the CPU when the GPU cannot start (old GPUs,
 * blocked WebGL) or this thread has no GPU (`visionRuntime.gpu`). `forceCpu` skips the GPU.
 * One task at a time: MediaPipe passes the WASM factory through a global (self.ModuleFactory)
 * that it clears after each task, so two tasks made at once could miss it.
 */
export function createTask<T>(
  create: (delegate: Delegate) => Promise<T>, name: string, forceCpu = false
): Promise<{ task: T; delegate: Delegate }> {
  const next = creating.catch(() => {}).then(() => makeTask(create, name, forceCpu))
  creating = next
  return next
}

async function makeTask<T>(
  create: (delegate: Delegate) => Promise<T>, name: string, forceCpu: boolean
): Promise<{ task: T; delegate: Delegate }> {
  const scope = globalThis as { ModuleFactory?: unknown }
  if (visionRuntime.gpu && !forceCpu) {
    try {
      if (moduleFactory) scope.ModuleFactory = moduleFactory
      return { task: await create('GPU'), delegate: 'GPU' }
    } catch (error) {
      console.warn(`${name} on GPU failed, using CPU`, error)
    }
  }
  if (moduleFactory) scope.ModuleFactory = moduleFactory
  return { task: await create('CPU'), delegate: 'CPU' }
}
