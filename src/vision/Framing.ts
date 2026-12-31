import { LM, type TrackedPerson } from '../pose/PoseDetector'
import { WHOLE_VIEW, type ViewPart } from './screenRect'

/*
 * Room setup: which part of the camera picture the games get.
 *
 * The view is a crop of the camera's widest picture with the same shape, set by a zoom
 * (1 = the whole picture) and a center. All numbers are normalized and mirrored like the
 * landmarks, so x = 0 is the left of the screen. Because the crop keeps the shape of the
 * picture, games see the same aspect ratio at any zoom and need no changes.
 *
 * Auto fit frames the players (head to feet, all of them, with room to move) while the
 * shell waits for them: only the players, not a bystander, and so that they fit in the part
 * of the view that the screen shows (vision/screenRect). The shell locks the view for a
 * round, so game coordinates do not move during play. Between the rounds the view follows the
 * players again. In a round it can only open: when a kid is about to leave the zoomed view, it
 * goes slowly toward the whole picture (`opening`).
 */

export const MAX_ZOOM = 2.5

const STORAGE_KEY = 'camera-game-framing'

/** Room around the players: crop height per body height, and crop width per group width. */
const HEIGHT_ROOM = 1.8
const WIDTH_ROOM = 1.9
/** Auto fit ignores changes smaller than this, so the view does not breathe. */
const ZOOM_STEP = 0.08
const MOVE_STEP = 0.04
/** How fast the view follows its target (time constant, ms). */
const FOLLOW_MS = 350
/** How fast the locked view opens (time constant, ms): slow, so the games see no jump of the body. */
const OPEN_MS = 2500
/** Too few players for this long: widen the view again so the others can be found. */
const LOST_MS = 800
/** Auto fit counts as done after this long with players in view, even while still moving. */
const SETTLE_MS = 1500
/** The first frames of a new player are often rough: watch at least this long before settling. */
const MIN_SEEN_MS = 400
const MIN_VISIBILITY = 0.5

export interface FramingSettings {
  zoom: number
  /** Center of the view in the widest picture (mirrored, 0-1). */
  x: number
  y: number
  auto: boolean
}

export interface Crop {
  x: number // left edge
  y: number // top edge
  w: number // width and height, both 1 / zoom
  h: number
}

const DEFAULTS: FramingSettings = { zoom: 1, x: 0.5, y: 0.5, auto: true }
const WHOLE = { zoom: 1, x: 0.5, y: 0.5 }

function load(): FramingSettings {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (stored && typeof stored === 'object' && 'zoom' in stored && 'x' in stored && 'y' in stored && 'auto' in stored) {
      const { zoom, x, y, auto } = stored
      if (typeof zoom === 'number' && typeof x === 'number' && typeof y === 'number' && typeof auto === 'boolean') {
        return { zoom, x, y, auto }
      }
    }
  } catch {
    // localStorage unavailable or corrupted - use defaults
  }
  return { ...DEFAULTS }
}

/** Keeps zoom in range and the view inside the picture. */
function clampView(view: { zoom: number; x: number; y: number }): void {
  view.zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom))
  const half = 0.5 / view.zoom
  view.x = Math.min(1 - half, Math.max(half, view.x))
  view.y = Math.min(1 - half, Math.max(half, view.y))
}

export class Framing {
  readonly settings: FramingSettings = load()
  /** The view the games get now, moving smoothly toward the target. */
  readonly view = { zoom: 1, x: 0.5, y: 0.5 }
  /** The current view as a crop of the widest picture. */
  readonly crop: Crop = { x: 0, y: 0, w: 1, h: 1 }
  private readonly target = { zoom: 1, x: 0.5, y: 0.5 }
  /**
   * How many players auto fit waits for; with fewer it widens the view to find the rest.
   * 0: there are no players to frame (hands-only games), so the view is the whole picture.
   */
  need = 1
  /** In a round: a player is about to leave the zoomed view, so it opens toward the whole picture. */
  opening = false
  /** Auto fit zooms in up to this. */
  private limit = MAX_ZOOM
  private locked = false
  private lastStep = 0
  private lastSeen = -Infinity
  private seenSince = -Infinity
  /** Auto fit has aimed at the players since the last unlock. */
  private aimed = false

  constructor() {
    clampView(this.settings)
    // Start where the last round was; auto fit refines it from there
    this.jump(this.settings)
  }

  /** True while a round runs: the view does not move. */
  get isLocked(): boolean {
    return this.locked
  }

  /** True when the view has found the players (or is set by hand), so a round may start. */
  get settled(): boolean {
    if (this.need === 0 || !this.settings.auto || this.locked) return true
    const now = performance.now()
    if (!this.aimed || now - this.lastSeen > 300 || now - this.seenSince < MIN_SEEN_MS) return false
    const close = Math.abs(this.view.zoom - this.target.zoom) < 0.05 &&
      Math.abs(this.view.x - this.target.x) < 0.02 && Math.abs(this.view.y - this.target.y) < 0.02
    return close || now - this.seenSince > SETTLE_MS
  }

  /** Freezes the view for a round and remembers it for next time. */
  lock(): void {
    this.locked = true
    this.opening = false
    // The whole picture is not a room setting to remember
    if (this.need === 0) return
    this.jump(this.view)
    this.settings.zoom = this.view.zoom
    this.settings.x = this.view.x
    this.settings.y = this.view.y
    this.save()
  }

  unlock(): void {
    this.locked = false
    this.limit = MAX_ZOOM
    this.aimAgain()
  }

  /**
   * How far auto fit may zoom in, until the next unlock. 1 while a friend can still join, so that
   * the camera sees a friend who comes from the side.
   */
  setLimit(zoom: number): void {
    if (zoom === this.limit || this.locked) return
    this.limit = zoom
    this.aimAgain()
  }

  private aimAgain(): void {
    this.lastSeen = this.seenSince = -Infinity
    this.aimed = false
  }

  /** Sets the view by hand (setup screen); this turns auto fit off. */
  setManual(zoom: number, x: number, y: number): void {
    Object.assign(this.settings, { zoom, x, y, auto: false })
    clampView(this.settings)
    this.target.zoom = this.settings.zoom
    this.target.x = this.settings.x
    this.target.y = this.settings.y
    this.save()
  }

  setAuto(auto: boolean): void {
    this.settings.auto = auto
    if (!auto) this.setManual(this.view.zoom, this.view.x, this.view.y)
    this.save()
  }

  /** The widest view, auto fit on. */
  reset(): void {
    Object.assign(this.settings, DEFAULTS)
    this.jump(this.settings)
    this.save()
  }

  /**
   * Auto fit: aims the view at the players of this frame (points in view coordinates; null for
   * a place with nobody), so that they fit in `screen`, the part of the view that the screen shows.
   */
  observe(players: readonly (TrackedPerson | null)[], now: number, screen: ViewPart = WHOLE_VIEW): void {
    if (this.locked || !this.settings.auto || this.need === 0) return
    let count = 0
    for (const person of players) if (person) count++
    if (count < Math.max(1, this.need)) {
      if (now - this.lastSeen > LOST_MS) Object.assign(this.target, { zoom: 1, x: 0.5, y: 0.5 })
      return
    }
    // Box around the players, in widest-picture coordinates
    const { x: cx, y: cy, w: cw } = this.crop
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    for (const person of players) {
      if (!person) continue
      const lm = person.landmarks
      for (const p of lm) {
        // Unsure points, and guesses outside the view, would pull the box anywhere
        if (p.visibility < MIN_VISIBILITY || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) continue
        left = Math.min(left, p.x)
        right = Math.max(right, p.x)
        top = Math.min(top, p.y)
        bottom = Math.max(bottom, p.y)
      }
      // The nose is not the top of the head: add about one nose-to-shoulder distance
      const nose = lm[LM.nose]
      const shoulderY = (lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2
      if (nose.visibility >= MIN_VISIBILITY && shoulderY > nose.y) {
        top = Math.min(top, Math.max(0, nose.y - Math.min(0.2, (shoulderY - nose.y) * 1.2)))
      }
      // Feet out of view: assume they reach the bottom edge
      if (Math.max(lm[LM.leftAnkle].visibility, lm[LM.rightAnkle].visibility) < MIN_VISIBILITY) bottom = 1
    }
    if (left > right) return
    if (now - this.lastSeen > 300) this.seenSince = now
    this.lastSeen = now
    left = cx + left * cw
    right = cx + right * cw
    top = cy + top * cw
    bottom = cy + bottom * cw

    // The screen shows the middle part of the view, at any zoom: the box must fit in that part
    const zoom = Math.min(this.limit, screen.h / ((bottom - top) * HEIGHT_ROOM), screen.w / ((right - left) * WIDTH_ROOM))
    const next = { zoom, x: (left + right) / 2, y: (top + bottom) / 2 }
    clampView(next)
    if (!this.aimed || Math.abs(next.zoom - this.target.zoom) > ZOOM_STEP ||
      Math.abs(next.x - this.target.x) > MOVE_STEP || Math.abs(next.y - this.target.y) > MOVE_STEP) {
      Object.assign(this.target, next)
      this.aimed = true
    }
  }

  /** Moves the view toward its target; call once per camera frame. */
  step(now: number): void {
    const dt = Math.min(100, now - this.lastStep)
    this.lastStep = now
    if (this.locked) {
      if (this.opening && this.settings.auto && this.view.zoom > 1) this.open(dt)
      return
    }
    if (this.need === 0) {
      Object.assign(this.view, WHOLE)
      this.updateCrop()
      return
    }
    const t = this.settings.auto ? this.target : this.settings
    const k = 1 - Math.exp(-dt / (this.settings.auto ? FOLLOW_MS : 60))
    this.view.zoom += (t.zoom - this.view.zoom) * k
    this.view.x += (t.x - this.view.x) * k
    this.view.y += (t.y - this.view.y) * k
    this.updateCrop()
  }

  /** One step from the view toward the whole picture; the new view always holds the old one. */
  private open(dt: number): void {
    const k = 1 - Math.exp(-dt / OPEN_MS)
    const { x, y, w } = this.crop
    const size = w + (1 - w) * k
    this.view.zoom = 1 / size
    this.view.x = x * (1 - k) + size / 2
    this.view.y = y * (1 - k) + size / 2
    this.updateCrop()
  }

  private jump(view: { zoom: number; x: number; y: number }): void {
    Object.assign(this.target, { zoom: view.zoom, x: view.x, y: view.y })
    Object.assign(this.view, this.target)
    this.updateCrop()
  }

  private updateCrop(): void {
    clampView(this.view)
    const size = 1 / this.view.zoom
    this.crop.x = this.view.x - size / 2
    this.crop.y = this.view.y - size / 2
    this.crop.w = this.crop.h = size
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings))
    } catch {
      // localStorage unavailable - the setting lasts until the page closes
    }
  }
}
