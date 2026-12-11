// Imported by sw.js (vite.config.ts, workbox.importScripts).
//
// Versions before prompt mode have no code that tells a waiting service worker to take over,
// so the first prompt-mode worker would wait until the player closes every tab of the app.
// That worker takes over at once instead, as the old workers did. A cache marks that a
// prompt-mode worker was active here: from then on, a new worker waits and src/updates.ts
// switches to it on the menu. You can delete this file when no player runs a version from
// before December 2026.
const PROMPT_MODE_MARK = 'sw-prompt-mode'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.has(PROMPT_MODE_MARK).then((seen) => {
    if (!seen) return self.skipWaiting()
  }))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.open(PROMPT_MODE_MARK))
})
