#!/usr/bin/env node
// Turns the raw Nano Banana images into the files the app ships.
// Needs only ImageMagick 7 (`magick`, Apache-2.0 style license). No API key, no network.
//
//   node scripts/art/postprocess.mjs [--only id,id]
//
// Reads raw PNGs from ART_WORK_DIR/raw (default ~/.cache/camera-game-art/raw).
// A missing raw image is skipped with a note.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..', '..')
const rawDir = join(process.env.ART_WORK_DIR || join(homedir(), '.cache', 'camera-game-art'), 'raw')
const onlyArg = process.argv.indexOf('--only')
const only = onlyArg >= 0 ? process.argv[onlyArg + 1].split(',') : null
const spec = JSON.parse(readFileSync(join(here, 'assets.json'), 'utf8'))

const SPLASH_BG = '#BFEAFB'
// iOS launch screens, portrait pixel size and CSS size. Landscape is the same size turned.
const APPLE_SPLASH = [
  [2048, 2732, 1024, 1366, 2], // iPad Pro 12.9
  [1668, 2388, 834, 1194, 2], // iPad Pro 11
  [1640, 2360, 820, 1180, 2], // iPad Air 10.9, iPad 10th gen
  [1620, 2160, 810, 1080, 2], // iPad 10.2
  [1536, 2048, 768, 1024, 2], // iPad 9.7, iPad mini 5
  [1488, 2266, 744, 1133, 2], // iPad mini 6
  [1320, 2868, 440, 956, 3], // iPhone 16 Pro Max
  [1206, 2622, 402, 874, 3], // iPhone 16 Pro
  [1290, 2796, 430, 932, 3], // iPhone 14 Pro Max to 16 Plus
  [1179, 2556, 393, 852, 3], // iPhone 14 Pro to 16
  [1284, 2778, 428, 926, 3], // iPhone 12/13 Pro Max, 14 Plus
  [1170, 2532, 390, 844, 3], // iPhone 12 to 14
  [1125, 2436, 375, 812, 3], // iPhone X, XS, 11 Pro, 12/13 mini
  [1242, 2688, 414, 896, 3], // iPhone XS Max, 11 Pro Max
  [828, 1792, 414, 896, 2], // iPhone XR, 11
  [750, 1334, 375, 667, 2] // iPhone SE, 8
]

const magick = (...a) => execFileSync('magick', a.flat(), { encoding: 'utf8', maxBuffer: 64 << 20 })
const out = (rel) => {
  const p = join(repo, rel)
  mkdirSync(dirname(p), { recursive: true })
  return p
}
const enc = (rel, q) =>
  rel.endsWith('.webp')
    ? ['-quality', String(q), '-define', 'webp:method=6', '-define', 'webp:alpha-quality=90']
    : rel.endsWith('.jpg')
      ? ['-quality', String(q), '-sampling-factor', '4:2:0', '-interlace', 'JPEG']
      : ['-define', 'png:compression-level=9', '-define', 'png:exclude-chunks=date,time']

// One shipped file: `size` = trimmed transparent object fit into a square, `w`/`h` = cover crop.
function ship(raw, s) {
  const q = s.q ?? 82
  if (s.size) {
    magick(raw, '-trim', '+repage', '-resize', `${s.size}x${s.size}`, '-background', 'none',
      '-gravity', 'center', '-extent', `${s.size}x${s.size}`, '-strip', enc(s.out, q), out(s.out))
  } else {
    magick(raw, '-resize', `${s.w}x${s.h}^`, '-gravity', 'center', '-extent', `${s.w}x${s.h}`,
      '-alpha', 'off', '-strip', enc(s.out, q), out(s.out))
  }
}

// PNG icons get 256-color quantization: the gradient stays smooth enough at icon sizes.
const png = (raw, size, rel) =>
  magick(raw, '-resize', `${size}x${size}`, '-alpha', 'off', '-strip', '-dither', 'FloydSteinberg',
    '-colors', '256', enc(rel, 0), `PNG8:${out(rel)}`)

const post = {
  icons(raw) {
    png(raw, 192, 'public/icons/icon-192.png')
    png(raw, 512, 'public/icons/icon-512.png')
    for (const s of [180, 167, 152]) png(raw, s, `public/icons/apple-touch-icon-${s}.png`)
    png(raw, 32, 'public/favicon-32.png')
    const tmp = join(tmpdir(), 'favicon-48.png')
    magick(raw, '-resize', '48x48', '-alpha', 'off', tmp)
    magick(tmp, '-define', 'icon:auto-resize=48,32,16', out('public/favicon.ico'))
    rmSync(tmp)
  },
  maskable(raw) {
    png(raw, 512, 'public/icons/maskable-512.png')
  },
  splash(raw) {
    const hero = join(tmpdir(), 'splash-hero-trim.png')
    magick(raw, '-trim', '+repage', hero)
    for (const [pw, ph] of APPLE_SPLASH) {
      for (const [w, h] of [[pw, ph], [ph, pw]]) {
        const side = Math.round(Math.min(w, h) * 0.5)
        const rel = `public/art/splash/apple-splash-${w}x${h}.png`
        magick('-size', `${w}x${h}`, `xc:${SPLASH_BG}`, '(', hero, '-resize', `${side}x${side}`, ')',
          '-gravity', 'center', '-composite', '-alpha', 'off', '-strip', '-dither', 'FloydSteinberg',
          '-colors', '256', enc(rel, 0), `PNG8:${out(rel)}`)
      }
    }
    rmSync(hero)
  },
  avatarParts(raw, a) {
    const dir = `public/art/avatars/${a.character}`
    // Find each separate piece on the transparent sheet.
    const report = magick(raw, '-alpha', 'extract', '-threshold', '40%',
      '-define', 'connected-components:verbose=true',
      '-define', `connected-components:area-threshold=${a.minPartArea ?? 4000}`,
      '-connected-components', '8', 'null:')
    const pieces = report.split('\n')
      .map((l) => l.match(/^\s*\d+: (\d+)x(\d+)\+(\d+)\+(\d+) [\d.]+,[\d.]+ (\d+) (?:gray\(255\)|srgb\(255,255,255\)|white)/))
      .filter(Boolean)
      .map(([, w, h, x, y]) => ({ w: +w, h: +h, x: +x, y: +y }))
    // Group into rows by vertical overlap, then left to right.
    pieces.sort((p, q) => p.y + p.h / 2 - (q.y + q.h / 2))
    const rows = []
    for (const p of pieces) {
      const row = rows.find((r) => p.y < r.bottom && p.y + p.h > r.top && Math.abs(p.y + p.h / 2 - r.mid) < r.h / 2)
      if (row) row.items.push(p)
      else rows.push({ top: p.y, bottom: p.y + p.h, mid: p.y + p.h / 2, h: p.h, items: [p] })
    }
    const names = a.parts
    const found = rows.map((r) => r.items.sort((p, q) => p.x - q.x))
    const shape = found.map((r) => r.length).join(',')
    if (shape !== names.map((r) => r.length).join(',')) {
      throw new Error(`${a.id}: found rows of ${shape} pieces, expected ${names.map((r) => r.length).join(',')}`)
    }
    // One scale for all parts, so the parts keep their sizes to each other.
    const pad = 8
    const scale = 256 / Math.max(...found.flat().map((p) => Math.max(p.w, p.h) + 2 * pad))
    const rig = { character: a.character, scaleFromSheet: Math.round(scale * 1e4) / 1e4, parts: {}, notes: a.rigNotes }
    names.flat().forEach((name, i) => {
      const p = found.flat()[i]
      const rel = `${dir}/${name}.webp`
      magick(raw, '-crop', `${p.w + 2 * pad}x${p.h + 2 * pad}+${p.x - pad}+${p.y - pad}`, '+repage',
        '-resize', `${(scale * 100).toFixed(3)}%`, '-strip', enc(rel, 85), out(rel))
      const [w, h] = magick(join(repo, rel), '-format', '%w %h', 'info:').split(' ').map(Number)
      rig.parts[name] = { file: `${name}.webp`, width: w, height: h, ...a.pivots[name](joints(join(repo, rel))) }
    })
    writeFileSync(out(`${dir}/rig.json`), JSON.stringify(rig, null, 2) + '\n')
  }
}

// Joint centers of a part, as fractions of the image (x right, y down). A joint is the
// round cap at the top or bottom end: its center is the middle of a thin band of the
// opaque pixels near that end, one cap radius in from the end.
function joints(file) {
  const [w, h] = magick(file, '-format', '%w %h', 'info:').split(' ').map(Number)
  const box = (crop) => {
    const m = magick(file, ...(crop ? ['-crop', crop, '+repage'] : []), '-alpha', 'extract',
      '-threshold', '50%', '-format', '%@', 'info:').match(/(\d+)x(\d+)\+(\d+)\+(\d+)/)
    return m.slice(1).map(Number)
  }
  const [, bh, , by] = box()
  const band = Math.max(2, Math.round(bh * 0.04))
  const end = (top) => {
    const y = top ? by + Math.round(bh * 0.06) : by + bh - Math.round(bh * 0.06) - band
    const [bw, , bx] = box(`${w}x${band}+0+${y}`)
    const r = bw / 2
    const r3 = (n) => Math.round(n * 1000) / 1000
    return [r3((bx + r) / w), r3((top ? by + r : by + bh - r) / h)]
  }
  return { top: end(true), bottom: end(false) }
}

const limb = (j) => ({ pivot: j.top, attach: j.bottom })
// The neck stub is too short for joints(), and the torso has side joints, so these
// points were read from the robot sheet by eye. Tune them in ?sim.
const PIVOTS = {
  head: () => ({ pivot: [0.5, 0.95] }),
  torso: () => ({ pivot: [0.5, 0.88], neck: [0.5, 0.05], shoulderLeft: [0.11, 0.27], shoulderRight: [0.89, 0.27], hipLeft: [0.28, 0.88], hipRight: [0.72, 0.88] }),
  'upper-arm': limb,
  forearm: limb,
  'hand-open': (j) => ({ pivot: j.top }),
  'hand-fist': (j) => ({ pivot: j.top }),
  thigh: limb,
  shin: limb,
  foot: (j) => ({ pivot: j.top })
}

for (const a of spec.assets) {
  if (only && !only.includes(a.id)) continue
  const raw = join(rawDir, `${a.id}.png`)
  if (!existsSync(raw)) {
    console.log(`skip ${a.id}: no raw image`)
    continue
  }
  if (a.post) post[a.post](raw, { ...a, pivots: PIVOTS })
  for (const s of a.ship || []) ship(raw, s)
  console.log(`done ${a.id}`)
}
