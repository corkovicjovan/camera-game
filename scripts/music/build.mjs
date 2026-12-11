#!/usr/bin/env node
// Makes the music files in public/music from the downloaded source files (scripts/music/tracks.mjs),
// and writes src/audio/musicFiles.generated.ts and MUSIC-CREDITS.md. The source files are not in
// the repo: download them from the source links in MUSIC-CREDITS.md into one folder.
//
//   MUSIC_SOURCES=/path/to/the/downloads node scripts/music/build.mjs
//
// Needs ffmpeg with libmp3lame (Homebrew: brew install ffmpeg). Each file:
//   1. ffmpeg decodes the source to mono float samples at 44100 Hz.
//   2. The script cuts the loop (see tracks.mjs) and makes its seam continuous.
//   3. ffmpeg sets the loudness to TARGET_LUFS (the ebur128 filter measures it) and limits the
//      peaks to LIMIT_DB (the alimiter filter). The limiter runs on three copies of the loop
//      one after the other, and the file takes the middle copy, so the end of the loop and its
//      start get the same limiting.
//   4. The file holds PAD seconds of the loop end before the loop and PAD seconds of the loop
//      start after it. The game loops from PAD to PAD + loop length. A browser that keeps the
//      MP3 encoder delay (about 25 ms of silence at the file start) moves both loop points by
//      the same time, and the loop stays seamless.
//   5. ffmpeg encodes MP3, mono, 44100 Hz, BITRATE. The file name holds a hash of the content.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JINGLES, LICENSES, LOOPS, RETRIEVED } from './tracks.mjs'

const RATE = 44100
const TARGET_LUFS = -16
const LIMIT_DB = -2
const BITRATE = '64k'
const PAD = 0.25 // seconds
/** Jingles: sound starts at this level (dBFS), and each ends with a short fade. */
const SILENCE_DB = -50
const JINGLE_FADE = 0.03 // seconds

const root = join(import.meta.dirname, '..', '..')
const sources = process.env.MUSIC_SOURCES
if (!sources) {
  console.error('Set MUSIC_SOURCES to the folder with the downloaded source files.')
  process.exit(2)
}
const outDir = join(root, 'public', 'music')
const temp = mkdtempSync(join(tmpdir(), 'music-'))

function ffmpeg(args, input) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...args], { input, maxBuffer: 1 << 30 })
  if (result.status !== 0) throw new Error(`ffmpeg ${args.join(' ')}\n${result.stderr}`)
  return result
}

const RAW = ['-f', 'f32le', '-ar', String(RATE), '-ac', '1']
const toBuffer = (samples) => Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)
const fromBuffer = (buffer) => new Float32Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength))

function decode(path, filter) {
  const af = filter ? ['-af', filter] : []
  return fromBuffer(ffmpeg(['-v', 'error', '-i', path, ...af, ...RAW, 'pipe:1']).stdout)
}

/** Integrated loudness (LUFS) and true peak (dBTP) of mono samples. */
function measure(samples) {
  const log = ffmpeg([...RAW, '-i', 'pipe:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], toBuffer(samples)).stderr.toString()
  const summary = log.slice(log.lastIndexOf('Summary:'))
  return {
    lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)[1]),
    peak: Number(/Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(summary)[1])
  }
}

function gain(samples, db) {
  const factor = 10 ** (db / 20)
  return samples.map((v) => v * factor)
}

function limit(samples) {
  const ceiling = (10 ** (LIMIT_DB / 20)).toFixed(4)
  return fromBuffer(ffmpeg(['-v', 'error', ...RAW, '-i', 'pipe:0', '-af', `alimiter=limit=${ceiling}:attack=5:release=50:level=false:latency=true`, ...RAW, 'pipe:1'], toBuffer(samples)).stdout)
}

/** The samples at TARGET_LUFS, limited; `steady(samples)` gives the part to measure and keep. */
function normalize(samples, steady) {
  let db = TARGET_LUFS - measure(steady(samples)).lufs
  let out = samples
  // The limiter lowers the loudness a little: correct and limit again
  for (let pass = 0; pass < 4; pass++) {
    out = limit(gain(samples, db))
    const miss = TARGET_LUFS - measure(steady(out)).lufs
    if (Math.abs(miss) < 0.1) break
    db += miss
  }
  return { samples: out, db }
}

/** The loop of `track`, `length` samples, with a continuous seam (see tracks.mjs). */
function cutLoop(x, { mode, start, length, fade }) {
  if (start + length > x.length && mode === 'tail') throw new Error('loop longer than the file')
  const y = Float32Array.from(x.subarray(start, start + length))
  if (mode === 'tail') {
    // The ring-out after the loop goes onto its start, the sound before it onto its end
    const after = x.subarray(start + length)
    for (let i = 0; i < Math.min(after.length, length); i++) y[i] += after[i]
    const before = x.subarray(0, start)
    for (let i = 0; i < Math.min(before.length, length); i++) y[length - before.length + i] += before[i]
  } else {
    if (start + length + fade > x.length) throw new Error('no repeat after the loop end')
    for (let i = 0; i < fade; i++) {
      const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / fade)
      y[i] = x[start + i] * w + x[start + length + i] * (1 - w)
    }
  }
  return y
}

function encode(samples, name) {
  const wav = join(temp, `${name}.f32`)
  const mp3 = join(temp, `${name}.mp3`)
  writeFileSync(wav, toBuffer(samples))
  ffmpeg(['-v', 'error', '-y', ...RAW, '-i', wav, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', BITRATE, mp3])
  return readFileSync(mp3)
}

function save(slot, mp3) {
  const hash = createHash('sha256').update(mp3).digest('hex').slice(0, 8)
  const file = `music/${slot}.${hash}.mp3`
  writeFileSync(join(root, 'public', file), mp3)
  return file
}

function source(track) {
  const path = join(sources, track.source)
  const sha = createHash('sha256').update(readFileSync(path)).digest('hex')
  if (sha !== track.sha256) throw new Error(`${track.source}: SHA-256 ${sha}, expected ${track.sha256}`)
  return path
}

const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length)
const seconds = (samples) => (samples / RATE).toFixed(2)

mkdirSync(outDir, { recursive: true })
for (const file of readdirSync(outDir)) rmSync(join(outDir, file))

const results = []
for (const track of LOOPS) {
  const loop = cutLoop(decode(source(track), track.filter), track)
  const L = loop.length
  const pad = Math.round(PAD * RATE)
  const three = new Float32Array(3 * L)
  for (let i = 0; i < 3; i++) three.set(loop, i * L)
  const { samples, db } = normalize(three, (s) => s.subarray(L, 2 * L))
  const padded = samples.slice(L - pad, 2 * L + pad)
  const mp3 = encode(padded, track.slot)
  const file = save(track.slot, mp3)
  // The decoded file: loudness of one loop, and the seam: the sound around the loop end must be
  // the sound around the loop start (the difference is only the MP3 noise)
  const decoded = decode(join(root, 'public', file))
  const loopPart = decoded.subarray(pad, pad + L)
  const { lufs, peak } = measure(loopPart)
  const w = 2205
  const atStart = decoded.subarray(pad - w, pad + w)
  const atEnd = decoded.subarray(pad + L - w, pad + L + w)
  const seam = rms(atStart.map((v, i) => v - atEnd[i])) / rms(atStart)
  if (seam > 0.3) throw new Error(`${track.slot}: the seam differs by ${seam.toFixed(2)}`)
  results.push({ track, file, bytes: mp3.length, loop: L / RATE, total: decoded.length / RATE, lufs, peak, db, seam, loopStart: pad / RATE, loopEnd: (pad + L) / RATE })
}

for (const track of JINGLES) {
  const x = decode(source(track))
  const threshold = 10 ** (SILENCE_DB / 20)
  const first = x.findIndex((v) => Math.abs(v) > threshold)
  const last = x.findLastIndex((v) => Math.abs(v) > threshold)
  const sound = x.slice(first, last + 1)
  const fade = Math.round(JINGLE_FADE * RATE)
  for (let i = 0; i < fade; i++) sound[sound.length - 1 - i] *= i / fade
  // Silence around the sound, so the limiter has room; measured without it
  const room = Math.round(0.1 * RATE)
  const framed = new Float32Array(sound.length + 2 * room)
  framed.set(sound, room)
  const { samples, db } = normalize(framed, (s) => s.subarray(room, room + sound.length))
  const mp3 = encode(samples.slice(room, room + sound.length), track.slot)
  const file = save(track.slot, mp3)
  const decoded = decode(join(root, 'public', file))
  const { lufs, peak } = measure(decoded)
  results.push({ track, file, bytes: mp3.length, loop: 0, total: decoded.length / RATE, lufs, peak, db })
}
rmSync(temp, { recursive: true })

// The manifest for the game
const loops = results.filter((r) => r.loop > 0)
const jingles = results.filter((r) => r.loop === 0)
writeFileSync(join(root, 'src', 'audio', 'musicFiles.generated.ts'), `// Made by scripts/music/build.mjs from scripts/music/tracks.mjs. Do not edit.

/** One recorded loop: the file in public/, and the loop points in seconds. */
export interface MusicFile {
  readonly file: string
  readonly loopStart: number
  readonly loopEnd: number
}

export const MUSIC_FILES = {
${loops.map((r) => `  ${r.track.slot}: { file: '${r.file}', loopStart: ${r.loopStart}, loopEnd: ${r.loopEnd.toFixed(6)} }`).join(',\n')}
} as const satisfies Record<string, MusicFile>

/** A recorded loop, by its mood. */
export type MusicTrack = keyof typeof MUSIC_FILES

/** Short recorded win sounds. */
export const WIN_JINGLES: readonly string[] = [
${jingles.map((r) => `  '${r.file}'`).join(',\n')}
]
`)

// The credits
const changes = (r) => {
  const t = r.track
  const cut = r.loop === 0
    ? `Cut to the sound (${seconds(r.total * RATE)} s) with a ${JINGLE_FADE * 1000} ms fade at the end`
    : t.mode === 'tail'
      ? `Cut to a ${seconds(r.loop * RATE)} s loop from ${seconds(t.start)} s, the ring-out after the loop end mixed onto the loop start${t.filter ? ', slowed down by 0.066 % so the loop is a whole number of bars' : ''}`
      : `Cut to a ${seconds(r.loop * RATE)} s loop from ${seconds(t.start)} s, with a ${Math.round((t.fade / RATE) * 1000)} ms cross-fade at the loop start`
  return `${cut}. Mixed to mono, loudness set to ${TARGET_LUFS} LUFS, peaks limited to ${LIMIT_DB} dBFS, encoded as MP3 ${BITRATE.replace('k', '')} kbit/s.`
}
const rows = results.map((r) => `| public/${r.file} | ${r.track.title} | ${r.track.author} | ${r.track.license} | ${r.track.url} | ${RETRIEVED} | ${changes(r)} |`)
writeFileSync(join(root, 'MUSIC-CREDITS.md'), `# Music credits

The MIT license of this repo covers the code only. Each music file in \`public/music/\` keeps the
license in the table below. No file needs a credit by its license (CC0 and public domain), but
the authors get one here.

The last column says what changed from the source file. \`scripts/music/build.mjs\` makes the
files from the source files. \`npm run music:check\` (part of \`npm run build\`) fails when a file
has no row here, or when its license is not in this list:

${Object.entries(LICENSES).map(([id, url]) => `- \`${id}\`: ${url}`).join('\n')}

| File | Title | Author | License | Source | Retrieved | Changes |
| --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

"In the Hall of the Mountain King": Edvard Grieg died in 1907, so the composition is public
domain. The Wikimedia Commons file page marks the Musopen recording \`PD-author\`: Musopen
released it to the public domain.
`)

// The table for the pull request
const kb = (b) => (b / 1024).toFixed(0)
console.log('| File | Loop (s) | File length (s) | Size (KB) | Bitrate (kbit/s) | Loudness (LUFS) | True peak (dBTP) | Gain (dB) | Seam difference |')
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
for (const r of results) {
  console.log(`| ${r.file} | ${r.loop ? r.loop.toFixed(2) : '-'} | ${r.total.toFixed(2)} | ${kb(r.bytes)} | ${((r.bytes * 8) / r.total / 1000).toFixed(0)} | ${r.lufs.toFixed(1)} | ${r.peak.toFixed(1)} | ${r.db.toFixed(1)} | ${r.seam === undefined ? '-' : r.seam.toFixed(3)} |`)
}
console.log(`Total: ${kb(results.reduce((s, r) => s + r.bytes, 0))} KB in ${results.length} files`)
