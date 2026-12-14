import { CameraManager } from '../camera/CameraManager'
import { presenceParam, type PoseFrame } from '../pose/PoseDetector'
import { displayShowsCamera, displayUsesMask } from '../renderer/player'
import { BodySegmenter } from '../segmentation/BodySegmenter'
import { CLOTHES_MODEL, wantsClothes, type ShirtPaint } from '../segmentation/clothes'
import { TOY_MODEL } from '../segmentation/toyModel'
import { warmFile } from './download'
import type { Delegate } from './fileset'
import { FrameCropper } from './FrameCropper'
import { Framing } from './Framing'
import { liteAuto, liteOn, liteState, markSlow } from './lite'
import { MEDIAPIPE_MAX_PEOPLE, usesMoveNet } from './party'
import { VisionLoop } from './VisionLoop'
import type { ModelOptions, VisionModels } from './VisionModels'
import { browserSupport, chooseVisionPath } from './visionPath'
import type { ToyShot, VisionNeeds, VisionSource } from './VisionSource'
import type { ViewPoint } from '../pose/objects'
import { visionStats } from './VisionStats'
import type { WorkerModels } from './WorkerModels'

// Tuning switches for measuring (see the README): ?model=full, ?people=2, ?camera=1280,
// ?presence=0.9, ?face=cpu, ?vision=main (the models on the main thread, see vision/visionPath)
const params = new URLSearchParams(location.search)
const OPTIONS: ModelOptions = {
  model: params.get('model') === 'full' ? 'full' : 'lite',
  presence: presenceParam(params),
  faceCpu: params.get('face') === 'cpu'
}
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
  /** The models, in the worker or on the main thread (vision/visionPath); init picks them. */
  private models: VisionModels | WorkerModels | null = null
  private readonly segmenter = new BodySegmenter()
  private readonly cropper = new FrameCropper()
  /** The picture of the view for a toy cut (cutOut), apart from the frames of the loop. */
  private toyCropper: FrameCropper | null = null
  private onFrame: (frame: PoseFrame) => void = () => {}
  private readonly loop: VisionLoop
  private zoomBusy = false
  /** What the game paints on the clothes (VisionNeeds.clothes); null: nothing. */
  private paint: ShirtPaint | null = null
  /** Counts the clothes turns on and off, so a late model load of an earlier one does nothing. */
  private clothesTurn = 0
  /** Toy Hero's model in the models (loadToy), once; null until a load starts or after a failed one. */
  private toyLoad: Promise<void> | null = null
  /** MoveNet has loaded (Party mode, vision/party): a Party game starts with it at once. */
  private moveNetReady = false
  /** Counts the opens and closes, so a MoveNet load that ends after its game does not switch the next one. */
  private openCount = 0
  /** A game that finds people was picked before the models were there (preload). */
  private poseWanted = false

  readonly layers = this.segmenter
  readonly framing = new Framing()

  constructor(private readonly video: HTMLVideoElement) {
    this.camera = new CameraManager(video)
    this.loop = new VisionLoop(video, this.segmenter, this.framing, this.cropper, (frame) => {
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

  /**
   * Picks where the models run and loads what all of them need there (vision/fileset
   * loadVisionRuntime): in the worker when the browser can (vision/visionPath), else on the
   * main thread. A worker that does not start or cannot load it also falls back to the main
   * thread. The models of a game load when it starts (open), with what it needs.
   */
  async init(onProgress?: (fraction: number) => void): Promise<void> {
    const start = performance.now()
    const choice = chooseVisionPath(params.get('vision'), browserSupport())
    let path = choice.path === 'worker' ? 'worker' : `main (${choice.reason})`
    let delegate: Delegate = 'GPU'
    // The model code is a chunk of its own: the menu does not wait for it (scripts/size-budget.json)
    if (choice.path === 'worker') {
      let worker: WorkerModels | null = null
      try {
        worker = new (await import('./WorkerModels')).WorkerModels(OPTIONS)
        delegate = await worker.init(onProgress)
        this.models = worker
      } catch (error) {
        console.warn('The vision worker did not start, the models run on the main thread', error)
        worker?.destroy()
        path = 'main (worker failed)' // i18n-ignore: `?stats` text
      }
    }
    if (!this.models) {
      const local = new (await import('./VisionModels')).VisionModels(OPTIONS)
      delegate = await local.init(onProgress)
      this.models = local
    }
    this.loop.setModels(this.models)
    if (this.poseWanted) this.models.preloadPose()
    this.poseDelegate(delegate)
    visionStats.path = path
    visionStats.lite = liteState()
    visionStats.model = OPTIONS.model
    visionStats.initMs = performance.now() - start
  }

  /**
   * The delegate of the pose model, or the one it will try first. A phone whose GPU cannot run
   * the model is slow: Lite (auto) from the next game on. A worker without WebGL2 knows it at
   * init, so Lite is on from the first game.
   */
  private poseDelegate(delegate: Delegate): void {
    // i18n-ignore: a technical reason, Settings shows it as it is in brackets
    if (delegate === 'CPU') markSlow('pose on CPU')
    visionStats.delegate = delegate
  }

  /**
   * A game was picked. The hand, face and object models do not depend on the display mode:
   * they load now. The pose model is built now with the options `open` will ask for when the
   * display mode is `settled`; else (the display card still shows) its file only downloads.
   * `open` then waits for the same loads.
   */
  preload(needs: VisionNeeds, settled: boolean): void {
    const people = Math.max(needs.people, MIN_PEOPLE)
    if (!this.models) {
      // The first touch: init picks up the pose file when it has the models
      this.poseWanted = people > 0
      return
    }
    const quiet = (load: Promise<unknown> | null): void => void load?.catch(() => {})
    for (const load of this.loadExtras(needs, people)) quiet(load)
    if (people === 0 || (usesMoveNet(people) && this.moveNetReady)) return
    if (!settled) {
      this.models.preloadPose()
      return
    }
    const [count, spare, masks] = this.poseOptions(people)
    quiet(this.models.setPose(count, spare, masks).then((setup) => this.poseDelegate(setup.delegate)))
  }

  /** What the pose model looks for in a game for `people`: count, spare person, masks. */
  private poseOptions(people: number): [number, boolean, boolean] {
    const lite = liteOn()
    return [Math.min(people, MEDIAPIPE_MAX_PEOPLE), !lite, displayUsesMask() && !lite]
  }

  /** Loads (the first time) the hand, face and object models a game needs. */
  private loadExtras(needs: VisionNeeds, people: number): (Promise<void> | null)[] {
    const models = this.ready
    // The face model looks in the heads of the people, so it needs the pose model
    const faces = !needs.faces || people === 0 ? null : needs.faces === 'expressions' ? 'expressions' : 'boxes'
    return [
      needs.hands > 0 ? models.loadHands(needs.hands).then((delegate) => { visionStats.handModel = delegate }) : null,
      faces ? models.loadFaces(faces).then((delegate) => { visionStats.faceModel = `${faces} on ${delegate}` }) : null,
      needs.objects ? models.loadObjects().then((delegate) => { visionStats.objectModel = `on ${delegate}` }) : null
    ]
  }

  private get ready(): VisionModels | WorkerModels {
    if (!this.models) throw new Error('CameraVision: init first')
    return this.models
  }

  async open(needs: VisionNeeds, onFrame: (frame: PoseFrame) => void, onProgress?: (fraction: number) => void): Promise<void> {
    const opened = ++this.openCount
    this.onFrame = onFrame
    this.loop.showOnly = null
    this.loop.still = false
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
    const models = this.ready
    let numPoses = 0
    // Party mode (a game for more people than MediaPipe looks for): MoveNet, see vision/party.
    // The first time, TF.js and the model (10 MB) load while the game already runs with MediaPipe
    // and its most people, so the camera starts at once; the loop then switches to MoveNet.
    const party = usesMoveNet(people)
    const moveNetNow = party && this.moveNetReady
    const loadMoveNet = async (): Promise<boolean> => {
      try {
        visionStats.engine = `movenet multipose on ${await models.loadParty(people)}` // i18n-ignore: `?stats` text
        this.moveNetReady = true
        numPoses = people
        return true
      } catch (error) {
        // No WebGL2 where the models run, or the files did not load: MediaPipe stays
        console.warn('MoveNet did not load, the MediaPipe pose model runs', error)
        visionStats.engine = 'mediapipe (movenet failed)' // i18n-ignore: `?stats` text
        return false
      }
    }
    if (party && !moveNetNow) {
      visionStats.engine = 'mediapipe (movenet loading)' // i18n-ignore: `?stats` text
      void loadMoveNet().then((loaded) => {
        if (!loaded || opened !== this.openCount) return
        this.loop.party = true
        visionStats.numPoses = people
      })
    } else if (!party) {
      visionStats.engine = 'mediapipe'
    }
    // The pose model loads with the first game that finds people, built once for what it needs
    const pose = async (): Promise<void> => {
      if (moveNetNow && await loadMoveNet()) return
      const [count, spare, poseMasks] = this.poseOptions(people)
      const setup = await models.setPose(count, spare, poseMasks, onProgress)
      numPoses = setup.numPoses
      this.poseDelegate(setup.delegate)
    }
    await Promise.all([
      this.camera.start(CAMERA_WIDTH || (lite ? LITE_CAMERA_WIDTH : sharp ? 1280 : 640)),
      people > 0 ? pose() : null,
      // The hand, face and object models (and their code) load the first time a game needs them
      ...this.loadExtras(needs, people)
    ])
    // The toy model (6 MB) downloads while Toy Hero waits for the kid, without holding up the
    // start or the frames; a cut waits for it. If it fails here, the cut tries again
    if (needs.toy) this.loadToy().catch((error: unknown) => console.warn('Toy model load failed', error))
    if (!faces) visionStats.faceModel = 'off'
    if (!needs.objects) visionStats.objectModel = 'off'
    visionStats.numPoses = numPoses
    this.loop.runPose = people > 0
    this.loop.maxHands = needs.hands
    this.loop.faces = faces
    this.loop.objects = needs.objects
    this.loop.masks = masks
    this.loop.lite = lite
    this.paint = needs.clothes ?? null
    void this.syncClothes()
    // Also true when the load of the first Party game ended while the camera started
    this.loop.party = party && this.moveNetReady
    // Too slow for the full profile: Lite from the next game start on, so the camera and the
    // model do not change under a running round. Not in Party mode: its rate says nothing of MediaPipe
    this.loop.onSlow = liteAuto() && !party ? (hz) => {
      markSlow(`pose ${hz.toFixed(1)} Hz`) // i18n-ignore
      visionStats.lite = liteState()
    } : null
    this.loop.cameraZoom = 1
    const zoom = this.camera.zoom
    visionStats.camera = `${this.video.videoWidth}x${this.video.videoHeight}${zoom ? ` zoom ${zoom.min}-${zoom.max}` : ''}`
    this.loop.start()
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

  /**
   * Turns the clothes paint on or off, for the game and the display mode now. The clothes
   * model (16 MB) and the painter load the first time without holding up the start; until
   * then nothing is painted. Games without paint never load them.
   */
  private async syncClothes(): Promise<void> {
    const turn = ++this.clothesTurn
    this.loop.clothes = false
    this.segmenter.painter?.clear()
    const paint = this.paint
    if (!paint || !wantsClothes(paint, this.loop.lite, displayShowsCamera())) {
      visionStats.clothesModel = 'off'
      return
    }
    try {
      // The worker runs its messages one after the other, so a model that downloads there holds
      // up the camera frames. The download goes first, here; the worker then reads the model
      // from the cache (the service worker, or the browser cache: netlify.toml)
      if (this.ready.path === 'worker') await warmFile(import.meta.env.BASE_URL + CLOTHES_MODEL)
      if (turn !== this.clothesTurn) return
      // Dynamic on purpose: the painter is a chunk of its own, like the model (scripts/size-budget.json)
      const [{ ClothesPainter }, delegate] = await Promise.all([import('../segmentation/ClothesPainter'), this.ready.loadClothes()])
      if (turn !== this.clothesTurn) return
      this.segmenter.painter ??= new ClothesPainter()
      this.segmenter.painter.style = paint
      this.loop.clothes = true
      visionStats.clothesModel = `on ${delegate}`
    } catch (error) {
      console.warn('Clothes model load failed', error)
    }
  }

  /**
   * Loads the toy model of Toy Hero once. Like the clothes model, it downloads on this thread
   * first, so the worker does not hold up the camera frames while it downloads (a slow network
   * would freeze the tracking); the worker then reads it from the cache. When Toy Hero closes
   * during the download, the model does not load, so it does not hold up the frames of the next
   * game; the next Toy Hero loads it. A failed load is forgotten, so the next cut tries again.
   */
  private loadToy(): Promise<void> {
    if (this.toyLoad) return this.toyLoad
    const opened = this.openCount
    const models = this.ready
    const load = (async () => {
      if (models.path === 'worker') await warmFile(import.meta.env.BASE_URL + TOY_MODEL)
      if (opened !== this.openCount) throw new Error('Toy Hero closed before its model loaded')
      await models.loadToy()
    })()
    this.toyLoad = load
    load.catch(() => {
      if (this.toyLoad === load) this.toyLoad = null
    })
    return load
  }

  async cutOut({ x, y }: ViewPoint): Promise<ToyShot | null> {
    this.toyCropper ??= new FrameCropper()
    // Always a copy: the video goes on while the model runs. The picture of now, also while
    // the model is still on its way
    const picture = this.toyCropper.frame(this.video, this.framing.crop, this.loop.cameraZoom, true) as HTMLCanvasElement
    await this.loadToy()
    const mask = await this.ready.cutToy(picture, 1 - x, y)
    return mask && { picture, mask }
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
    this.openCount++
    this.loop.stop()
    this.loop.still = false
    this.camera.stop()
    this.models?.forget()
    // The clothes masks go with the camera (PRIVACY.md)
    this.paint = null
    void this.syncClothes()
  }

  pause(): void {
    this.loop.stop()
  }

  hold(on: boolean): void {
    this.loop.still = on
    this.loop.refresh = false
  }

  async applyDisplayMode(): Promise<void> {
    this.loop.masks = displayUsesMask()
    // A round that stands still shows the new look once (VisionLoop.refresh)
    if (this.loop.still) this.loop.refresh = true
    // Camera mode paints the clothes; the other modes show no camera picture to paint on
    void this.syncClothes()
    if (!this.loop.party) await this.models?.setMasks(displayUsesMask() && !this.loop.lite)
  }

  resume(): void {
    this.loop.start()
  }

  destroy(): void {
    this.close()
    this.models?.destroy()
    this.models = null
  }
}
