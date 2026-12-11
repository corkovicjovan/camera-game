import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const mediapipeVersion: string = JSON.parse(
  readFileSync(new URL('./node_modules/@mediapipe/tasks-vision/package.json', import.meta.url), 'utf8')
).version

export default defineConfig({
  define: {
    __MEDIAPIPE_VERSION__: JSON.stringify(mediapipeVersion)
  },
  plugins: [
    VitePWA({
      // The new service worker waits, so it never takes over a running game.
      // src/updates.ts registers it and switches to it when the menu shows.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.svg'],
      manifest: {
        name: 'Camera Games',
        short_name: 'Camera Games',
        description: 'Move your body to play: camera games for kids',
        theme_color: '#5EC8F2',
        background_color: '#BFEAFB',
        display: 'standalone',
        orientation: 'any',
        icons: [
          {
            src: 'icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml'
          },
          {
            src: 'icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml'
          },
          {
            src: 'icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        // The precache holds the app code and changes with each deploy. The big WASM and
        // model files stay out of it, so a code update does not download them again.
        globPatterns: ['**/*.{js,css,html,wasm,webp,svg}'],
        // One-time switch from the old autoUpdate workers, see the file
        importScripts: ['sw-prompt-migrate.js'],
        // The model and WASM URLs hold their version, so the URL is the version key: a new
        // version is a new URL and a new cache entry, and maxEntries drops the oldest one.
        // No maxAgeSeconds: a versioned file never gets stale, and an offline phone keeps it.
        runtimeCaching: [
          {
            // MediaPipe WASM, pinned to the installed package version (src/vision/fileset.ts)
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mediapipe-cache',
              expiration: { maxEntries: 10, purgeOnQuotaError: true },
              // Only real files: an error kept in a cache with no expiry would stay forever
              cacheableResponse: { statuses: [200] }
            }
          },
          {
            // Pose and hand models, so the games also start offline. A model is cached
            // the first time a game that uses it starts.
            urlPattern: /^https:\/\/storage\.googleapis\.com\/mediapipe-models\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mediapipe-models',
              expiration: { maxEntries: 6, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] }
            }
          },
          {
            // Voice lines (public/voice), so a line plays offline after it played once. The
            // hash in each file name changes with the line. Not precached: 140 files that a
            // player mostly never hears.
            urlPattern: /\/voice\/[^?#]+\.mp3$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'voice-lines',
              expiration: { maxEntries: 300, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] }
            }
          }
        ]
      }
    })
  ]
})
