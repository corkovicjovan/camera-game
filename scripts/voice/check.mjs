#!/usr/bin/env node
// Proves that every line in scripts/voice/lines.tsv has its English and its Serbian recording:
// one MP3 file per row and language in public/voice/en and public/voice/sr, listed in
// src/audio/voiceLines.generated.ts (English, under the right key) and voiceLines.sr.generated.ts
// (Serbian, by id), made from the current text and voice settings (the hash in the file name), and
// no file without a row. Each file is decoded (ffmpeg) and must end in silence, have no silence over
// 1.5 s inside, and peak near the level that scripts/voice/generate.py sets.
// Also proves that each spoken key is found the same way the game finds it (src/audio/voiceMatch.ts),
// and that every text the code can pass to voice.say() has a recording (scripts/voice/spoken.mjs).
//
//   npm run voice:check
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { spokenTexts } from './spoken.mjs'

const root = join(import.meta.dirname, '..', '..')
const { VOICE_LINES, VOICE_SETTINGS } = await import(join(root, 'src/audio/voiceLines.generated.ts'))
const { VOICE_SR, VOICE_SETTINGS_SR } = await import(join(root, 'src/audio/voiceLines.sr.generated.ts'))
const { findClips, normalize } = await import(join(root, 'src/audio/voiceMatch.ts'))

/** Sound limits of each file. generate.py scales every clip to a peak of 0.89; the MP3 low-pass lowers some peaks. */
const PEAK_MIN = 0.7
const PEAK_MAX = 1.0
const LONG_PAUSE_S = 1.5
const RATE = 24000

const problems = []

/** The rows of a TSV file of scripts/voice, as arrays of trimmed cells, with their line number. */
function readTsv(name) {
  const rows = []
  for (const [index, raw] of readFileSync(join(import.meta.dirname, name), 'utf8').split('\n').entries()) {
    if (!raw.trim() || raw.startsWith('#')) continue
    const cells = raw.split('\t').map((cell) => cell.trim())
    if (cells[0] !== 'id') rows.push({ line: index + 1, cells })
  }
  return rows
}

const rows = readTsv('lines.tsv').map(({ line, cells }) => ({
  line,
  id: cells[0],
  key: cells[1],
  emotion: cells[3],
  en: { text: cells[2] || cells[1], take: Number(cells[4] || 0) }
}))
const byId = new Map(rows.map((row) => [row.id, row]))
for (const { line, cells } of readTsv('lines.sr.tsv')) {
  const row = byId.get(cells[0])
  if (!row) problems.push(`lines.sr.tsv:${line} ${cells[0]}: not in lines.tsv`)
  else row.sr = { text: cells[1], take: Number(cells[2] || 0) }
}

/** The hash in a file name. scripts/voice/generate.py clip_hash computes the same. */
function hashOf(settings, controls, line) {
  const { emotions, ...base } = settings
  return createHash('sha1')
    .update([JSON.stringify(base), JSON.stringify(controls), String(line.take), line.text].join('|'))
    .digest('hex').slice(0, 8)
}

const english = new Map()
for (const [key, list] of Object.entries(VOICE_LINES)) for (const clip of list) english.set(clip.id, { ...clip, key })

/** Every file to decode: [label, path under public]. */
const files = []
for (const row of rows) {
  const clip = english.get(row.id)
  if (!clip) {
    problems.push(`lines.tsv:${row.line} ${row.id}: not in the English manifest. Run npm run voice -- en`)
  } else {
    english.delete(row.id)
    if (clip.key !== normalize(row.key)) problems.push(`${row.id}: manifest key "${clip.key}", lines.tsv key "${row.key}"`)
    const controls = VOICE_SETTINGS.emotions[row.emotion]
    if (!controls) problems.push(`lines.tsv:${row.line} ${row.id}: emotion "${row.emotion}" has no controls`)
    else if (clip.file !== `voice/en/${row.id}.${hashOf(VOICE_SETTINGS, controls, row.en)}.mp3`) {
      problems.push(`${row.id}: ${clip.file} is not from the current English text or settings. Run npm run voice -- en`)
    }
    if (!(clip.ms > 100)) problems.push(`${row.id}: English length ${clip.ms} ms`)
    files.push([`${row.id} (en)`, clip.file])
    // The game finds the line by the text it says, in any case, with or without the end mark
    const said = row.key.replace('{n}', '12')
    for (const text of [said, said.toUpperCase(), said.replace(/[.!?]+$/, '')]) {
      const found = findClips(text, VOICE_LINES)
      if (!found || found.length !== 1 || !found[0].some((c) => c.id === row.id)) problems.push(`${row.id}: voice.say("${text}") does not find it`)
    }
  }
  if (!row.sr) {
    problems.push(`lines.tsv:${row.line} ${row.id}: no Serbian text in lines.sr.tsv`)
    continue
  }
  const sr = VOICE_SR[row.id]
  if (!sr) {
    problems.push(`${row.id}: not in the Serbian manifest. Run npm run voice -- sr`)
    continue
  }
  if (sr[0] !== hashOf(VOICE_SETTINGS_SR, {}, row.sr)) {
    problems.push(`${row.id}: the Serbian file is not from the current Serbian text or settings. Run npm run voice -- sr`)
  }
  if (!(sr[1] > 100)) problems.push(`${row.id}: Serbian length ${sr[1]} ms`)
  files.push([`${row.id} (sr)`, `voice/sr/${row.id}.${sr[0]}.mp3`])
}
for (const id of english.keys()) problems.push(`${id}: in the English manifest but not in lines.tsv. Run npm run voice -- en`)
for (const id of Object.keys(VOICE_SR)) if (!byId.has(id)) problems.push(`${id}: in the Serbian manifest but not in lines.tsv. Run npm run voice -- sr`)

// Every text that the code can say must have a recording. A text of several sentences is
// reported by its sentences without one: "Time is up!" for "Time is up! Great try!".
const spoken = spokenTexts(root)
const missing = new Map()
let texts = 0
for (const call of spoken.calls) {
  for (const text of call.texts) {
    texts++
    if (findClips(text, VOICE_LINES)) continue
    // Split as the player does: the longest run of sentences with a recording, else one sentence is
    // missing. When no part has a recording, the whole text is missing.
    const sentences = text.match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()) ?? [text]
    const parts = []
    let found = false
    for (let start = 0; start < sentences.length;) {
      let end = sentences.length
      while (end > start && !findClips(sentences.slice(start, end).join(' '), VOICE_LINES)) end--
      if (end > start) {
        found = true
        start = end
        continue
      }
      parts.push(sentences[start])
      start++
    }
    for (const part of found ? parts : [text]) {
      if (!missing.has(part)) missing.set(part, found ? `${call.where}, in "${text}"` : call.where)
    }
  }
}
for (const [part, where] of missing) {
  problems.push(`"${part}" has no recording (${where}). Add a row to scripts/voice/lines.tsv and lines.sr.tsv, and run npm run voice`)
}
for (const { where, code, why } of spoken.unknown) {
  problems.push(`${where}: cannot tell what voice.say() says in \`${code}\` (${why}). Use a string, a const or a list in the code`)
}

// No file without a row
const sizes = {}
for (const lang of ['en', 'sr']) {
  const listed = new Set(files.map(([, file]) => file).filter((file) => file.startsWith(`voice/${lang}/`)).map((file) => file.split('/').pop()))
  const present = readdirSync(join(root, 'public/voice', lang))
  for (const file of present) if (!listed.has(file)) problems.push(`public/voice/${lang}/${file}: no line uses it. Run npm run voice -- ${lang}`)
  sizes[lang] = { files: present.length, bytes: present.reduce((sum, file) => sum + statSync(join(root, 'public/voice', lang, file)).size, 0), ms: 0 }
}

// The sound of each file: decoded to 24 kHz mono float samples
const run = promisify(execFile)
async function sound(file) {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', join(root, 'public', file), '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 })
  return new Float32Array(stdout.buffer, stdout.byteOffset, stdout.byteLength / 4)
}

const rms = (samples, from, to) => {
  let sum = 0
  for (let i = from; i < to; i++) sum += samples[i] * samples[i]
  return Math.sqrt(sum / Math.max(1, to - from))
}

/** The problems of one decoded file. generate.py uses the same rules on the raw takes. */
function soundProblems(samples) {
  const out = []
  let peak = 0
  for (const s of samples) peak = Math.max(peak, Math.abs(s))
  if (peak < PEAK_MIN || peak > PEAK_MAX) out.push(`peak ${peak.toFixed(2)}, not ${PEAK_MIN} to ${PEAK_MAX}`)
  // The last 20 ms louder than -30 dB under the peak: the speech runs to the last sample
  const tail = Math.round(0.02 * RATE)
  if (rms(samples, samples.length - tail, samples.length) > peak * 10 ** (-30 / 20)) out.push('ends on the last sample')
  // Longest run of 20 ms windows quieter than -40 dB under the loudest window
  const windows = []
  for (let i = 0; i + tail <= samples.length; i += tail) windows.push(rms(samples, i, i + tail))
  const loudest = Math.max(...windows)
  const first = windows.findIndex((w) => w >= loudest * 0.01)
  const last = windows.findLastIndex((w) => w >= loudest * 0.01)
  let runLength = 0
  let longest = 0
  for (let i = first; i <= last; i++) {
    runLength = windows[i] < loudest * 0.01 ? runLength + 1 : 0
    longest = Math.max(longest, runLength)
  }
  if (longest * 0.02 > LONG_PAUSE_S) out.push(`silence of ${(longest * 0.02).toFixed(1)} s inside`)
  return out
}

let ffmpegMissing = false
const queue = files.filter(([, file]) => {
  try {
    statSync(join(root, 'public', file))
    return true
  } catch {
    problems.push(`public/${file} is missing`)
    return false
  }
})
await Promise.all(Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
  for (let item = queue.shift(); item && !ffmpegMissing; item = queue.shift()) {
    const [label, file] = item
    try {
      const samples = await sound(file)
      sizes[file.split('/')[1]].ms += (samples.length / RATE) * 1000
      for (const problem of soundProblems(samples)) problems.push(`${label}: public/${file}: ${problem}`)
    } catch (error) {
      if (error.code === 'ENOENT') ffmpegMissing = true
      else problems.push(`${label}: public/${file} does not decode: ${error.message.split('\n')[0]}`)
    }
  }
}))
if (ffmpegMissing) problems.push('ffmpeg is missing: install it (brew install ffmpeg) to check the sound of the files')

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`${problems.length} problems`)
  process.exit(1)
}
const summary = (lang, settings) =>
  `${lang}: ${sizes[lang].files} files, ${(sizes[lang].ms / 1000).toFixed(0)} s, ${(sizes[lang].bytes / 1024).toFixed(0)} KiB, voice ${settings.voice} (${settings.model}@${settings.revision.slice(0, 8)})`
console.log(`ok: ${rows.length} lines. ${summary('en', VOICE_SETTINGS)}. ${summary('sr', VOICE_SETTINGS_SR)}. ` +
  `${spoken.calls.length} voice.say() calls, ${texts} possible texts, all recorded`)
