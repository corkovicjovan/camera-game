/**
 * Finds a new deploy and switches to it only while the player is on the menu, so a game never
 * reloads under the player.
 *
 * The service worker (vite-plugin-pwa in prompt mode) installs a new version next to the old one
 * and waits. When the menu shows, this code tells the waiting worker to take over and reloads.
 * The player's scores and settings are in localStorage, so the reload loses nothing.
 */

const CHECK_EVERY_MS = 30 * 60 * 1000

interface UpdateHooks {
  /** True when a reload now loses nothing: the menu shows and no game or camera runs. */
  canSwap: () => boolean
  /** Shows the "New games!" splash just before the reload. */
  beforeSwap: () => void
}

let hooks: UpdateHooks = { canSwap: () => false, beforeSwap: () => {} }
let registration: ServiceWorkerRegistration | undefined
/** The code that runs is older than the newest installed service worker. */
let outdated = false
let swapping = false

export function startUpdates(updateHooks: UpdateHooks): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  hooks = updateHooks
  const sw = navigator.serviceWorker
  // A first install takes control without an update: nothing is outdated then
  const hadController = sw.controller !== null

  sw.addEventListener('controllerchange', () => {
    if (swapping) {
      location.reload()
    } else if (hadController) {
      // Another tab let the new version take over; this tab switches when it is on the menu
      markOutdated()
    }
  })

  const register = (): void => {
    sw.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .then((reg) => {
        registration = reg
        if (reg.waiting && sw.controller) markOutdated()
        if (reg.installing) watch(reg.installing)
        reg.addEventListener('updatefound', () => {
          if (reg.installing) watch(reg.installing)
        })
        setInterval(checkForUpdate, CHECK_EVERY_MS)
      })
      .catch((error) => console.error('Service worker registration failed:', error))
  }
  // Register after the page has loaded, so the precache download does not slow the first start
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })

  // An installed app or a tab can stay open for days: look again when it comes back
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkForUpdate()
  })
}

function watch(worker: ServiceWorker): void {
  worker.addEventListener('statechange', () => {
    // With no controller this is the first install, not an update
    if (worker.state === 'installed' && navigator.serviceWorker.controller) markOutdated()
  })
}

function markOutdated(): void {
  outdated = true
  swapIfIdle()
}

/** Asks the server for a new sw.js. */
export function checkForUpdate(): void {
  if (!registration || registration.installing || !navigator.onLine) return
  registration.update().catch(() => {
    // Offline or server error: try again at the next check
  })
}

/** Switches to the new version if one is ready and the player is on the menu. */
export function swapIfIdle(): void {
  if (!outdated || swapping || !hooks.canSwap()) return
  swapping = true
  hooks.beforeSwap()
  // Long enough to see the splash; the reload itself takes about a second more
  setTimeout(() => {
    const waiting = registration?.waiting
    // controllerchange reloads once the new worker controls the page
    if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' })
    // The new worker already controls the page (another tab swapped): only the page is old
    else location.reload()
  }, 1000)
}
