import { FilesetResolver } from '@mediapipe/tasks-vision'

declare const __MEDIAPIPE_VERSION__: string

/** MediaPipe's WasmFileset; the package declares it but does not export it. */
export type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>

let fileset: Promise<VisionFileset> | undefined

// One WASM fileset shared by pose and segmentation, pinned to the installed
// package version so the JS API and the WASM binary always match.
export function getVisionFileset(): Promise<VisionFileset> {
  fileset ??= FilesetResolver.forVisionTasks(
    `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${__MEDIAPIPE_VERSION__}/wasm`
  )
  return fileset
}
