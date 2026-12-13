#!/usr/bin/env node
// Privacy check: proves that the game sends nothing to another site (PRIVACY.md).
// `npm run build` runs it last, so a failure stops the deploy. `npm run privacy` runs it alone;
// without dist/ it checks the source only. Plain Node, so it runs on the Node of the build host.
//
// It fails when:
// - the source (src/, index.html, public/) or the build (dist/) has a URL to another host. The
//   only URLs allowed are in ALLOWED_URLS: links that open only when a grown-up taps them, and
//   text that the code never loads.
// - any file of the source, the build or the MediaPipe package names a known telemetry host
//   (TELEMETRY_HOSTS).
// - @mediapipe/tasks-vision is not pinned to one exact 0.10.x version in package.json and
//   package-lock.json. MediaPipe 1.0 and later sends usage metrics to Google.
// - a file in public/models has no entry in scripts/models.mjs, or its SHA-256 is not the
//   SHA-256 of the entry, or the license notice of the MediaPipe files is missing.
// - the Content-Security-Policy of netlify.toml allows a source other than the game's own
//   origin, or a privacy header is missing.
//
//   npm run privacy
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { LICENSES, MODELS, sha256 } from './models.mjs'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist')
const problems = []

/** URL prefixes that may appear; each is not a request the game makes by itself. */
const ALLOWED_URLS = [
  // The "See the code" and "Music credits" links of the Parents and Settings screens
  'https://github.com/corkovicjovan/camera-game',
  // The game's own address, in the share tags of index.html (og:url, og:image): crawlers need absolute URLs.
  // It is the game's own site, so no data goes to another host.
  'https://camera-game.dropapp.net/',
  // XML namespace names of SVG, not addresses that load
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
  // Text of a Workbox console warning in dist/workbox-*.js, never loaded
  'https://bit.ly/wb-precache'
]

/** Hosts of analytics, crash reports and usage metrics. Any mention fails, with or without a URL. */
const TELEMETRY_HOSTS = [
  'odml.pa.googleapis.com', // MediaPipe Tasks 1.x usage metrics
  'firebaselogging.googleapis.com', 'firebaselogging-pa.googleapis.com', 'play.googleapis.com/log',
  'google-analytics.com', 'googletagmanager.com', 'analytics.google.com', 'doubleclick.net',
  'stats.g.doubleclick.net', 'app-measurement.com', 'crashlytics.com',
  'sentry.io', 'ingest.sentry.io', 'bugsnag.com', 'datadoghq.com', 'browser-intake-datadoghq.com',
  'segment.io', 'segment.com', 'mixpanel.com', 'amplitude.com', 'heap.io', 'heapanalytics.com',
  'hotjar.com', 'hotjar.io', 'clarity.ms', 'fullstory.com', 'logrocket.com', 'posthog.com',
  'plausible.io', 'umami.is', 'cloudflareinsights.com', 'newrelic.com', 'nr-data.net',
  'connect.facebook.net', 'analytics.tiktok.com', 'bat.bing.com', 'scorecardresearch.com'
]

/** Files read as text for URLs. Other files (pictures, sound, models, WASM) get the telemetry scan only. */
const TEXT = /\.(ts|mts|js|mjs|cjs|css|html|json|webmanifest|svg|xml|txt|md|toml)$/
/** Files in public/ and dist/ that are license texts: their URLs are the license's own references. */
const LICENSE_TEXT = /(^|\/)licenses\//

const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [])
  .flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
const rel = (file) => relative(root, file)

// Absolute URLs, and protocol-relative URLs where the code loads something
const URL_PATTERNS = [
  /\b(?:https?|wss?|ftp):\/\/[^\s"'`<>()\\,;]+/gi,
  /(?:src|href|action|poster)\s*=\s*["']\/\/[^"'\s]+/gi,
  /(?:url\(\s*["']?|import\s*\(?\s*["']|from\s*["']|fetch\(\s*["'`]|importScripts\(\s*["'`])\/\/[^\s"'`)]+/gi
]

function scanUrls(file, text) {
  for (const pattern of URL_PATTERNS) {
    for (const [url] of text.matchAll(pattern)) {
      if (!ALLOWED_URLS.some((allowed) => url.startsWith(allowed))) {
        const line = text.slice(0, text.indexOf(url)).split('\n').length
        problems.push(`${rel(file)}:${line}: URL to another site: ${url.slice(0, 120)}`)
      }
    }
  }
}

function scanTelemetry(file, bytes) {
  for (const host of TELEMETRY_HOSTS) {
    if (bytes.includes(host)) problems.push(`${rel(file)}: names the telemetry host ${host}`)
  }
}

// 1. URLs and telemetry hosts in the source and the build
const sourceFiles = [
  ...walk(join(root, 'src')),
  join(root, 'index.html'),
  join(root, 'vite.config.ts'),
  ...walk(join(root, 'public'))
]
const distFiles = walk(dist)
const packageFiles = walk(join(root, 'node_modules', '@mediapipe'))
for (const file of [...sourceFiles, ...distFiles]) {
  const bytes = readFileSync(file)
  scanTelemetry(file, bytes)
  if (TEXT.test(file) && !LICENSE_TEXT.test(rel(file))) scanUrls(file, bytes.toString('utf8'))
}
for (const file of packageFiles) scanTelemetry(file, readFileSync(file))

// 2. MediaPipe pinned to one exact 0.10.x version
const MEDIAPIPE = '@mediapipe/tasks-vision'
const EXACT_0_10 = /^0\.10\.\d+(-[0-9A-Za-z.]+)?$/
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
const wanted = pkg.dependencies?.[MEDIAPIPE] ?? pkg.devDependencies?.[MEDIAPIPE]
if (!EXACT_0_10.test(wanted ?? '')) {
  problems.push(`package.json: ${MEDIAPIPE} is "${wanted}". Pin one exact 0.10.x version (no ^ or ~). Version 1.0 and later sends usage metrics to Google.`)
}
const lockRoot = lock.packages?.['']
if ((lockRoot?.dependencies?.[MEDIAPIPE] ?? lockRoot?.devDependencies?.[MEDIAPIPE]) !== wanted) {
  problems.push(`package-lock.json: the root entry of ${MEDIAPIPE} does not match package.json. Run npm install.`)
}
for (const [path, entry] of Object.entries(lock.packages ?? {})) {
  if (!path.endsWith(`node_modules/${MEDIAPIPE}`)) continue
  if (entry.version !== wanted) problems.push(`package-lock.json: ${path} is ${entry.version}, package.json pins ${wanted}`)
}
for (const path of Object.keys(lock.packages ?? {})) {
  const name = path.split('node_modules/').pop()
  if (name.startsWith('@mediapipe/') && name !== MEDIAPIPE) problems.push(`package-lock.json: ${name} is not checked by this script. Pin it and add it here.`)
}
const installed = join(root, 'node_modules', MEDIAPIPE, 'package.json')
if (existsSync(installed) && JSON.parse(readFileSync(installed, 'utf8')).version !== wanted) {
  problems.push(`node_modules/${MEDIAPIPE} does not match package.json. Run npm ci.`)
}

// 3. Every model is self-hosted, listed, unchanged and has a license notice
const modelsDir = join(root, 'public', 'models')
const listed = new Map(MODELS.map((model) => [model.file, model]))
for (const file of walk(modelsDir)) {
  const name = relative(join(root, 'public'), file).split('\\').join('/')
  const model = listed.get(name)
  if (!model) problems.push(`public/${name}: no entry in scripts/models.mjs`)
  else if (sha256(readFileSync(file)) !== model.sha256) problems.push(`public/${name}: SHA-256 is not the one in scripts/models.mjs. A changed model needs a new path.`)
}
for (const model of MODELS) {
  if (!existsSync(join(root, 'public', model.file))) problems.push(`scripts/models.mjs: public/${model.file} does not exist. Run node scripts/models.mjs`)
  if (!LICENSES.includes(model.license)) problems.push(`scripts/models.mjs: ${model.file} has license "${model.license}", allowed: ${LICENSES.join(', ')}`)
  if (!model.source?.startsWith('https://') || !/^[0-9a-f]{64}$/.test(model.sha256 ?? '')) problems.push(`scripts/models.mjs: ${model.file} needs a source URL and a SHA-256`)
}
for (const notice of ['LICENSE.txt', 'NOTICE.txt']) {
  if (!existsSync(join(root, 'public', 'licenses', 'mediapipe', notice))) problems.push(`public/licenses/mediapipe/${notice} is missing (Apache-2.0 notice of the MediaPipe files)`)
}
if (distFiles.length) {
  for (const file of [`mediapipe/${wanted}/wasm/vision_wasm_internal.wasm`, `mediapipe/${wanted}/wasm/vision_wasm_internal.js`, ...MODELS.map((m) => m.file)]) {
    if (!existsSync(join(dist, file))) problems.push(`dist/${file} is missing: the game would not find it on its own origin`)
  }
}

// 4. The browser blocks everything else: the headers of netlify.toml
const toml = readFileSync(join(root, 'netlify.toml'), 'utf8')
const allPages = toml.split('[[headers]]').find((block) => /for\s*=\s*"\/\*"/.test(block)) ?? ''
const header = (name) => allPages.match(new RegExp(`^\\s*"?${name}"?\\s*=\\s*"([^"]*)"`, 'm'))?.[1]
const csp = header('Content-Security-Policy')
if (!csp) {
  problems.push('netlify.toml: no Content-Security-Policy for "/*"')
} else {
  const directives = new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([name, ...sources]) => [name, sources]))
  // A source other than these is another site, or a wildcard
  const SAFE = ["'self'", "'none'", 'data:', 'blob:', "'wasm-unsafe-eval'", "'unsafe-eval'", "'unsafe-inline'"]
  for (const [name, sources] of directives) {
    for (const source of sources) if (!SAFE.includes(source)) problems.push(`netlify.toml: CSP ${name} allows "${source}". Only the game's own origin is allowed.`)
  }
  for (const name of ['default-src', 'connect-src', 'script-src', 'worker-src', 'img-src', 'media-src', 'font-src', 'style-src', 'frame-ancestors']) {
    if (!directives.has(name)) problems.push(`netlify.toml: CSP has no ${name}`)
  }
  if (directives.get('frame-ancestors')?.join(' ') !== "'none'") problems.push("netlify.toml: CSP frame-ancestors must be 'none'")
  for (const name of ['connect-src', 'default-src']) {
    if (directives.get(name)?.join(' ') !== "'self'") problems.push(`netlify.toml: CSP ${name} must be 'self' only`)
  }
}
if (header('Referrer-Policy') !== 'no-referrer') problems.push('netlify.toml: Referrer-Policy must be no-referrer')
const permissions = header('Permissions-Policy') ?? ''
for (const rule of ['camera=(self)', 'microphone=()', 'geolocation=()']) {
  if (!permissions.split(/\s*,\s*/).includes(rule)) problems.push(`netlify.toml: Permissions-Policy needs ${rule}`)
}

if (problems.length) {
  for (const problem of problems) console.error(`privacy-check: ${problem}`)
  console.error(`privacy-check: FAIL, ${problems.length} problems. Read PRIVACY.md.`)
  process.exit(1)
}
console.log(`privacy-check: ok, ${sourceFiles.length} source files, ${distFiles.length} dist files, ${MODELS.length} models, ${MEDIAPIPE} ${wanted}`)
