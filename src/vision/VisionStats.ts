import type { Landmark } from '../pose/PoseDetector'
import type { FrameTimes } from './VisionModels'

// i18n-ignore-file: the `?stats` overlay is for developers and stays in English

/**
 * Timing and smoothness numbers for the camera models. Add `?stats` to the address to
 * see them on screen; `visionStats.summary()` and `visionStats.reset()` in the console
 * (or a bench script) read them. Numbers cover the time since the last reset.
 */

const RING = 2048
/** Points used for the jitter numbers: shoulders, elbows, wrists, hips. */
const JITTER_POINTS = [11, 12, 13, 14, 15, 16, 23, 24]
/** Jitter is reported in pixels of a 640 px wide camera frame. */
const PX = 640

class Samples {
  private readonly values = new Float64Array(RING)
  private count = 0
  private sum = 0

  add(value: number): void {
    this.values[this.count % RING] = value
    this.count++
    this.sum += value
  }

  get n(): number { return this.count }
  get mean(): number { return this.count ? this.sum / this.count : 0 }

  /** Standard deviation of the kept samples. */
  get std(): number {
    const n = Math.min(this.count, RING)
    if (n < 2) return 0
    let sum = 0
    for (let i = 0; i < n; i++) sum += this.values[i]
    const mean = sum / n
    let sq = 0
    for (let i = 0; i < n; i++) sq += (this.values[i] - mean) ** 2
    return Math.sqrt(sq / (n - 1))
  }

  percentile(p: number): number {
    const n = Math.min(this.count, RING)
    if (n === 0) return 0
    const sorted = Array.from(this.values.subarray(0, n)).sort((a, b) => a - b)
    return sorted[Math.min(n - 1, Math.floor(p * n))]
  }

  reset(): void {
    this.count = 0
    this.sum = 0
  }
}

/** Running mean and variance per coordinate (Welford), for "how much does a still point shake". */
class Spread {
  private readonly n = new Float64Array(JITTER_POINTS.length * 2)
  private readonly mean = new Float64Array(JITTER_POINTS.length * 2)
  private readonly m2 = new Float64Array(JITTER_POINTS.length * 2)

  add(landmarks: readonly Landmark[]): void {
    for (let j = 0; j < JITTER_POINTS.length; j++) {
      const p = landmarks[JITTER_POINTS[j]]
      this.push(j * 2, p.x * PX)
      this.push(j * 2 + 1, p.y * PX)
    }
  }

  private push(i: number, value: number): void {
    const n = ++this.n[i]
    const delta = value - this.mean[i]
    this.mean[i] += delta / n
    this.m2[i] += delta * (value - this.mean[i])
  }

  /** Root mean square distance from the mean position, in px. */
  get rms(): number {
    let sum = 0
    let count = 0
    for (let i = 0; i < this.n.length; i += 2) {
      if (this.n[i] < 2) continue
      sum += this.m2[i] / this.n[i] + this.m2[i + 1] / this.n[i + 1]
      count++
    }
    return count ? Math.sqrt(sum / count) : 0
  }

  reset(): void {
    this.n.fill(0)
    this.mean.fill(0)
    this.m2.fill(0)
  }
}

export interface VisionSummary {
  seconds: number
  /** Where the models run (vision/visionPath): 'worker', or 'main' and why. */
  path: string
  /** Frames the page drew per second (requestAnimationFrame). */
  drawFps: number
  /** Worker path: time of all models of one frame in the worker, mean and slowest 5 %. */
  workerMs: number
  workerP95: number
  /** Worker path: share of camera frames dropped because the worker was busy with the frame models, 0-1. */
  dropShare: number
  /**
   * Worker path: share of camera frames skipped while the worker ran the object model, an
   * optional job (vision/VisionLoop objectInterval), 0-1. Not in `dropShare`.
   */
  objectWaitShare: number
  /** Worker path: time in the worker to make the silhouette picture from the masks. */
  maskMakeMs: number
  /** Worker path: time of the frame message and the result message together, with the silhouette picture and without. */
  maskMessageMs: number
  messageMs: number
  delegate: string
  model: string
  /** The model that finds the people: 'mediapipe', or MoveNet and its TF.js backend in Party mode (vision/party). */
  engine: string
  /** Lite profile (vision/lite): on or off, the setting, and why auto found the device slow. */
  lite: string
  maxPeople: number
  /** People the pose model looks for: maxPeople, at least 2 outside the Lite profile. */
  numPoses: number
  cameraFps: number
  poseHz: number
  silhouetteHz: number
  /** Hand model: 'off' until a game that needs hands loads it, then its delegate. */
  handModel: string
  maxHands: number
  handsHz: number
  /** Mean hands found per hand frame. */
  hands: number
  handMs: number
  handP95: number
  /** Face model: 'off', or its kind and delegate once a game that needs faces loads it. */
  faceModel: string
  faceMs: number
  faceP95: number
  /** Object model: 'off', or its delegate once a game that finds things loads it. */
  objectModel: string
  /** Time of one object model run (a few times a second, see objectInterval in vision/VisionLoop). */
  objectMs: number
  objectP95: number
  /** Object model runs per second. */
  objectHz: number
  /** Clothes model ("Paint my shirt", "Team shirts"): 'off', or its delegate once a game paints clothes. */
  clothesModel: string
  /** Time of one clothes model run (a few times a second, see segmentation/clothes). */
  clothesMs: number
  /** Mean people found per pose frame. */
  people: number
  detectMs: number
  detectP95: number
  segmentMs: number
  segmentP95: number
  /** Time to cut the view out of the camera frame, and the zoom at the end. */
  cropMs: number
  cropP95: number
  zoom: number
  camera: string
  /** Camera settings the browser accepted (camera/controls), e.g. "wb continuous · blur off". */
  cameraSettings: string
  /** Main thread time spent in the vision callback per camera frame. */
  workMs: number
  workP95: number
  /** Camera capture to pose frame delivered, mean. */
  latencyMs: number
  /** Mean age of the newest pose (since camera capture) at each display frame. */
  poseAgeMs: number
  /** Standard deviation of the time between pose frames. */
  intervalJitterMs: number
  /** Shake of raw model points around their mean position (still scene), px at 640 wide. */
  rawSpreadPx: number
  /** Same for the points the games get. */
  outSpreadPx: number
  /** Mean step between pose frames of raw points, px. Big = jumpy. */
  rawStepPx: number
  outStepPx: number
  /** How far the points the games get trail the raw points, in ms (moving scene). */
  smoothingLagMs: number
  firstDetectMs: number
  initMs: number
}

class Stats {
  readonly enabled = new URLSearchParams(location.search).has('stats')
  /** Where the models run: 'worker', or 'main (why)'. */
  path = '-'
  delegate = '-'
  model = '-'
  engine = '-'
  lite = '-'
  maxPeople = 1
  numPoses = 0
  handModel = 'off'
  maxHands = 0
  faceModel = 'off'
  /** Time of the face model per camera frame. */
  readonly faceDetect = new Samples()
  objectModel = 'off'
  /** Time of the object model per run. */
  readonly objectDetect = new Samples()
  clothesModel = 'off'
  readonly clothesDetect = new Samples()
  /** Camera size, and the zoom range when the camera can zoom itself. */
  camera = '-'
  /** Camera settings the browser accepted (CameraControls.summary). */
  cameraSettings = '-'
  initMs = 0
  firstDetectMs = 0

  private start = performance.now()
  private cameraFrames = 0
  private poseFrames = 0
  private handFrames = 0
  private handsSum = 0
  private readonly handDetect = new Samples()
  private deliveredFrames = 0
  private silhouetteFrames = 0
  private peopleSum = 0
  private lastPoseAt = 0
  private readonly detect = new Samples()
  private readonly segment = new Samples()
  private readonly work = new Samples()
  private readonly latency = new Samples()
  private readonly interval = new Samples()
  private readonly rawSpread = new Spread()
  private readonly outSpread = new Spread()
  private rawStep = 0
  private outStep = 0
  private outGap = 0
  private steps = 0
  private readonly lastRaw = new Float64Array(JITTER_POINTS.length * 2)
  private readonly lastOut = new Float64Array(JITTER_POINTS.length * 2)
  private hasLast = false
  private overlay: HTMLElement | null = null
  private lastCapturedAt = 0
  private readonly age = new Samples()
  private readonly cropMs = new Samples()
  private zoom = 1
  private drawFrames = 0
  private droppedFrames = 0
  private objectWaitFrames = 0
  private readonly workerModels = new Samples()
  private readonly maskMake = new Samples()
  private readonly message = new Samples()
  private readonly maskMessage = new Samples()

  constructor() {
    if (!this.enabled) return
    Object.assign(window, { visionStats: this })
    this.overlay = document.createElement('pre')
    this.overlay.style.cssText = 'position:fixed;top:8px;right:8px;z-index:99;margin:0;padding:8px 10px;' +
      'font:12px/1.35 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.6);border-radius:8px;pointer-events:none'
    document.body.appendChild(this.overlay)
    setInterval(() => this.draw(), 500)
    // Age of the newest pose each time the screen is drawn: what the player feels
    const sample = () => {
      this.drawFrames++
      if (this.lastCapturedAt) this.age.add(performance.now() - this.lastCapturedAt)
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  }

  cameraFrame(workMs: number): void {
    this.cameraFrames++
    this.work.add(workMs)
  }

  /**
   * Worker path: a camera frame dropped because the worker was still busy; `optional` while it
   * ran the object model.
   */
  dropped(optional = false): void {
    if (optional) this.objectWaitFrames++
    else this.droppedFrames++
    this.cameraFrame(0)
  }

  /** Worker path: the model times of one frame, the mask picture time and the message time, ms. */
  worker(times: FrameTimes, maskMs: number, messageMs: number, withMask: boolean): void {
    this.workerModels.add(times.pose + times.hands + times.faces + times.objects + times.clothes)
    if (withMask) {
      this.maskMake.add(maskMs)
      this.maskMessage.add(messageMs)
    } else {
      this.message.add(messageMs)
    }
  }

  /** A frame of points went to the game (pose, hands or both). */
  delivered(latencyMs: number, capturedAt: number): void {
    const now = performance.now()
    this.lastCapturedAt = capturedAt
    if (this.deliveredFrames > 0) this.interval.add(now - this.lastPoseAt)
    this.lastPoseAt = now
    this.deliveredFrames++
    this.latency.add(latencyMs)
  }

  pose(detectMs: number, people: number): void {
    this.poseFrames++
    this.peopleSum += people
    this.detect.add(detectMs)
  }

  hands(detectMs: number, count: number): void {
    this.handFrames++
    this.handsSum += count
    this.handDetect.add(detectMs)
  }

  /** Time to cut the view out of the camera frame (0 when the whole frame is used). */
  crop(cropMs: number, zoom: number): void {
    this.cropMs.add(cropMs)
    this.zoom = zoom
  }

  silhouetteFrame(segmentMs: number): void {
    this.silhouetteFrames++
    if (segmentMs > 0) this.segment.add(segmentMs)
  }

  /** Raw model points and the points the games get, for the first person on screen. */
  points(raw: readonly Landmark[] | null, out: readonly Landmark[] | null): void {
    if (!raw || !out) {
      this.hasLast = false
      return
    }
    this.rawSpread.add(raw)
    this.outSpread.add(out)
    for (let j = 0; j < JITTER_POINTS.length; j++) {
      const r = raw[JITTER_POINTS[j]]
      const o = out[JITTER_POINTS[j]]
      const i = j * 2
      if (this.hasLast) {
        this.rawStep += Math.hypot(r.x * PX - this.lastRaw[i], r.y * PX - this.lastRaw[i + 1])
        this.outStep += Math.hypot(o.x * PX - this.lastOut[i], o.y * PX - this.lastOut[i + 1])
        this.outGap += Math.hypot((o.x - r.x) * PX, (o.y - r.y) * PX)
        this.steps++
      }
      this.lastRaw[i] = r.x * PX
      this.lastRaw[i + 1] = r.y * PX
      this.lastOut[i] = o.x * PX
      this.lastOut[i + 1] = o.y * PX
    }
    this.hasLast = true
  }

  reset(): void {
    this.start = performance.now()
    this.cameraFrames = this.poseFrames = this.silhouetteFrames = this.peopleSum = 0
    this.handFrames = this.handsSum = this.deliveredFrames = 0
    this.drawFrames = this.droppedFrames = this.objectWaitFrames = 0
    this.workerModels.reset()
    this.maskMake.reset()
    this.message.reset()
    this.maskMessage.reset()
    this.detect.reset()
    this.handDetect.reset()
    this.faceDetect.reset()
    this.objectDetect.reset()
    this.clothesDetect.reset()
    this.segment.reset()
    this.work.reset()
    this.latency.reset()
    this.age.reset()
    this.cropMs.reset()
    this.interval.reset()
    this.rawSpread.reset()
    this.outSpread.reset()
    this.rawStep = this.outStep = this.outGap = this.steps = 0
    this.hasLast = false
  }

  summary(): VisionSummary {
    const seconds = (performance.now() - this.start) / 1000
    const round = (v: number) => Math.round(v * 100) / 100
    const steps = Math.max(1, this.steps)
    const rawStep = this.rawStep / steps
    return {
      seconds: round(seconds),
      path: this.path,
      drawFps: round(this.drawFrames / seconds),
      workerMs: round(this.workerModels.mean),
      workerP95: round(this.workerModels.percentile(0.95)),
      dropShare: round(this.droppedFrames / Math.max(1, this.cameraFrames)),
      objectWaitShare: round(this.objectWaitFrames / Math.max(1, this.cameraFrames)),
      maskMakeMs: round(this.maskMake.mean),
      maskMessageMs: round(this.maskMessage.mean),
      messageMs: round(this.message.mean),
      delegate: this.delegate,
      model: this.model,
      engine: this.engine,
      lite: this.lite,
      maxPeople: this.maxPeople,
      numPoses: this.numPoses,
      cameraFps: round(this.cameraFrames / seconds),
      poseHz: round(this.poseFrames / seconds),
      silhouetteHz: round(this.silhouetteFrames / seconds),
      handModel: this.handModel,
      maxHands: this.maxHands,
      handsHz: round(this.handFrames / seconds),
      hands: round(this.handsSum / Math.max(1, this.handFrames)),
      handMs: round(this.handDetect.mean),
      handP95: round(this.handDetect.percentile(0.95)),
      faceModel: this.faceModel,
      faceMs: round(this.faceDetect.mean),
      faceP95: round(this.faceDetect.percentile(0.95)),
      objectModel: this.objectModel,
      objectMs: round(this.objectDetect.mean),
      objectP95: round(this.objectDetect.percentile(0.95)),
      objectHz: round(this.objectDetect.n / seconds),
      clothesModel: this.clothesModel,
      clothesMs: round(this.clothesDetect.mean),
      people: round(this.peopleSum / Math.max(1, this.poseFrames)),
      detectMs: round(this.detect.mean),
      detectP95: round(this.detect.percentile(0.95)),
      segmentMs: round(this.segment.mean),
      segmentP95: round(this.segment.percentile(0.95)),
      cropMs: round(this.cropMs.mean),
      cropP95: round(this.cropMs.percentile(0.95)),
      zoom: round(this.zoom),
      camera: this.camera,
      cameraSettings: this.cameraSettings,
      workMs: round(this.work.mean),
      workP95: round(this.work.percentile(0.95)),
      latencyMs: round(this.latency.mean),
      poseAgeMs: round(this.age.mean),
      intervalJitterMs: round(this.interval.std),
      rawSpreadPx: round(this.rawSpread.rms),
      outSpreadPx: round(this.outSpread.rms),
      rawStepPx: round(rawStep),
      outStepPx: round(this.outStep / steps),
      // Trailing distance divided by speed: for steady motion this is the delay
      smoothingLagMs: round(rawStep > 0 ? (this.outGap / steps / rawStep) * this.interval.mean : 0),
      firstDetectMs: round(this.firstDetectMs),
      initMs: round(this.initMs)
    }
  }

  private draw(): void {
    if (!this.overlay) return
    const s = this.summary()
    const worker = s.path === 'worker'
      ? `worker models ${s.workerMs.toFixed(1)} ms (p95 ${s.workerP95.toFixed(1)}) · dropped ${(s.dropShare * 100).toFixed(0)}%\n` +
        `mask transfer: make ${s.maskMakeMs.toFixed(1)} ms · message ${s.maskMessageMs.toFixed(1)} ms (no mask ${s.messageMs.toFixed(1)} ms)\n`
      : ''
    this.overlay.textContent =
      `vision: ${s.path} · draw ${s.drawFps.toFixed(1)} fps\n` + worker +
      `pose ${s.model} on ${s.delegate} · camera ${s.camera} · zoom ${s.zoom.toFixed(2)}x\n` +
      `people found by ${s.engine} · maxPeople ${s.maxPeople}\n` +
      `Lite profile ${s.lite} · numPoses ${s.numPoses}\n` +
      `camera settings ${s.cameraSettings}\n` +
      `camera ${s.cameraFps.toFixed(1)} fps · pose ${s.poseHz.toFixed(1)} Hz · sil ${s.silhouetteHz.toFixed(1)} Hz\n` +
      `detect ${s.detectMs.toFixed(1)} ms (p95 ${s.detectP95.toFixed(1)}) · seg ${s.segmentMs.toFixed(1)} ms · crop ${s.cropMs.toFixed(2)} ms\n` +
      `work ${s.workMs.toFixed(1)} ms (p95 ${s.workP95.toFixed(1)}) · latency ${s.latencyMs.toFixed(1)} ms · age ${s.poseAgeMs.toFixed(0)} ms\n` +
      `interval jitter ${s.intervalJitterMs.toFixed(1)} ms · people ${s.people.toFixed(2)}\n` +
      `hands ${s.handModel === 'off' ? 'off' : `on ${s.handModel} · ${s.handsHz.toFixed(1)} Hz · ` +
        `detect ${s.handMs.toFixed(1)} ms (p95 ${s.handP95.toFixed(1)}) · found ${s.hands.toFixed(2)} of ${s.maxHands}`}\n` +
      `faces ${s.faceModel} · ${s.faceMs.toFixed(1)} ms (p95 ${s.faceP95.toFixed(1)})\n` +
      `objects ${s.objectModel} · ${s.objectMs.toFixed(1)} ms (p95 ${s.objectP95.toFixed(1)}) · ${s.objectHz.toFixed(1)} Hz · ` +
        `frames waited ${(s.objectWaitShare * 100).toFixed(0)}%\n` +
      `clothes ${s.clothesModel} · ${s.clothesMs.toFixed(1)} ms\n` +
      `step raw ${s.rawStepPx.toFixed(1)} px → out ${s.outStepPx.toFixed(1)} px · lag ${s.smoothingLagMs.toFixed(0)} ms`
    if (performance.now() - this.start > 10000) this.reset()
  }
}

export const visionStats = new Stats()
