/** Zoom the camera can do itself; `min` is its widest view. */
export interface CameraZoom {
  min: number
  max: number
}

export class CameraManager {
  private video: HTMLVideoElement
  private stream: MediaStream | null = null
  /** Set when the camera can zoom by itself (many phones, some webcams). */
  zoom: CameraZoom | null = null

  constructor(videoElement: HTMLVideoElement) {
    this.video = videoElement
  }

  /** `width`: the camera width to ask for; more pixels keep a zoomed-in view sharp. */
  async start(width = 640): Promise<void> {
    try {
      // On a landscape screen a 4:3 picture loses a quarter of its height to the cover
      // fit, which cuts off heads and feet; a 16:9 picture fills the screen. Portrait
      // keeps 4:3: phones turn it into 3:4, which already shows the whole body height.
      const wide = innerWidth > innerHeight
      this.stream = await navigator.mediaDevices.getUserMedia({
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
    } catch (error) {
      if (error instanceof DOMException) {
        if (error.name === 'NotAllowedError') {
          throw new Error('The camera is blocked. Allow camera access in the browser settings, then try again.')
        }
        if (error.name === 'NotFoundError') {
          throw new Error('No camera was found. Connect a camera, then try again.')
        }
      }
      throw new Error('The camera could not start. Close other apps that use the camera, then try again.')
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
