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

export class CameraManager {
  private video: HTMLVideoElement
  private stream: MediaStream | null = null
  /** Counts start() and stop() calls, so a start that ends after a stop turns its camera off again. */
  private generation = 0
  /** Set when the camera can zoom by itself (many phones, some webcams). */
  zoom: CameraZoom | null = null

  constructor(videoElement: HTMLVideoElement) {
    this.video = videoElement
  }

  /** `width`: the camera width to ask for; more pixels keep a zoomed-in view sharp. */
  async start(width = 640): Promise<void> {
    const generation = ++this.generation
    let stream: MediaStream
    try {
      // On a landscape screen a 4:3 picture loses a quarter of its height to the cover
      // fit, which cuts off heads and feet; a 16:9 picture fills the screen. Portrait
      // keeps 4:3: phones turn it into 3:4, which already shows the whole body height.
      const wide = innerWidth > innerHeight
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: width },
          height: { ideal: Math.round(width * (wide ? 9 / 16 : 3 / 4)) },
          aspectRatio: { ideal: wide ? 16 / 9 : 4 / 3 },
          // Some cameras pick 15 fps by default; ask for 30 so pose can run 30 times a second
          frameRate: { ideal: 30 }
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
      this.video.srcObject = this.stream
      this.zoom = null
      const track = this.stream.getVideoTracks()[0]
      // Not in every browser's types yet: zoom is part of the Image Capture spec
      const range = track.getCapabilities?.() as { zoom?: { min: number; max: number } } | undefined
      if (range?.zoom && range.zoom.max > range.zoom.min) {
        this.zoom = { min: range.zoom.min, max: range.zoom.max }
        // Start from the widest view the camera has
        await track.applyConstraints({ advanced: [{ zoom: range.zoom.min } as MediaTrackConstraintSet] }).catch(() => {})
      }
      await this.video.play()
      this.video.classList.add('visible')
    } catch {
      this.stop()
      throw new CameraError('busy', 'The camera could not start. Close other apps that use the camera, then try again.')
    }
  }

  /** Zooms the camera itself; `ratio` 1 is its widest view. */
  async setZoom(ratio: number): Promise<void> {
    const track = this.stream?.getVideoTracks()[0]
    if (!track || !this.zoom) return
    const value = Math.min(this.zoom.max, this.zoom.min * ratio)
    await track.applyConstraints({ advanced: [{ zoom: value } as MediaTrackConstraintSet] })
  }

  stop(): void {
    this.generation++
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
