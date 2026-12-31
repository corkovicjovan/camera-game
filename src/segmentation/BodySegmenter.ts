import type { MPMask } from '@mediapipe/tasks-vision'
import { HAND, type TrackedHand } from '../pose/HandDetector'
import { LM, MIN_HAND_VISIBILITY, type Landmark, type PoseFrame, type TrackedPerson } from '../pose/PoseDetector'
import { imageSize } from '../vision/image'
import type { ClothesPainter } from './ClothesPainter'
import { maskSize, writeMasks } from './maskPixels'

/** Width of the low-res silhouette; upscaling it with smoothing gives a soft glow for free. */
const GLOW_WIDTH = 64

/** Keep the last cut-out this long when no one is found, so a missed frame does not blink. */
const HOLD_MS = 200

/**
 * Width of the silhouette drawn from the pose or hand points; the upscale to the camera
 * size softens its edges, so the cut-out of Camera mode gets a soft edge for free.
 */
const FIGURE_WIDTH = 128
/**
 * The drawn figure, in torso lengths (shoulders to hips): limb thickness, from the first
 * point to the second, and the head and hand radius.
 */
const LIMBS: readonly (readonly [number, number, number])[] = [
  [LM.leftShoulder, LM.leftElbow, 0.26], [LM.leftElbow, LM.leftWrist, 0.22],
  [LM.rightShoulder, LM.rightElbow, 0.26], [LM.rightElbow, LM.rightWrist, 0.22],
  [LM.leftHip, LM.leftKnee, 0.36], [LM.leftKnee, LM.leftAnkle, 0.28], [LM.leftAnkle, LM.leftFootIndex, 0.18],
  [LM.rightHip, LM.rightKnee, 0.36], [LM.rightKnee, LM.rightAnkle, 0.28], [LM.rightAnkle, LM.rightFootIndex, 0.18]
]
const TORSO_EDGE = 0.3
const NECK = 0.24
const HEAD = 0.32
const HAND_RADIUS = 0.13
/** A hand drawn from its points, in palm lengths (wrist to middle knuckle): finger and palm edge thickness. */
const FINGER = 0.3
const PALM_EDGE = 0.45
/** The points of each finger, from the wrist out; the knuckles also outline the palm. */
const FINGERS: readonly (readonly number[])[] = [
  [HAND.wrist, HAND.thumbBase, HAND.thumbKnuckle, 3, HAND.thumbTip],
  [HAND.indexKnuckle, 6, 7, HAND.indexTip],
  [HAND.middleKnuckle, 10, 11, HAND.middleTip],
  [HAND.ringKnuckle, 14, 15, HAND.ringTip],
  [HAND.pinkyKnuckle, 18, 19, HAND.pinkyTip]
]
const PALM = [HAND.wrist, HAND.thumbBase, HAND.indexKnuckle, HAND.middleKnuckle, HAND.ringKnuckle, HAND.pinkyKnuckle]

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context for segmentation')
  return ctx
}

/**
 * Cuts the players out of the camera frame. The silhouettes come from the pose model
 * (one mask per person), so no second model has to run and the cut-out always matches
 * the pose points of the same frame.
 */
export class BodySegmenter {
  /** The players cut out of the camera frame (not mirrored, camera resolution). */
  readonly bodyCanvas = document.createElement('canvas')
  /** Small white silhouette of the players, for glow effects. */
  readonly glowCanvas = document.createElement('canvas')

  /** The corresponding pose frame; the shell adds player slots before rendering. */
  frame?: PoseFrame
  /** Two small masks stacked vertically, in frame.maskIds order. */
  maskAtlas: HTMLCanvasElement | null = null
  private readonly bodyCtx = context2d(this.bodyCanvas)
  private readonly glowCtx = context2d(this.glowCanvas)
  private readonly maskCanvas = document.createElement('canvas')
  private readonly maskCtx = context2d(this.maskCanvas)
  private maskImage: ImageData | null = null
  private maskPixels: Uint32Array | null = null
  private lastMaskAt = 0
  /** "Paint my shirt" and "Team shirts" (segmentation/clothes); set while a game paints clothes. */
  painter: ClothesPainter | null = null
  /** BodyLayers.revision: counts the writes and clears of bodyCanvas and glowCanvas. */
  revision = 0

  constructor() {
    // Empty until the first mask arrives, so nothing is drawn before then
    this.bodyCanvas.width = 0
    this.glowCanvas.width = 0
  }

  /**
   * Updates bodyCanvas and glowCanvas from this frame's masks (one per person). `image`
   * is the picture the model saw: the video, or the view cut out of it.
   */
  update(masks: readonly MPMask[], image: HTMLVideoElement | HTMLCanvasElement, timestamp: number): void {
    if (this.noMask(masks.length > 0, timestamp)) return
    this.writeMask(masks)
    this.compose(image, this.maskCanvas, masks.length === 2)
  }

  /**
   * The same from the worker (vision/visionPath): `mask` is the silhouette picture that the
   * worker made from this frame's masks (segmentation/maskPixels), null when it found nobody.
   * The layers take it over; it is closed here.
   */
  updateFromWorker(mask: ImageBitmap | null, image: HTMLVideoElement | HTMLCanvasElement, timestamp: number): void {
    if (this.noMask(mask !== null, timestamp) || !mask) return
    try {
      if (this.frame?.maskIds?.length === 2) {
        // Keep just the small atlas for games that request separate players, not the bitmap.
        if (this.maskCanvas.width !== mask.width || this.maskCanvas.height !== mask.height) {
          this.maskCanvas.width = mask.width
          this.maskCanvas.height = mask.height
          this.maskImage = null
        }
        this.maskCtx.globalCompositeOperation = 'copy'
        this.maskCtx.drawImage(mask, 0, 0)
        this.maskCtx.globalCompositeOperation = 'source-over'
        this.compose(image, this.maskCanvas, true)
      } else this.compose(image, mask)
    } finally {
      mask.close()
    }
  }

  /** No mask in this frame: keeps the last cut-out for HOLD_MS, then empties the layers. True when there is no mask. */
  private noMask(found: boolean, timestamp: number): boolean {
    if (found) {
      this.lastMaskAt = timestamp
      return false
    }
    if (timestamp - this.lastMaskAt > HOLD_MS && this.bodyCanvas.width > 0) {
      this.bodyCanvas.width = this.glowCanvas.width = 0
      this.maskAtlas = null
      this.revision++
    }
    return true
  }

  /**
   * Lite profile, no masks: the layers come from the pose points instead. The mask is a
   * figure drawn from the points (round limbs, a torso, a head). `camera` (Camera mode) cuts
   * the players out of the view with it; else bodyCanvas is the figure, whose shape is all
   * that Shadow mode uses.
   */
  figures(people: readonly TrackedPerson[], image: HTMLVideoElement | HTMLCanvasElement, camera: boolean): void {
    const ctx = this.figureMask(image)
    for (const person of people) drawFigure(ctx, person.landmarks, this.maskCanvas.width, this.maskCanvas.height)
    this.fromFigure(image, camera)
  }

  /**
   * Games without the pose model (the hands only): the mask is drawn from the hand points,
   * so Camera mode shows the hands cut out of the view, never the room behind them.
   */
  hands(hands: readonly TrackedHand[], image: HTMLVideoElement | HTMLCanvasElement, camera: boolean): void {
    const ctx = this.figureMask(image)
    for (const hand of hands) drawHand(ctx, hand.landmarks, this.maskCanvas.width, this.maskCanvas.height)
    this.fromFigure(image, camera)
  }

  /** Clears the small mask canvas for a figure drawn from points, at the aspect of `image`. */
  private figureMask(image: HTMLVideoElement | HTMLCanvasElement): CanvasRenderingContext2D {
    this.maskAtlas = null
    const { width, height } = imageSize(image)
    const w = FIGURE_WIDTH
    const h = Math.round((w * height) / width)
    if (this.maskCanvas.width !== w || this.maskCanvas.height !== h) {
      this.maskCanvas.width = w
      this.maskCanvas.height = h
      this.maskImage = null
    }
    const ctx = this.maskCtx
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = ctx.strokeStyle = 'white'
    ctx.lineCap = ctx.lineJoin = 'round'
    return ctx
  }

  /** The layers from the figure in the mask canvas: the cut-out (Camera mode), or the figure itself. */
  private fromFigure(image: HTMLVideoElement | HTMLCanvasElement, camera: boolean): void {
    if (camera) {
      this.compose(image, this.maskCanvas)
      return
    }
    const { width, height } = imageSize(image)
    const { width: w, height: h } = this.maskCanvas
    if (this.bodyCanvas.width !== w || this.bodyCanvas.height !== h) {
      this.bodyCanvas.width = w
      this.bodyCanvas.height = h
    }
    this.bodyCtx.globalCompositeOperation = 'copy'
    this.bodyCtx.drawImage(this.maskCanvas, 0, 0)
    const glowHeight = Math.round((GLOW_WIDTH * height) / width)
    if (this.glowCanvas.width !== GLOW_WIDTH || this.glowCanvas.height !== glowHeight) {
      this.glowCanvas.width = GLOW_WIDTH
      this.glowCanvas.height = glowHeight
    }
    this.glowCtx.globalCompositeOperation = 'copy'
    this.glowCtx.drawImage(this.maskCanvas, 0, 0, GLOW_WIDTH, glowHeight)
    this.revision++
  }

  /** Sizes the layers to the picture the model saw. */
  private fit(image: HTMLVideoElement | HTMLCanvasElement): { width: number; height: number } {
    const { width, height } = imageSize(image)
    if (this.bodyCanvas.width !== width || this.bodyCanvas.height !== height) {
      this.bodyCanvas.width = width
      this.bodyCanvas.height = height
      this.glowCanvas.width = GLOW_WIDTH
      this.glowCanvas.height = Math.round((GLOW_WIDTH * height) / width)
    }
    return { width, height }
  }

  /** Confidence -> white pixels with soft alpha; with several people the most opaque wins. */
  private writeMask(masks: readonly MPMask[]): void {
    const { width, height } = masks[0]
    const { step, width: maskWidth, height: maskHeight } = maskSize(width, height, masks.length)
    if (!this.maskImage || this.maskImage.width !== maskWidth || this.maskImage.height !== maskHeight) {
      this.maskCanvas.width = maskWidth
      this.maskCanvas.height = maskHeight
      this.maskImage = this.maskCtx.createImageData(maskWidth, maskHeight)
      this.maskPixels = new Uint32Array(this.maskImage.data.buffer)
    }
    writeMasks(this.maskPixels!, masks, width, height, step)
    this.maskCtx.putImageData(this.maskImage!, 0, 0)
  }

  /** Cuts the players out of the video with the mask picture, all on the GPU via compositing. */
  private compose(image: HTMLVideoElement | HTMLCanvasElement, mask: HTMLCanvasElement | ImageBitmap, pair = false): void {
    const { width, height } = this.fit(image)
    this.maskAtlas = pair ? this.maskCanvas : null
    const body = this.bodyCtx
    body.globalCompositeOperation = 'copy'
    if (pair) {
      const h = mask.height / 2
      body.drawImage(mask, 0, 0, mask.width, h, 0, 0, width, height)
      body.globalCompositeOperation = 'lighter'
      body.drawImage(mask, 0, h, mask.width, h, 0, 0, width, height)
    } else body.drawImage(mask, 0, 0, width, height)
    this.glowCtx.globalCompositeOperation = 'copy'
    this.glowCtx.drawImage(pair ? this.bodyCanvas : mask, 0, 0, this.glowCanvas.width, this.glowCanvas.height)

    body.globalCompositeOperation = 'source-in'
    body.drawImage(image, 0, 0, width, height)
    this.painter?.draw(body, width, height, this.lastMaskAt)
    this.revision++
  }
}

/**
 * One person as a filled figure in a w x h picture of the view. The points are mirrored
 * (x = 0 is the left of the screen); the layers are not, so x flips here.
 */
function drawFigure(ctx: CanvasRenderingContext2D, lm: readonly Landmark[], w: number, h: number): void {
  const seen = (i: number): boolean => lm[i].visibility >= MIN_HAND_VISIBILITY
  const x = (i: number): number => (1 - lm[i].x) * w
  const y = (i: number): number => lm[i].y * h
  const shoulders = seen(LM.leftShoulder) && seen(LM.rightShoulder)
  if (!shoulders) return
  const neckX = (x(LM.leftShoulder) + x(LM.rightShoulder)) / 2
  const neckY = (y(LM.leftShoulder) + y(LM.rightShoulder)) / 2
  const hips = seen(LM.leftHip) && seen(LM.rightHip)
  // The torso length sets the size of everything; without hips the shoulder width stands in
  const torso = hips
    ? Math.hypot((x(LM.leftHip) + x(LM.rightHip)) / 2 - neckX, (y(LM.leftHip) + y(LM.rightHip)) / 2 - neckY)
    : Math.hypot(x(LM.leftShoulder) - x(LM.rightShoulder), y(LM.leftShoulder) - y(LM.rightShoulder)) * 1.4
  if (!(torso > 0)) return

  ctx.lineWidth = torso * TORSO_EDGE
  ctx.beginPath()
  ctx.moveTo(x(LM.leftShoulder), y(LM.leftShoulder))
  ctx.lineTo(x(LM.rightShoulder), y(LM.rightShoulder))
  if (hips) {
    ctx.lineTo(x(LM.rightHip), y(LM.rightHip))
    ctx.lineTo(x(LM.leftHip), y(LM.leftHip))
  }
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  for (const [a, b, thickness] of LIMBS) {
    if (!seen(a) || !seen(b)) continue
    ctx.lineWidth = torso * thickness
    ctx.beginPath()
    ctx.moveTo(x(a), y(a))
    ctx.lineTo(x(b), y(b))
    ctx.stroke()
  }
  for (const wrist of [LM.leftWrist, LM.rightWrist]) {
    if (!seen(wrist)) continue
    ctx.beginPath()
    ctx.arc(x(wrist), y(wrist), torso * HAND_RADIUS, 0, Math.PI * 2)
    ctx.fill()
  }
  if (seen(LM.nose)) {
    ctx.lineWidth = torso * NECK
    ctx.beginPath()
    ctx.moveTo(neckX, neckY)
    ctx.lineTo(x(LM.nose), y(LM.nose))
    ctx.stroke()
    ctx.beginPath()
    // The nose is low in the head: its middle is a little higher
    ctx.arc(x(LM.nose), y(LM.nose) - torso * HEAD * 0.3, torso * HEAD, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** One hand as a filled shape (a palm and round fingers), mirrored like `drawFigure`. */
function drawHand(ctx: CanvasRenderingContext2D, lm: readonly Landmark[], w: number, h: number): void {
  const x = (i: number): number => (1 - lm[i].x) * w
  const y = (i: number): number => lm[i].y * h
  const palm = Math.hypot(x(HAND.middleKnuckle) - x(HAND.wrist), y(HAND.middleKnuckle) - y(HAND.wrist))
  if (!(palm > 0)) return

  ctx.lineWidth = palm * PALM_EDGE
  ctx.beginPath()
  for (const i of PALM) ctx.lineTo(x(i), y(i))
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.lineWidth = palm * FINGER
  ctx.beginPath()
  for (const finger of FINGERS) {
    ctx.moveTo(x(finger[0]), y(finger[0]))
    for (let i = 1; i < finger.length; i++) ctx.lineTo(x(finger[i]), y(finger[i]))
  }
  ctx.stroke()
}
