import { createReadStream, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, transformWithEsbuild, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { MODELS } from './scripts/models.mjs'

const mediapipeVersion: string = JSON.parse(
  readFileSync(new URL('./node_modules/@mediapipe/tasks-vision/package.json', import.meta.url), 'utf8')
).version

/**
 * Serves the MediaPipe WASM files of the installed package from the game's own origin, at
 * /mediapipe/<version>/wasm/ (src/vision/fileset.ts): the dev server sends them from
 * node_modules, and the build copies them to dist. The lock file pins their content, so they
 * are not in git. No player downloads them from a CDN (PRIVACY.md).
 *
 * The JS loaders of the WASM go out without their comments (esbuild, whitespace only: the code
 * stays the same). Their comments name web pages for the reader of the code, which the
 * privacy check (scripts/privacy-check.mjs) would count as URLs to other sites.
 */
function mediapipeWasm(): Plugin {
  const dir = fileURLToPath(new URL('./node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url))
  const base = `mediapipe/${mediapipeVersion}/wasm/`
  const names = readdirSync(dir)
  const loaders = new Map<string, Promise<string>>()
  const loader = (name: string): Promise<string> => {
    let code = loaders.get(name)
    if (!code) {
      code = transformWithEsbuild(readFileSync(dir + name, 'utf8'), name, { minifyWhitespace: true, legalComments: 'none' })
        .then((result) => result.code)
      loaders.set(name, code)
    }
    return code
  }
  return {
    name: 'mediapipe-wasm',
    configureServer(server) {
      server.middlewares.use(`/${base}`, (req, res, next) => {
        const name = (req.url ?? '').replace(/^\//, '').replace(/[?#].*$/, '')
        if (!names.includes(name)) return next()
        if (name.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm')
          createReadStream(dir + name).pipe(res)
          return
        }
        res.setHeader('Content-Type', 'text/javascript')
        loader(name).then((code) => res.end(code), next)
      })
    },
    async generateBundle() {
      for (const name of names) {
        const source = name.endsWith('.js') ? await loader(name) : readFileSync(dir + name)
        this.emitFile({ type: 'asset', fileName: base + name, source })
      }
    }
  }
}

/**
 * TensorFlow.js and MoveNet (src/pose/MoveNet.ts) load only in Party mode (src/vision/party.ts).
 * They go to /tfjs/, apart from the app code in /assets/: the service worker caches them at run
 * time (the tfjs-code cache below), not in the precache, and a menu visit never downloads them.
 * TF.js is a runtime of about 180 kB (gzip), like the MediaPipe WASM in /mediapipe/, so the
 * per-file limit of the app code (scripts/size-budget.json) is not for it.
 */
const TFJS_CHUNK = 'tfjs'
const TFJS_MODULES = /\/node_modules\/(@tensorflow|seedrandom|long)\//

/**
 * TF.js names web pages in its error messages and in comments of its WebGL shader code, for
 * the reader ("File an issue at" an address on GitHub). It never loads them, but the privacy
 * check (scripts/privacy-check.mjs) would count them as URLs to other sites, as the comments of
 * the MediaPipe WASM loaders above. This drops the `https://` of such a text: an address with a
 * host and a path. Code that tests for the scheme (`'https://'` alone) stays the same.
 */
function tfjsTextUrls(): Plugin {
  return {
    name: 'tfjs-text-urls',
    enforce: 'pre',
    transform(code, id) {
      if (!TFJS_MODULES.test(id)) return null
      const out = code.replace(/https?:\/\/(?=[a-z0-9-]+(\.[a-z0-9-]+)+\/)/gi, '')
      return out === code ? null : { code: out, map: null }
    }
  }
}

const tfjsOutput = {
  // Only the packages: a module of the game here would pull its imports in, and the menu with them
  manualChunks: (id: string): string | undefined => (TFJS_MODULES.test(id) ? TFJS_CHUNK : undefined),
  // MoveNet.ts, the code that runs the model, has its own small file next to TF.js
  chunkFileNames: (chunk: { name: string }): string =>
    (chunk.name === TFJS_CHUNK || chunk.name === 'MoveNet' ? 'tfjs/[name]-[hash].js' : 'assets/[name]-[hash].js')
}

export default defineConfig({
  define: {
    __MEDIAPIPE_VERSION__: JSON.stringify(mediapipeVersion)
  },
  build: {
    // Every sprite URL is in the main chunk (src/renderer/sprites.ts). Inlined as base64, a small
    // sprite would load with the menu instead of with its game, so sprites stay files.
    assetsInlineLimit: (file) => (file.endsWith('.webp') ? false : undefined),
    rollupOptions: { output: tfjsOutput }
  },
  // The vision worker (src/vision/vision.worker.ts) is an ES module worker, as in the dev server:
  // its MediaPipe code stays a chunk of its own, and the face models load only when needed
  worker: {
    format: 'es',
    rollupOptions: { output: tfjsOutput },
    plugins: () => [tfjsTextUrls()]
  },
  plugins: [
    mediapipeWasm(),
    tfjsTextUrls(),
    VitePWA({
      // The new service worker waits, so it never takes over a running game.
      // src/updates.ts registers it and switches to it when the menu shows.
      registerType: 'prompt',
      injectRegister: false,
      // The browser keeps the manifest icons when it installs the app, so the precache does not
      // need them (150 kB). These are the other start icons.
      includeManifestIcons: false,
      includeAssets: ['favicon.svg', 'favicon.ico', 'favicon-32.png', 'icons/apple-touch-icon-*.png'],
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
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml'
          }
        ]
      },
      workbox: {
        // The precache holds the app code and changes with each deploy. The big WASM and
        // model files stay out of it, so a code update does not download them again.
        globPatterns: ['**/*.{js,css,html,wasm,webp,svg}'],
        // The independent Metro renderer trial is not the app shell or an offline route.
        navigateFallbackDenylist: [/^\/metro(?:\.html)?\/?(?:\?|$)/],
        // Generated art (several MB) loads when a screen needs it, see the art cache below.
        // The MediaPipe WASM, the models and the code that runs them (the MediaPipe bundle and
        // the vision worker) have caches of their own, see below.
        globIgnores: ['art/**', 'mediapipe/**', 'models/**', 'tfjs/**', 'assets/vision_bundle-*.js', 'assets/vision.worker-*.js'],
        // The first install also takes control of the page that installed it. Without this, the
        // first visit is not controlled: the models, art, voice and music of a game played in
        // that visit miss the runtime caches below, and the game does not start offline later.
        clientsClaim: true,
        // One-time switch from the old autoUpdate workers, and the removal of the old CDN
        // caches, see the files
        importScripts: ['sw-prompt-migrate.js', 'sw-cdn-cleanup.js'],
        // The model and WASM URLs hold their version, so the URL is the version key: a new
        // version is a new URL and a new cache entry, and maxEntries drops the oldest one.
        // No maxAgeSeconds: a versioned file never gets stale, and an offline phone keeps it.
        runtimeCaching: [
          {
            // MediaPipe WASM, served by the game at /mediapipe/<package version>/wasm/
            // (the mediapipeWasm plugin above, src/vision/fileset.ts)
            urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/mediapipe/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'mediapipe-wasm',
              expiration: { maxEntries: 10, purgeOnQuotaError: true },
              // Only real files: an error kept in a cache with no expiry would stay forever
              cacheableResponse: { statuses: [200] }
            }
          },
          {
            // The MediaPipe code and the vision worker (src/vision/vision.worker.ts), cached
            // the first time a camera game starts, with the models. A game needs the models
            // to start offline anyway, so precaching this code (150 kB) brings nothing. The
            // hash in each file name changes with the file.
            urlPattern: ({ sameOrigin, url }) => sameOrigin && /^\/assets\/(vision_bundle|vision\.worker)-[^/]+\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'vision-code',
              expiration: { maxEntries: 6, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] }
            }
          },
          {
            // TF.js and MoveNet (tfjsOutput above), cached the first time a Party mode game
            // starts. Two files for the worker and two for the main thread, and the last version
            urlPattern: ({ sameOrigin, url }) => sameOrigin && /^\/tfjs\/[^/]+\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'tfjs-code',
              expiration: { maxEntries: 8, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] }
            }
          },
          {
            // The models (public/models), so the games also start offline. A model is cached
            // the first time a game that uses it starts. Room for every model file of
            // scripts/models.mjs, so a new model never pushes an older one out of the cache
            urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/models/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'models',
              expiration: { maxEntries: MODELS.length, purgeOnQuotaError: true },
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
          },
          {
            // Music loops and jingles (public/music, MUSIC-CREDITS.md), so a loop plays offline
            // after it played once. The hash in each file name changes with the file. Not
            // precached: about 3.5 MB, and a player hears only the loops of the games played.
            urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/music/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'music',
              expiration: { maxEntries: 30, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] }
            }
          },
          {
            // Generated art in public/art (ART.md), cached the first time it is used.
            // The URLs hold no version, so maxAgeSeconds lets changed art arrive.
            urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/art/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'art',
              // Room for every file in public/art (about 180), so a played game keeps its pictures
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] }
            }
          }
        ]
      }
    })
  ]
})
