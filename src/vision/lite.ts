/**
 * Lite profile, for slow phones: the pose model looks only for the players (no spare
 * person), it makes no silhouettes, and the camera sends a small picture (480 wide). The
 * display modes then draw the players without masks: a figure drawn from the pose points
 * (BodySegmenter.figures) is the shape of Shadow mode, and Camera mode cuts the players out
 * of the camera picture with it (a soft edge, never the whole picture). Avatar mode as before.
 *
 * `auto` (the default) turns Lite on once this device is found slow: the pose model runs on
 * the CPU, or the pose rate stays under 15 Hz while the model is what holds it back (see
 * VisionLoop). The finding is saved, so the next visit starts in Lite. Room setup has the
 * switch; a choice by hand stays. `?lite=1` or `?lite=0` in the address forces it for this
 * page (for tests).
 */
type LiteSetting = 'auto' | 'on' | 'off'

const LITE_SETTINGS: readonly LiteSetting[] = ['auto', 'on', 'off']

const SETTING_KEY = 'camera-game-lite'
/** Why auto found this device slow, e.g. "pose on CPU"; unset while it did not. */
const SLOW_KEY = 'camera-game-lite-slow'

const param = new URLSearchParams(location.search).get('lite')
const forced = param === '1' ? true : param === '0' ? false : null
const stored = load(SETTING_KEY)
let setting: LiteSetting = LITE_SETTINGS.find((s) => s === stored) ?? 'auto'
let slowReason = load(SLOW_KEY)

function load(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // localStorage unavailable: the choice lasts until the page closes
  }
}

/** True while the Lite profile applies; the camera and the models pick it up when a game starts. */
export function liteOn(): boolean {
  if (forced !== null) return forced
  return setting === 'on' || (setting === 'auto' && slowReason !== null)
}

/** True while a slow device turns Lite on by itself. */
export function liteAuto(): boolean {
  return forced === null && setting === 'auto' && slowReason === null
}

/** Why auto turned Lite on (the device was found slow); null while auto did not, or a choice by hand decides. */
export function liteAutoReason(): string | null {
  return forced === null && setting === 'auto' ? slowReason : null
}

/**
 * The switch in Room setup. Applies from the next game start, and is saved. A choice that
 * matches what auto finds stays auto.
 */
export function setLite(on: boolean): void {
  setting = on === (slowReason !== null) ? 'auto' : on ? 'on' : 'off'
  save(SETTING_KEY, setting)
}

/** This device is too slow for the full profile; auto turns Lite on from the next game start. */
export function markSlow(reason: string): void {
  if (slowReason !== null) return
  slowReason = reason
  save(SLOW_KEY, reason)
}

/** Short state for the `?stats` overlay (for developers, in English). */
// i18n-ignore
export function liteState(): string {
  const why = slowReason === null ? '' : `, slow: ${slowReason}` // i18n-ignore
  if (forced !== null) return `${forced ? 'on' : 'off'} (?lite${why})`
  return `${liteOn() ? 'on' : 'off'} (${setting}${why})`
}
