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

// One WASM fileset shared by pose and segmentation, pinned to the installed
// package version so the JS API and the WASM binary always match.
export function getVisionFileset(): Promise<VisionFileset> {
  fileset ??= loadVisionTasks().then(({ FilesetResolver }) => FilesetResolver.forVisionTasks(
    `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${__MEDIAPIPE_VERSION__}/wasm`
  ))
  return fileset
}
