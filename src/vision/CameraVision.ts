import { CameraManager } from '../camera/CameraManager'
import { HandDetector } from '../pose/HandDetector'
import type { FaceFinder } from '../pose/faces'
import { PoseDetector, type PoseFrame, type PoseModel } from '../pose/PoseDetector'
import { displayUsesMask } from '../renderer/player'
import { BodySegmenter } from '../segmentation/BodySegmenter'
import { FrameCropper } from './FrameCropper'
import { Framing } from './Framing'
import { liteAuto, liteOn, liteState, markSlow } from './lite'
import { VisionLoop } from './VisionLoop'
import type { VisionNeeds, VisionSource } from './VisionSource'
import { visionStats } from './VisionStats'

// Tuning switches for measuring (see the README): ?model=full, ?people=2, ?camera=1280
const params = new URLSearchParams(location.search)
const MODEL: PoseModel = params.get('model') === 'full' ? 'full' : 'lite'
/**
 * Look for at least this many people, to measure two players in a one-player game, or
 * to run the pose model next to the hand model in a hands-only game.
 */
const MIN_PEOPLE = Number(params.get('people')) || 0
const CAMERA_WIDTH = Number(params.get('camera')) || 0

/** Above this zoom the camera is asked for more pixels, so the zoomed view stays sharp. */
const SHARP_ZOOM = 1.3
/** Camera width in the Lite profile (vision/lite). */
const LITE_CAMERA_WIDTH = 480

export class CameraVision implements VisionSource {
  private readonly camera: CameraManager
  private readonly pose = new PoseDetector(MODEL)
  private readonly hands = new HandDetector()
  /** The face models by kind (VisionNeeds.faces); each one's code loads with it, the first time a game needs it. */
  private readonly faces = new Map<'boxes' | 'expressions', FaceFinder>()
  private readonly segmenter = new BodySegmenter()
  private readonly cropper = new FrameCropper()
  private onFrame: (frame: PoseFrame) => void = () => {}
  private readonly loop: VisionLoop
  private zoomBusy = false

  readonly layers = this.segmenter
  readonly framing = new Framing()

  constructor(private readonly video: HTMLVideoElement) {
    this.camera = new CameraManager(video)
    this.loop = new VisionLoop(video, this.pose, this.hands, this.segmenter, this.framing, this.cropper, (frame) => {
      this.onFrame(frame)
      this.syncCameraZoom()
      this.camera.observe(frame.people, frame.hands)
    })
  }

  get showOnly(): number | null {
    return this.loop.showOnly
  }

  set showOnly(id: number | null) {
    this.loop.showOnly = id
  }

  get aspect(): number {
    return this.video.videoWidth / this.video.videoHeight || 4 / 3
  }

  async init(onProgress?: (fraction: number) => void): Promise<void> {
    const start = performance.now()
    await this.pose.setMasks(displayUsesMask() && !liteOn())
    await this.pose.init(onProgress)
    // A phone whose GPU cannot run the model is slow: Lite from the first game on (auto)
    // i18n-ignore: a technical reason, Settings shows it as it is in brackets
    if (this.pose.delegate === 'CPU') markSlow('pose on CPU')
    visionStats.delegate = this.pose.delegate
    visionStats.lite = liteState()
    visionStats.model = MODEL
    visionStats.initMs = performance.now() - start
  }

  async open(needs: VisionNeeds, onFrame: (frame: PoseFrame) => void): Promise<void> {
    this.onFrame = onFrame
    this.loop.showOnly = null
    const people = Math.max(needs.people, MIN_PEOPLE)
    visionStats.maxPeople = people
    visionStats.maxHands = needs.hands
    this.framing.need = needs.people
    // A zoomed-in room (set by hand, or found by auto fit in the last round) gets a
    // sharper camera picture; the crop scales it back to 640 wide, so the models cost the same.
    // Games without people to frame use the whole picture.
    const sharp = needs.people > 0 && this.framing.settings.zoom > SHARP_ZOOM
    // The display mode can change in the menu, between games; Lite can turn on between games
    const masks = displayUsesMask()
    const lite = liteOn()
    visionStats.lite = liteState()
    // The face model looks in the heads of the people, so it needs the pose model
    const faces = !needs.faces || people === 0 ? null : needs.faces === 'expressions' ? 'expressions' : 'boxes'
    await Promise.all([
      this.camera.start(CAMERA_WIDTH || (lite ? LITE_CAMERA_WIDTH : sharp ? 1280 : 640)),
      people > 0 ? this.pose.setMaxPeople(people, !lite).then(() => this.pose.setMasks(masks && !lite)) : null,
      // The hand model loads the first time a game needs it
      needs.hands > 0 ? this.hands.load().then(() => this.hands.setMaxHands(needs.hands)) : null,
      faces ? this.loadFaces(faces) : null
    ])
    if (needs.hands > 0) visionStats.handModel = this.hands.delegate
    const face = faces && this.faces.get(faces)
    visionStats.faceModel = face ? `${faces} on ${face.delegate}` : 'off'
    visionStats.numPoses = people > 0 ? this.pose.numPoses : 0
    this.loop.runPose = people > 0
    this.loop.maxHands = needs.hands
    this.loop.faces = face || null
    this.loop.masks = masks
    this.loop.lite = lite
    // Too slow for the full profile: Lite from the next game start on, so the camera and the
    // model do not change under a running round
    this.loop.onSlow = liteAuto() ? (hz) => {
      markSlow(`pose ${hz.toFixed(1)} Hz`) // i18n-ignore
      visionStats.lite = liteState()
    } : null
    this.loop.cameraZoom = 1
    const zoom = this.camera.zoom
    visionStats.camera = `${this.video.videoWidth}x${this.video.videoHeight}${zoom ? ` zoom ${zoom.min}-${zoom.max}` : ''}`
    this.loop.start()
  }

  /**
   * Loads a face model and its code once; later calls wait for the same load. The code is a
   * chunk of its own, so the first menu does not download it (scripts/size-budget.json).
   */
  private async loadFaces(kind: 'boxes' | 'expressions'): Promise<void> {
    if (!this.faces.has(kind)) {
      const model = kind === 'expressions'
        ? new (await import('../pose/FaceLandmarker')).FaceLandmarker()
        : new (await import('../pose/FaceDetector')).FaceDetector()
      if (!this.faces.has(kind)) this.faces.set(kind, model)
    }
    await this.faces.get(kind)!.load()
  }

  /**
   * Lets the camera zoom itself when it can (sharper than cutting pixels out). It zooms
   * around its center, so it takes only as much of the zoom as keeps the view inside its
   * picture; the crop does the rest. While auto fit still moves, the camera only zooms
   * out (when the view needs it), so the picture does not pump.
   */
  private syncCameraZoom(): void {
    const range = this.camera.zoom
    if (!range || this.zoomBusy) return
    const { zoom, x, y } = this.framing.view
    const offset = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5))
    const fits = Math.min(range.max / range.min, 0.5 / (offset + 0.5 / zoom))
    const moving = this.framing.settings.auto && !this.framing.isLocked
    const want = Math.max(1, moving ? Math.min(this.loop.cameraZoom, fits) : fits)
    if (Math.abs(want - this.loop.cameraZoom) < 0.05) return
    this.zoomBusy = true
    this.camera.setZoom(want)
      .then(() => { this.loop.cameraZoom = want })
      .catch(() => { this.camera.zoom = null })
      .finally(() => { this.zoomBusy = false })
  }

  drawWide(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
    // A camera that zoomed itself only shows the middle of its widest picture
    const zoom = this.loop.cameraZoom
    const w = width / zoom
    const h = height / zoom
    ctx.save()
    ctx.translate(x + width / 2, y + height / 2)
    ctx.scale(-1, 1)
    ctx.drawImage(this.video, -w / 2, -h / 2, w, h)
    ctx.restore()
  }

  close(): void {
    this.loop.stop()
    this.camera.stop()
    this.pose.forget()
  }

  pause(): void {
    this.loop.stop()
  }

  async applyDisplayMode(): Promise<void> {
    this.loop.masks = displayUsesMask()
    await this.pose.setMasks(displayUsesMask() && !this.loop.lite)
  }

  resume(): void {
    this.loop.start()
  }

  destroy(): void {
    this.close()
    this.pose.destroy()
    this.hands.destroy()
    for (const face of this.faces.values()) face.destroy()
  }
}
