// Imported by sw.js (vite.config.ts, workbox.importScripts).
//
// Before December 2026 the game loaded the MediaPipe WASM from cdn.jsdelivr.net and the models
// from storage.googleapis.com, and kept them in the caches 'mediapipe-cache' and
// 'mediapipe-models'. The game serves these files itself now (PRIVACY.md), in the caches
// 'mediapipe-wasm' and 'models'. This deletes the old caches, so a phone does not keep about
// 30 MB that the game no longer uses. You can delete this file when no player runs a version
// from before December 2026.
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all(['mediapipe-cache', 'mediapipe-models'].map((name) => caches.delete(name))))
})
