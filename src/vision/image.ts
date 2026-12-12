/**
 * The pictures the models read: on the main thread the video or a canvas, in the worker an
 * ImageBitmap of the camera frame (vision/visionPath) or an OffscreenCanvas.
 */
export type VisionImage = HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas
export type Any2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** Width and height in pixels; a video gives the size of its camera frame. */
export function imageSize(image: VisionImage): { width: number; height: number } {
  return 'videoWidth' in image
    ? { width: image.videoWidth, height: image.videoHeight }
    : { width: image.width, height: image.height }
}

/** A canvas of this thread: a page canvas, or an OffscreenCanvas in the worker (no `document` there). */
export function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof document === 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** The 2D context of a canvas of either kind. */
export function context2d(canvas: AnyCanvas, options?: CanvasRenderingContext2DSettings): Any2D | null {
  return canvas.getContext('2d', options) as Any2D | null
}
