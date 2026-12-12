import type * as VisionTasks from '@mediapipe/tasks-vision'
import type { FilesetResolver } from '@mediapipe/tasks-vision'

declare const __MEDIAPIPE_VERSION__: string

/** MediaPipe's WasmFileset; the package declares it but does not export it. */
export type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>

let fileset: Promise<VisionFileset> | undefined

/**
 * The MediaPipe code (about 130 KB) is a chunk of its own: it loads with the models, not
 * with the menu. The detectors take their classes from it.
 */
export function loadVisionTasks(): Promise<typeof VisionTasks> {
  return import('@mediapipe/tasks-vision')
}

// One WASM fileset shared by pose and segmentation. The game serves the WASM files itself
// (vite.config.ts copies them from the installed package), so the JS API and the WASM binary
// always match and no file comes from another site (PRIVACY.md). The version in the path is
// the cache key of the service worker.
export function getVisionFileset(): Promise<VisionFileset> {
  fileset ??= loadVisionTasks().then(({ FilesetResolver }) => FilesetResolver.forVisionTasks(
    `${import.meta.env.BASE_URL}mediapipe/${__MEDIAPIPE_VERSION__}/wasm`
  ))
  return fileset
}
