#!/usr/bin/env node
// Size budget: fails the build when dist/ grows over the limits in scripts/size-budget.json.
// `npm run build` runs it after `vite build`. 1 kB = 1000 bytes, as vite prints it.
//
//   node scripts/size-budget.mjs
//
// Checks: the entry JS and CSS that the menu waits for (gzip), each other JS chunk (gzip), each
// picture in dist, each small menu card picture, and the total of the service worker precache.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist')
const limits = JSON.parse(readFileSync(join(import.meta.dirname, 'size-budget.json'), 'utf8'))

const files = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]))
const kB = (bytes) => bytes / 1000
const gzipKB = (file) => kB(gzipSync(readFileSync(file)).length)
const sizeKB = (file) => kB(statSync(file).size)

const html = readFileSync(join(dist, 'index.html'), 'utf8')
const entryJs = html.match(/<script type="module"[^>]* src="\/([^"]+\.js)"/)?.[1]
const entryCss = html.match(/<link rel="stylesheet"[^>]* href="\/([^"]+\.css)"/)?.[1]
if (!entryJs || !entryCss) throw new Error('size-budget: no entry script or stylesheet in dist/index.html')

const all = files(dist).map((file) => relative(dist, file))
const sw = readFileSync(join(dist, 'sw.js'), 'utf8')
const precache = [...new Set([...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]))]

/** [what, size in kB, limit in kB] */
const checks = [
  [`entry JS ${entryJs} (gzip)`, gzipKB(join(dist, entryJs)), limits.entryJsGzipKB],
  [`entry CSS ${entryCss} (gzip)`, gzipKB(join(dist, entryCss)), limits.entryCssGzipKB],
  ...all.filter((f) => f.endsWith('.js') && f.startsWith('assets/') && f !== entryJs)
    .map((f) => [`JS chunk ${f} (gzip)`, gzipKB(join(dist, f)), limits.chunkJsGzipKB]),
  ...all.filter((f) => /\.(webp|png|jpe?g|avif|gif)$/.test(f))
    .map((f) => [`picture ${f}`, sizeKB(join(dist, f)), /^art\/cards\/.+-256\.webp$/.test(f) ? limits.menuCardKB : limits.imageKB]),
  ['service worker precache, total', precache.reduce((sum, f) => sum + sizeKB(join(dist, f)), 0), limits.precacheKB]
]

const over = checks.filter(([, size, limit]) => size > limit)
// The biggest of each kind, so the log shows how close the build is
const show = (prefix) => checks.filter(([what]) => what.startsWith(prefix)).sort((a, b) => b[1] - a[1])[0]
for (const [what, size, limit] of [show('entry JS'), show('entry CSS'), show('JS chunk'), show('picture'), show('service')]) {
  console.log(`size-budget: ${what}: ${size.toFixed(1)} kB of ${limit} kB`)
}
for (const [what, size, limit] of over) {
  console.error(`size-budget: OVER: ${what} is ${size.toFixed(1)} kB, the limit is ${limit} kB (scripts/size-budget.json)`)
}
if (over.length) process.exit(1)
console.log(`size-budget: ok, ${checks.length} files checked`)
