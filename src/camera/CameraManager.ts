import { settings } from '../game/settings'
import { visionStats } from '../vision/VisionStats'
import { blurNotice } from './blurNote'
import { CameraControls, trackingQuality } from './controls'

/** Size of the copy of the camera picture that the exposure control reads its brightness from. */
const LUMA_W = 16
const LUMA_H = 12

/** Zoom the camera can do itself; `min` is its widest view. */
export interface CameraZoom {
  min: number
  max: number
}

/** Why the camera did not start. `cancelled`: stop() came before the camera was ready. */
export type CameraProblem = 'blocked' | 'missing' | 'busy' | 'cancelled'

export class CameraError extends Error {
  constructor(readonly problem: CameraProblem, message: string) {
    super(message)
  }
}

/**
 * Mirror off: the camera picture turned left to right before anything reads it. The whole
 * game mirrors the camera picture (the screen works like a mirror), so a picture that is
 * already turned shows the room as the camera sees it. The models then also see the turned
 * picture, so the points of the body stay where the screen shows the body.
 */
interface Unmirror {
  output: MediaStream
  stop: () => void
}

/** True when the device has two or more cameras, for example a phone with a front and a back camera. */
export async function hasTwoCameras(): Promise<boolean> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices.filter((d) => d.kind === 'videoinput').length >= 2
  } catch {
    return false
  }
}

export class CameraManager {
  private video: HTMLVideoElement
  private stream: MediaStream | null = null
  private unmirror: Unmirror | null = null
  /** Counts start() and stop() calls, so a start that ends after a stop turns its camera off again. */
  private generation = 0
  /** Set when the camera can zoom by itself (many phones, some webcams). */
  zoom: CameraZoom | null = null
  /** Camera settings of the running track (camera/controls). */
  private controls: CameraControls | null = null
  /** The small copy for the brightness; made the first time the exposure control needs it. */
  private luma: CanvasRenderingContext2D | null = null

  constructor(videoElement: HTMLVideoElement) {
    this.video = videoElement
  }

  /**
   * `width`: the camera width to ask for; more pixels keep a zoomed-in view sharp. The
   * Settings screen picks the front or back camera and the mirror (game/settings).
   */
  async start(width = 640): Promise<void> {
    const generation = ++this.generation
    const { camera, mirror } = settings.get()
    let stream: MediaStream
    let format: MediaTrackConstraints
    try {
      // On a landscape screen a 4:3 picture loses a quarter of its height to the cover
      // fit, which cuts off heads and feet; a 16:9 picture fills the screen. Portrait
      // keeps 4:3: phones turn it into 3:4, which already shows the whole body height.
      const wide = innerWidth > innerHeight
      format = {
        width: { ideal: width },
        height: { ideal: Math.round(width * (wide ? 9 / 16 : 3 / 4)) },
        aspectRatio: { ideal: wide ? 16 / 9 : 4 / 3 },
        // Some cameras pick 15 fps by default; ask for 30 so pose can run 30 times a second
        frameRate: { ideal: 30 }
      }
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          // `ideal`: a device with one camera uses it, whichever way it faces
          facingMode: { ideal: camera === 'back' ? 'environment' : 'user' },
          ...format
        },
        audio: false
      })
    } catch (error) {
      if (error instanceof DOMException) {
        if (error.name === 'NotAllowedError') {
          throw new CameraError('blocked', 'The camera is blocked.')
        }
        if (error.name === 'NotFoundError') {
          throw new CameraError('missing', 'No camera was found. Connect a camera, then try again.')
        }
      }
      throw new CameraError('busy', 'The camera could not start. Close other apps that use the camera, then try again.')
    }
    // The player went back, or the start took too long, while the camera turned on
    if (generation !== this.generation) {
      stream.getTracks().forEach(track => track.stop())
      throw new CameraError('cancelled', 'The camera start was cancelled.')
    }
    this.stream = stream
    try {
      this.unmirror = mirror ? null : await unmirrored(stream)
      if (generation !== this.generation) throw new CameraError('cancelled', 'The camera start was cancelled.')
      this.video.srcObject = this.unmirror?.output ?? this.stream
      this.zoom = null
      // White balance, power, frame rate, exposure and the blur note: only what the camera offers
      const controls = new CameraControls(this.stream.getVideoTracks()[0], format, blurNotice)
      this.controls = controls
      await controls.start()
      if (generation !== this.generation) throw new CameraError('cancelled', 'The camera start was cancelled.')
      const range = controls.zoomRange
      if (range) {
        this.zoom = { min: range.min, max: range.max }
        // Start from the widest view the camera has
        await controls.setZoom(range.min).catch(() => {})
      }
      this.showControls()
      await this.video.play()
      this.video.classList.add('visible')
    } catch (error) {
      this.stop()
      if (error instanceof CameraError) throw error
      throw new CameraError('busy', 'The camera could not start. Close other apps that use the camera, then try again.')
    }
  }

  /** Zooms the camera itself; `ratio` 1 is its widest view. */
  async setZoom(ratio: number): Promise<void> {
    if (!this.controls || !this.zoom) return
    await this.controls.setZoom(Math.min(this.zoom.max, this.zoom.min * ratio))
  }

  /**
   * Call once per pose frame. In a dim room with weak tracking the camera gets a little more
   * light, where it lets the page set its exposure (camera/controls, EXPOSURE).
   */
  observe(people: Parameters<typeof trackingQuality>[0], hands?: readonly unknown[]): void {
    this.controls?.observe(performance.now(), trackingQuality(people, hands), this.brightness)
      ?.then(() => this.showControls(), () => {})
  }

  /** Mean luma of the picture, 0-1, from a 16 x 12 copy in memory. Never saved or sent. */
  private brightness = (): number => {
    if (this.video.readyState < 2) return NaN
    this.luma ??= Object.assign(document.createElement('canvas'), { width: LUMA_W, height: LUMA_H })
      .getContext('2d', { willReadFrequently: true })
    if (!this.luma) return NaN
    this.luma.drawImage(this.video, 0, 0, LUMA_W, LUMA_H)
    const pixels = this.luma.getImageData(0, 0, LUMA_W, LUMA_H).data
    let sum = 0
    for (let i = 0; i < pixels.length; i += 4) sum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]
    return sum / (LUMA_W * LUMA_H * 255)
  }

  /** The `camera settings` line of the `?stats` overlay. */
  private showControls(): void {
    if (visionStats.enabled && this.controls) visionStats.cameraSettings = this.controls.summary()
  }

  stop(): void {
    this.generation++
    this.controls = null
    this.unmirror?.stop()
    this.unmirror = null
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop())
      this.stream = null
    }
    this.video.classList.remove('visible')
  }

  getVideoElement(): HTMLVideoElement {
    return this.video
  }

  isReady(): boolean {
    return this.video.readyState >= 2
  }
}

/**
 * The camera stream turned left to right: a hidden video plays the camera, and each new
 * camera frame is drawn turned into a canvas whose stream the game reads.
 */
async function unmirrored(stream: MediaStream): Promise<Unmirror> {
  const source = document.createElement('video')
  source.muted = true
  source.playsInline = true
  source.srcObject = stream
  await source.play()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  let running = true
  let frame = 0
  const withFrames = 'requestVideoFrameCallback' in source
  const draw = (): void => {
    if (!running) return
    const w = source.videoWidth
    const h = source.videoHeight
    // A phone that turns gives the camera picture a new shape
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.setTransform(-1, 0, 0, 1, w, 0)
    ctx.drawImage(source, 0, 0, w, h)
    frame = withFrames ? source.requestVideoFrameCallback(draw) : requestAnimationFrame(draw)
  }
  draw()
  const output = canvas.captureStream(30)
  return {
    output,
    stop: () => {
      running = false
      if (withFrames) source.cancelVideoFrameCallback(frame)
      else cancelAnimationFrame(frame)
      output.getTracks().forEach((track) => track.stop())
      source.srcObject = null
    }
  }
}
