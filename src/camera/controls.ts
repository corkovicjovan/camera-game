/**
 * Camera settings the browser offers through `MediaStreamTrack` constraints (the W3C specs
 * "MediaStream Image Capture" and "Media Capture and Streams Extensions"). Each setting is
 * used only when `getCapabilities()` lists it, and a setting the track rejects is dropped: the
 * game never fails because of a missing setting.
 *
 * - `zoom`: the camera zooms itself (CameraVision.syncCameraZoom).
 * - `whiteBalanceMode` stays `continuous`. A lock (`manual`, `single-shot`) keeps a wrong color for
 *   the whole round when the light changes, and `manual` in Chrome also needs a `colorTemperature`
 *   that the game does not know. The shirt-color cue of the tracker compares the players within
 *   the same frames, so a slow drift of all colors moves all players together. The game sets
 *   `continuous` on purpose, because another app can leave a webcam in `manual`.
 * - `powerEfficient` (Safari on iOS, WebKit pull request 30037): a binned camera format that
 *   uses less power, so the phone stays cooler.
 * - `frameRate` at most 30: the pose model runs at most once per camera frame, at 30 Hz.
 * - `exposureCompensation` (Chrome on Android, some webcams): a little more light in a dim room
 *   when tracking is weak, back to the start value when the room is bright. See EXPOSURE.
 * - `backgroundBlur` (macOS and iOS camera effects, Windows Studio Effects): the game cannot turn
 *   it off. It shows a note once (`BlurNotice`).
 *
 * Privacy (PRIVACY.md): this module reads and sets camera settings. The brightness it gets is
 * one number per second, from a small copy of the picture in memory (CameraManager); it is never
 * saved or sent. The module reads no browser API when it loads, so `node --test` can test it.
 */

// i18n-ignore-file: no text for players here; the `?stats` summary is for developers, in English

/** The part of a `MediaStreamTrack` the controls use; a fake track in the tests. */
export interface ControlTrack {
  getCapabilities?(): object
  getSettings?(): object
  applyConstraints(constraints: MediaTrackConstraints): Promise<void>
}

/** Frame rate the pose model can use: one model run per camera frame, at most 30 Hz. */
export const MAX_FPS = 30

/**
 * Exposure in a dim room. Brightness is the mean luma of the picture, 0 (black) to 1 (white);
 * tracking quality is 0 (nobody found) to 1 (all key points sure).
 *
 * The exposure goes up one step when, over a window of at least `windowMs`, the picture was
 * darker than `dark` and the tracking weaker than `weak`. It goes down one step, never below its
 * start value, when the picture was brighter than `bright`. Between `dark` and `bright` it holds.
 * `maxRaise` (+1 EV, twice the light) lifts the luma of a picture at `dark` to about 0.37, still
 * under `bright`, so the steps of the game do not swing it back and forth.
 */
export const EXPOSURE = {
  dark: 0.28,
  bright: 0.45,
  weak: 0.6,
  /** Smallest step in EV; snapped up to a step the camera has. */
  stepEv: 1 / 3,
  /** Most EV above the start value. */
  maxRaise: 1,
  /** Shortest time between two changes, and the window the brightness is averaged over. */
  windowMs: 3000,
  /** One brightness reading per `measureMs`. */
  measureMs: 1000,
  /** Weight of a new frame in the running tracking quality (about 0.7 s at 30 Hz). */
  qualityWeight: 0.05
} as const

/**
 * What a setting did: `on` (the track took it), `rejected` (applyConstraints failed; the setting
 * is not sent again), `ignored` (the track reports another value; the setting is still sent,
 * because a browser can report a new value late). A setting the camera does not have is not listed.
 */
export type ControlStatus = 'on' | 'rejected' | 'ignored'

type Name = 'whiteBalance' | 'powerEfficient' | 'frameRate' | 'exposure'

interface Range {
  min: number
  max: number
  step?: number
}

interface Exposure {
  min: number
  max: number
  step: number
  /** Start value of the camera; the exposure never goes below it. */
  base: number
  /** Highest value: base + EXPOSURE.maxRaise, inside the range. */
  top: number
  value: number
  hasMode: boolean
  /** Sent with each applyConstraints call after the first change. */
  sent: boolean
}

/** Shows the blur note at most once per page (one object for the page). */
export class BlurNotice {
  private shown = false
  private readonly show: () => void

  constructor(show: () => void) {
    this.show = show
  }

  /** Shows the note if `blur` is on and the note did not show yet. */
  check(blur: boolean): void {
    if (!blur || this.shown) return
    this.shown = true
    this.show()
  }
}

/** Mean visibility of shoulders, elbows, wrists and hips. */
const KEY_POINTS = [11, 12, 13, 14, 15, 16, 23, 24]

/**
 * Tracking quality of a frame, 0-1: the best mean visibility of the key points among the
 * people found, 0 when nobody is found. A frame of a hands-only game (no pose model) counts 1
 * with a hand and 0 without.
 */
export function trackingQuality(
  people: readonly { landmarks: readonly { visibility: number }[] }[],
  hands?: readonly unknown[]
): number {
  if (people.length === 0) return hands ? (hands.length > 0 ? 1 : 0) : 0
  let best = 0
  for (const person of people) {
    let sum = 0
    for (const i of KEY_POINTS) sum += person.landmarks[i]?.visibility ?? 0
    best = Math.max(best, sum / KEY_POINTS.length)
  }
  return best
}

function call<T>(read: (() => T) | undefined): T | null {
  try {
    return read ? read() : null
  } catch {
    return null
  }
}

function isRange(value: unknown): value is Range {
  const range = value as Range | undefined
  return typeof range?.min === 'number' && typeof range.max === 'number' && range.max > range.min
}

function lists(value: unknown, item: unknown): boolean {
  return Array.isArray(value) && value.includes(item)
}

/**
 * The camera settings of one camera track. `start` sets the fixed settings; `setZoom` and
 * `observe` change zoom and exposure while the camera runs. Every applyConstraints call sends
 * all current settings, because a call replaces the constraints of the call before it. The
 * calls run one after the other.
 */
export class CameraControls {
  /** Zoom range of the camera, or null when it cannot zoom itself. */
  zoomRange: Range | null = null
  readonly status: Partial<Record<Name, ControlStatus>> = {}
  /** Background blur of the OS camera effects; null when the browser does not report it. */
  blur: boolean | null = null

  private readonly track: ControlTrack
  private readonly base: MediaTrackConstraints
  private readonly notice: BlurNotice | null
  private zoom: number | null = null
  private whiteBalance = false
  private powerEfficient = false
  private frameRate = false
  private exposure: Exposure | null = null
  private queue: Promise<unknown> = Promise.resolve()

  // Exposure window: brightness readings and running tracking quality
  private quality = 1
  private windowStart: number | null = null
  private lastMeasure = -Infinity
  private brightSum = 0
  private brightCount = 0

  /**
   * `base`: the size and frame rate constraints of getUserMedia, sent again with each call so
   * the camera keeps its format. `notice`: shows the blur note.
   */
  constructor(track: ControlTrack, base: MediaTrackConstraints, notice: BlurNotice | null = null) {
    this.track = track
    this.base = base
    this.notice = notice
  }

  /** Reads the capabilities and sets the fixed settings. Never throws. */
  async start(): Promise<void> {
    const caps = (call(this.track.getCapabilities?.bind(this.track)) ?? {}) as Record<string, unknown>
    const settings = this.settings()

    if (Array.isArray(caps.backgroundBlur) && typeof settings.backgroundBlur === 'boolean') {
      this.blur = settings.backgroundBlur
      this.notice?.check(this.blur)
    }
    if (isRange(caps.zoom)) this.zoomRange = { min: caps.zoom.min, max: caps.zoom.max }

    if (lists(caps.whiteBalanceMode, 'continuous')) {
      await this.turnOn('whiteBalance', (on) => { this.whiteBalance = on },
        (s) => s.whiteBalanceMode === undefined || s.whiteBalanceMode === 'continuous')
    }
    if (lists(caps.powerEfficient, true)) {
      await this.turnOn('powerEfficient', (on) => { this.powerEfficient = on },
        (s) => s.powerEfficient === undefined || s.powerEfficient === true)
    }
    const fps = caps.frameRate
    if (isRange(fps) && fps.min <= MAX_FPS && fps.max > MAX_FPS) {
      await this.turnOn('frameRate', (on) => { this.frameRate = on },
        (s) => typeof s.frameRate !== 'number' || s.frameRate <= MAX_FPS + 0.5)
    }

    const range = caps.exposureCompensation
    if (isRange(range)) {
      const step = range.step && range.step > 0 ? range.step : 0.1
      const now = typeof settings.exposureCompensation === 'number' ? settings.exposureCompensation : 0
      const base = Math.min(range.max, Math.max(range.min, now))
      // The highest value on the step grid of the camera, at most maxRaise above the start
      const top = Math.min(range.max, base + Math.floor(EXPOSURE.maxRaise / step + 1e-9) * step)
      if (top > base) {
        this.exposure = {
          min: range.min, max: range.max, step, base, top, value: base,
          hasMode: lists(caps.exposureMode, 'continuous'), sent: false
        }
      }
    }
  }

  /** Zooms the camera; rejects when the track rejects the zoom (the zoom is then dropped). */
  setZoom(value: number): Promise<void> {
    return this.run(async () => {
      this.zoom = value
      try {
        await this.track.applyConstraints(this.constraints())
      } catch (error) {
        this.zoom = null
        throw error
      }
    })
  }

  /** Current exposure compensation, or null when the game does not control it. */
  get exposureValue(): number | null {
    return this.exposure?.value ?? null
  }

  /**
   * Call once per pose frame. `quality`: trackingQuality of the frame. `brightness`: reads the
   * mean luma of the picture, 0-1; called at most once per EXPOSURE.measureMs, and only while
   * the game controls the exposure. Returns the applyConstraints work of a step, else null.
   */
  observe(now: number, quality: number, brightness: () => number): Promise<void> | null {
    const exposure = this.exposure
    if (!exposure) return null
    this.quality += (quality - this.quality) * EXPOSURE.qualityWeight
    if (this.windowStart === null) this.windowStart = now
    if (now - this.lastMeasure >= EXPOSURE.measureMs) {
      this.lastMeasure = now
      const luma = brightness()
      if (Number.isFinite(luma)) {
        this.brightSum += luma
        this.brightCount++
      }
    }
    if (now - this.windowStart < EXPOSURE.windowMs || this.brightCount < 2) return null
    const luma = this.brightSum / this.brightCount
    this.windowStart = now
    this.brightSum = this.brightCount = 0

    const stepEv = Math.max(exposure.step, Math.round(EXPOSURE.stepEv / exposure.step) * exposure.step)
    let next = exposure.value
    if (luma < EXPOSURE.dark && this.quality < EXPOSURE.weak) next = Math.min(exposure.top, exposure.value + stepEv)
    else if (luma > EXPOSURE.bright) next = Math.max(exposure.base, exposure.value - stepEv)
    if (Math.abs(next - exposure.value) < 1e-9) return null
    return this.run(() => this.setExposure(next))
  }

  /** Short text for the `?stats` overlay, for example "wb continuous · power on · exposure +0.33". */
  summary(): string {
    const parts: string[] = []
    const show = (name: Name, label: string) => {
      const status = this.status[name]
      if (status) parts.push(status === 'on' ? label : `${label.split(' ')[0]} ${status}`)
    }
    show('whiteBalance', 'wb continuous')
    show('powerEfficient', 'power efficient')
    show('frameRate', `fps max ${MAX_FPS}`)
    const exposure = this.exposure
    if (exposure) {
      const ev = exposure.value - exposure.base
      parts.push(`exposure ${ev >= 0 ? '+' : ''}${ev.toFixed(2)} EV (to +${(exposure.top - exposure.base).toFixed(2)})`)
    } else {
      show('exposure', 'exposure')
    }
    if (this.blur !== null) parts.push(`blur ${this.blur ? 'on' : 'off'}`)
    return parts.length ? parts.join(' · ') : 'none'
  }

  private settings(): Record<string, unknown> {
    return (call(this.track.getSettings?.bind(this.track)) ?? {}) as Record<string, unknown>
  }

  /** Runs camera work one after the other; a failed job does not stop the next. */
  private run<T>(job: () => Promise<T>): Promise<T> {
    const done = this.queue.then(job)
    this.queue = done.catch(() => {})
    return done
  }

  /** Adds one setting and sends the constraints; drops it when the track rejects it. */
  private turnOn(name: Name, set: (on: boolean) => void, took: (settings: Record<string, unknown>) => boolean): Promise<void> {
    return this.run(async () => {
      set(true)
      try {
        await this.track.applyConstraints(this.constraints())
      } catch {
        set(false)
        this.status[name] = 'rejected'
        return
      }
      this.status[name] = took(this.settings()) ? 'on' : 'ignored'
    })
  }

  private async setExposure(value: number): Promise<void> {
    const exposure = this.exposure
    if (!exposure) return
    exposure.value = value
    exposure.sent = true
    try {
      await this.track.applyConstraints(this.constraints())
      this.status.exposure = 'on'
    } catch {
      this.exposure = null
      this.status.exposure = 'rejected'
    }
  }

  private constraints(): MediaTrackConstraints {
    const constraints: Record<string, unknown> = { ...this.base }
    if (this.frameRate) constraints.frameRate = { ideal: MAX_FPS, max: MAX_FPS }
    if (this.powerEfficient) constraints.powerEfficient = { ideal: true }
    // Advanced sets: each one is used when the camera can, and skipped when it cannot
    const advanced: Record<string, unknown>[] = []
    if (this.zoom !== null) advanced.push({ zoom: this.zoom })
    if (this.whiteBalance) advanced.push({ whiteBalanceMode: 'continuous' })
    const exposure = this.exposure
    if (exposure?.sent) {
      advanced.push(exposure.hasMode
        ? { exposureMode: 'continuous', exposureCompensation: exposure.value }
        : { exposureCompensation: exposure.value })
    }
    if (advanced.length) constraints.advanced = advanced
    return constraints as MediaTrackConstraints
  }
}
