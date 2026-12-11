import { drawBody, tintGlow, type BodyLayers } from './body'

/**
 * How the games show the players. One setting for the device and all games, saved in the
 * browser. The game rules never read it: they use the pose points only.
 */
export type DisplayMode = 'camera' | 'shadow'

/** Draws the players of one camera frame; the arguments are those of `drawBody`. */
type PlayerDrawer = (
  ctx: CanvasRenderingContext2D,
  layers: BodyLayers,
  centerX: number,
  top: number,
  height: number,
  color: string
) => void

interface DisplayInfo {
  /** Label and icon for the menu switch. */
  readonly label: string
  readonly icon: string
  /**
   * The camera picture may show on screen: the room setup preview and the faded view
   * behind Puppet Show. False keeps every camera pixel off the screen.
   */
  readonly showsCamera: boolean
  readonly draw: PlayerDrawer
}

/**
 * A new mode (for example an avatar drawn from the pose points) is one more entry here and
 * one more name in `DisplayMode`; the games call `drawPlayer` and need no change.
 */
const MODES: Record<DisplayMode, DisplayInfo> = {
  camera: { label: 'Camera', icon: '🎥', showsCamera: true, draw: drawBody },
  shadow: { label: 'Shadow', icon: '👤', showsCamera: false, draw: drawShadow }
}

/** In menu order; the first is the default. */
const DISPLAY_MODES = Object.keys(MODES) as DisplayMode[]

const STORAGE_KEY = 'camera-game-display'

let current = loadMode()

/** The mode after the current one, for a switch that steps through them all. */
export function nextDisplayMode(): DisplayMode {
  return DISPLAY_MODES[(DISPLAY_MODES.indexOf(current) + 1) % DISPLAY_MODES.length]
}

export function displayInfo(mode: DisplayMode = current): DisplayInfo {
  return MODES[mode]
}

/** False while the camera picture must not show anywhere on screen. */
export function displayShowsCamera(): boolean {
  return MODES[current].showsCamera
}

/** Applies at once and is saved in the browser. */
export function setDisplayMode(mode: DisplayMode): void {
  current = mode
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode }))
  } catch {
    // localStorage unavailable - the setting lasts until the page closes
  }
}

function isMode(value: unknown): value is DisplayMode {
  return typeof value === 'string' && value in MODES
}

/** `?display=shadow` picks a mode for this page only (for tests and shared links); else the saved choice. */
function loadMode(): DisplayMode {
  const param = new URLSearchParams(location.search).get('display')
  if (isMode(param)) return param
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    const mode = (stored as { mode?: unknown } | null)?.mode
    if (isMode(mode)) return mode
  } catch {
    // localStorage unavailable or corrupted - use the default
  }
  return DISPLAY_MODES[0]
}

/**
 * Draws the mirrored players in the chosen display mode. `layers` holds every player of
 * one camera frame; the frame is `height` tall with its top at `top` and its middle at
 * `centerX` (see `coverRect`). `color` is the player's glow color.
 */
export function drawPlayer(
  ctx: CanvasRenderingContext2D,
  layers: BodyLayers,
  centerX: number,
  top: number,
  height: number,
  color: string
): void {
  MODES[current].draw(ctx, layers, centerX, top, height, color)
}

/** The silhouette is drawn at this width at most; the screen draw smooths it again. */
const SHADOW_WIDTH = 320
/** A friendly blue-violet, lighter at the head, so a shadow looks like a character, not a hole. */
const SHADOW_TOP = '#7B7FE0'
const SHADOW_BOTTOM = '#3E4196'
/** How much of the player color mixes into the shadow, so 2 players stay Blue and Pink. */
const SHADOW_TINT = 0.35

const shadow = document.createElement('canvas')
const shadowCtx = shadow.getContext('2d')!
let shadowFill: CanvasGradient | null = null

/**
 * The players as a filled silhouette with the colored halo of Camera mode. Only the alpha
 * of the cut-out (the mask) is used: every color pixel is painted over, so no camera
 * picture reaches the screen.
 */
function drawShadow(
  ctx: CanvasRenderingContext2D,
  layers: BodyLayers,
  centerX: number,
  top: number,
  height: number,
  color: string
): void {
  const { bodyCanvas, glowCanvas } = layers
  if (bodyCanvas.width === 0 || glowCanvas.width === 0) return

  const w = Math.min(SHADOW_WIDTH, bodyCanvas.width)
  const h = Math.round((w * bodyCanvas.height) / bodyCanvas.width)
  if (shadow.width !== w || shadow.height !== h || !shadowFill) {
    shadow.width = w
    shadow.height = h
    shadowFill = shadowCtx.createLinearGradient(0, 0, 0, h)
    shadowFill.addColorStop(0, SHADOW_TOP)
    shadowFill.addColorStop(1, SHADOW_BOTTOM)
  }
  shadowCtx.globalAlpha = 1
  shadowCtx.globalCompositeOperation = 'copy'
  shadowCtx.drawImage(bodyCanvas, 0, 0, w, h)
  shadowCtx.globalCompositeOperation = 'source-in'
  shadowCtx.fillStyle = shadowFill
  shadowCtx.fillRect(0, 0, w, h)
  shadowCtx.globalCompositeOperation = 'source-atop'
  shadowCtx.globalAlpha = SHADOW_TINT
  shadowCtx.fillStyle = color
  shadowCtx.fillRect(0, 0, w, h)

  const halo = tintGlow(glowCanvas, color)
  const width = (bodyCanvas.width / bodyCanvas.height) * height
  const pad = height * 0.05
  ctx.save()
  // Mirror so that moving right moves the player right on screen
  ctx.translate(centerX, 0)
  ctx.scale(-1, 1)
  ctx.drawImage(halo, -width / 2 - pad, top - pad, width + pad * 2, height + pad * 2)
  ctx.drawImage(shadow, -width / 2, top, width, height)
  ctx.restore()
}
