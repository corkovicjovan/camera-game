/**
 * Small facts about the device, and its settings in localStorage. A browser without storage
 * keeps a setting until the page closes.
 */

export function loadSetting(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function saveSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // localStorage unavailable - the setting lasts until the page closes
  }
}

/** A phone: a touch screen with a short side under 600 CSS pixels. */
export function isPhone(): boolean {
  return matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600
}

export function isPortrait(): boolean {
  return innerHeight > innerWidth
}

/** Runs as an app from the home screen, without the browser bars. */
export function isStandalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
}

type OrientationLock = 'landscape'
type LockableOrientation = ScreenOrientation & { lock?: (orientation: OrientationLock) => Promise<void> }

/**
 * Fullscreen where the browser allows it (Android Chrome; iPhone Safari has no fullscreen for
 * pages). `landscape` also locks the screen sideways, for 2-player games. Call it in a tap.
 * A refusal changes nothing: the game runs in the page as before.
 */
export function enterFullscreen(landscape: boolean): void {
  const root = document.documentElement
  if (isStandalone() || !root.requestFullscreen) return
  const lock = (): void => {
    if (landscape) (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape').catch(() => {})
  }
  if (document.fullscreenElement) {
    lock()
    return
  }
  root.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => {})
}

/** Undoes the landscape lock of `enterFullscreen`; the page stays fullscreen. */
export function releaseOrientation(): void {
  try {
    screen.orientation?.unlock()
  } catch {
    // No lock, or no Screen Orientation API
  }
}

export type Platform = 'ios' | 'android' | 'other'

/** The system the browser runs on, for the steps that allow the camera again. */
export function platform(): Platform {
  const agent = navigator.userAgent
  // iPadOS reports a Mac; a Mac has no touch screen
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/.test(agent)) return 'android'
  return 'other'
}

/**
 * Keeps the screen on while a game runs: nobody touches the phone during play, so it would
 * dim and lock after its auto-lock time. The browser drops the lock when the page is hidden;
 * it is asked for again when the page shows. Browsers without the Wake Lock API ignore it.
 */
export class ScreenWake {
  private sentinel: WakeLockSentinel | null = null
  private wanted = false
  private asking = false

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.wanted) this.request()
    })
  }

  hold(): void {
    this.wanted = true
    this.request()
  }

  release(): void {
    this.wanted = false
    const sentinel = this.sentinel
    this.sentinel = null
    sentinel?.release().catch(() => {})
  }

  private request(): void {
    if (!('wakeLock' in navigator) || this.sentinel || this.asking || document.hidden) return
    this.asking = true
    navigator.wakeLock.request('screen')
      .then((sentinel) => {
        if (!this.wanted) {
          void sentinel.release()
          return
        }
        this.sentinel = sentinel
        sentinel.addEventListener('release', () => {
          if (this.sentinel === sentinel) this.sentinel = null
        })
      })
      // Battery saver or a browser policy can refuse it; the game still runs
      .catch(() => {})
      .finally(() => {
        this.asking = false
      })
  }
}
