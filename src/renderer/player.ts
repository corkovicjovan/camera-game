import { avatarAspect, drawAvatars, loadAvatar, type Costume } from './avatar'
import { drawBody, drawSilhouette, floorShadows, haloPad, lightFromAbove, tintGlow, type BodyLayers, type SceneLight } from './body'
import { MadeCache, splitAlpha } from './tint'
import { t } from '../i18n'

/**
 * How the games show the players. One setting for the device and all games, saved in the
 * browser. The game rules never read it: they use the pose points only.
 */
export type DisplayMode = 'camera' | 'shadow' | 'avatar'

/** Draws the players of one camera frame; the arguments are those of `drawBody`. */
type PlayerDrawer = (
  ctx: CanvasRenderingContext2D,
  layers: BodyLayers,
  centerX: number,
  top: number,
  height: number,
  color: string,
  light?: string
) => void

interface DisplayInfo {
  /** Label (in the language of the screen) and picture of the look, a path in public/art (see ART.md). */
  readonly label: string
  readonly art: string
  /**
   * Camera pixels may show on screen: the players (or the hands in Puppet Show) cut out of
   * the camera picture over the game scene, and the whole picture in the Room setup preview
   * only. False keeps every camera pixel off the screen.
   */
  readonly showsCamera: boolean
  /** The pose model makes the players' silhouettes (masks). Off saves that work on every frame. */
  readonly usesMask: boolean
  readonly draw: PlayerDrawer
}

/**
 * A new mode (for example an avatar drawn from the pose points) is one more entry here and
 * one more name in `DisplayMode`; the games call `drawPlayer` and need no change.
 */
const MODES: Record<DisplayMode, DisplayInfo> = {
  camera: { get label() { return t('look.camera') }, art: 'settings/look-camera.webp', showsCamera: true, usesMask: true, draw: drawBody },
  shadow: { get label() { return t('look.shadow') }, art: 'settings/look-shadow.webp', showsCamera: false, usesMask: true, draw: drawShadow },
  // A robot drawn from the pose points (renderer/avatar); it needs no silhouette
  avatar: {
    get label() { return t('look.avatar') }, art: 'settings/look-avatar.webp', showsCamera: false, usesMask: false,
    draw: (ctx, _layers, centerX, top, height, color) => drawAvatars(ctx, centerX, top, height, color, costume)
  }
}

/** What the robot of Avatar mode wears, in menu order; the first is the default. */
const COSTUMES: Record<Costume, { readonly label: string; readonly icon: string }> = {
  none: { get label() { return t('costume.none') }, icon: '👕' },
  cape: { get label() { return t('costume.cape') }, icon: '🦸' },
  'cat-ears': { get label() { return t('costume.cat-ears') }, icon: '🐱' },
  crown: { get label() { return t('costume.crown') }, icon: '👑' },
  helmet: { get label() { return t('costume.helmet') }, icon: '🚀' }
}
const COSTUME_ORDER = Object.keys(COSTUMES) as Costume[]

/** In menu order; the first is the default. */
export const DISPLAY_MODES = Object.keys(MODES) as DisplayMode[]

const STORAGE_KEY = 'camera-game-display'

let { mode: current, costume } = loadSetting()
if (current === 'avatar') loadAvatar()

/** The mode after the current one, for a switch that steps through them all. */
export function nextDisplayMode(): DisplayMode {
  return DISPLAY_MODES[(DISPLAY_MODES.indexOf(current) + 1) % DISPLAY_MODES.length]
}

export function displayInfo(mode: DisplayMode = current): DisplayInfo {
  return MODES[mode]
}

export function displayMode(): DisplayMode {
  return current
}

/** False while the camera picture must not show anywhere on screen. */
export function displayShowsCamera(): boolean {
  return MODES[current].showsCamera
}

/** False while no display mode needs the players' silhouettes, so the pose model can skip them. */
export function displayUsesMask(): boolean {
  return MODES[current].usesMask
}

/** Applies at once and is saved in the browser. */
export function setDisplayMode(mode: DisplayMode): void {
  current = mode
  if (mode === 'avatar') loadAvatar()
  saveSetting()
}

/** Label and icon of a costume of the Avatar mode robot; default the one it wears. */
export function costumeInfo(of: Costume = costume): { readonly label: string; readonly icon: string } {
  return COSTUMES[of]
}

/** The costume after the current one, for a switch that steps through them all. */
export function nextCostume(): Costume {
  return COSTUME_ORDER[(COSTUME_ORDER.indexOf(costume) + 1) % COSTUME_ORDER.length]
}

/** Applies at once and is saved with the display mode. */
export function setCostume(next: Costume): void {
  costume = next
  saveSetting()
}

function saveSetting(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: current, costume }))
  } catch {
    // localStorage unavailable - the setting lasts until the page closes
  }
}

function isMode(value: unknown): value is DisplayMode {
  return typeof value === 'string' && value in MODES
}

function isCostume(value: unknown): value is Costume {
  return typeof value === 'string' && value in COSTUMES
}

/**
 * `?display=avatar` and `?costume=crown` pick a mode and a costume for this page only (for
 * tests and shared links); else the saved choice.
 */
function loadSetting(): { mode: DisplayMode; costume: Costume } {
  let stored: { mode?: unknown; costume?: unknown } | null
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as typeof stored
  } catch {
    // localStorage unavailable or corrupted - use the default
    stored = null
  }
  const params = new URLSearchParams(location.search)
  const mode = [params.get('display'), stored?.mode].find(isMode) ?? DISPLAY_MODES[0]
  return { mode, costume: [params.get('costume'), stored?.costume].find(isCostume) ?? COSTUME_ORDER[0] }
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
  color: string,
  scene?: SceneLight
): void {
  if (scene?.floor !== undefined) {
    floorShadows(ctx, layers, centerX, top, height, scene, current === 'avatar' ? avatarAspect() : undefined)
  }
  MODES[current].draw(ctx, layers, centerX, top, height, color, scene?.light)
}

/** The silhouette is drawn at this width at most; the screen draw smooths it again. */
const SHADOW_WIDTH = 320
/** A friendly blue-violet, lighter at the head, so a shadow looks like a character, not a hole. */
const SHADOW_TOP = '#7B7FE0'
const SHADOW_BOTTOM = '#3E4196'
/** How much of the player color mixes into the shadow, so 2 players stay Blue and Pink. */
const SHADOW_TINT = 0.35

/** The filled silhouettes, made once per camera frame and color (BodyLayers.revision). */
const shadows = new MadeCache()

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
  color: string,
  light?: string
): void {
  const { bodyCanvas, glowCanvas } = layers
  if (bodyCanvas.width === 0 || glowCanvas.width === 0) return

  const shadow = shadows.take(glowCanvas, layers.revision, color + (light ?? ''))
  if (shadow.stale) {
    const { canvas, ctx: g } = shadow
    const w = Math.min(SHADOW_WIDTH, bodyCanvas.width)
    const h = Math.round((w * bodyCanvas.height) / bodyCanvas.width)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const fill = g.createLinearGradient(0, 0, 0, h)
    fill.addColorStop(0, SHADOW_TOP)
    fill.addColorStop(1, SHADOW_BOTTOM)
    drawSilhouette(g, layers)
    g.globalCompositeOperation = 'source-in'
    g.fillStyle = fill
    g.fillRect(0, 0, w, h)
    g.globalCompositeOperation = 'source-atop'
    g.globalAlpha = SHADOW_TINT
    g.fillStyle = color
    g.fillRect(0, 0, w, h)
    if (light) lightFromAbove(g, light, w, h)
  }

  const glow = splitAlpha(color)
  const halo = tintGlow(layers, glow.rgb)
  const width = (bodyCanvas.width / bodyCanvas.height) * height
  const pad = haloPad(glowCanvas, height)
  ctx.save()
  // Mirror so that moving right moves the player right on screen
  ctx.translate(centerX, 0)
  ctx.scale(-1, 1)
  const alpha = ctx.globalAlpha
  ctx.globalAlpha = alpha * glow.alpha
  ctx.drawImage(halo, -width / 2 - pad, top - pad, width + pad * 2, height + pad * 2)
  ctx.globalAlpha = alpha
  ctx.drawImage(shadow.canvas, -width / 2, top, width, height)
  ctx.restore()
}
