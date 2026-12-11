#!/usr/bin/env node
// Proves that every line in scripts/voice/lines.tsv has its recording: one MP3 file per row in
// public/voice/en, listed in src/audio/voiceLines.generated.ts under the right key, made from
// the current text and voice settings (the hash in the file name), and no file without a row.
// Also proves that each spoken key is found the same way the game finds it (src/audio/voiceMatch.ts),
// and that every text the code can pass to voice.say() has a recording (scripts/voice/spoken.mjs).
//
//   npm run voice:check
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { spokenTexts } from './spoken.mjs'

const root = join(import.meta.dirname, '..', '..')
const { VOICE_LINES, VOICE_SETTINGS } = await import(join(root, 'src/audio/voiceLines.generated.ts'))
const { findClips, normalize } = await import(join(root, 'src/audio/voiceMatch.ts'))

const problems = []
const rows = []
for (const [index, raw] of readFileSync(join(import.meta.dirname, 'lines.tsv'), 'utf8').split('\n').entries()) {
  if (!raw.trim() || raw.startsWith('#')) continue
  const cells = raw.split('\t')
  if (cells[0] === 'id') continue
  const key = cells[1].trim()
  rows.push({
    line: index + 1,
    id: cells[0].trim(),
    key,
    text: cells[2]?.trim() || key,
    speed: cells[3]?.trim() ? Number(cells[3]) : VOICE_SETTINGS.speed
  })
}

const clips = new Map()
for (const [key, list] of Object.entries(VOICE_LINES)) for (const clip of list) clips.set(clip.id, { ...clip, key })

const { model, revision, voice, pitch, bitrate } = VOICE_SETTINGS
for (const row of rows) {
  const clip = clips.get(row.id)
  if (!clip) {
    problems.push(`lines.tsv:${row.line} ${row.id}: not in the manifest. Run npm run voice`)
    continue
  }
  clips.delete(row.id)
  if (clip.key !== normalize(row.key)) problems.push(`${row.id}: manifest key "${clip.key}", lines.tsv key "${row.key}"`)
  const hash = createHash('sha1')
    .update([model, revision, voice, row.speed.toFixed(2), pitch.toFixed(2), bitrate, row.text].join('|'))
    .digest('hex').slice(0, 8)
  if (clip.file !== `voice/en/${row.id}.${hash}.mp3`) {
    problems.push(`${row.id}: ${clip.file} is not from the current text or settings. Run npm run voice`)
  }
  let size = 0
  try {
    size = statSync(join(root, 'public', clip.file)).size
  } catch {
    problems.push(`${row.id}: file public/${clip.file} is missing`)
    continue
  }
  const head = readFileSync(join(root, 'public', clip.file)).subarray(0, 2)
  if (size < 500 || head[0] !== 0xff || (head[1] & 0xe0) !== 0xe0) problems.push(`${row.id}: public/${clip.file} is not an MP3`)
  if (!(clip.ms > 100)) problems.push(`${row.id}: length ${clip.ms} ms`)
  // The game finds the line by the text it says, in any case, with or without the end mark
  const said = row.key.replace('{n}', '12')
  for (const text of [said, said.toUpperCase(), said.replace(/[.!?]+$/, '')]) {
    const found = findClips(text, VOICE_LINES)
    if (!found || found.length !== 1 || !found[0].some((c) => c.id === row.id)) problems.push(`${row.id}: voice.say("${text}") does not find it`)
  }
}
for (const id of clips.keys()) problems.push(`${id}: in the manifest but not in lines.tsv. Run npm run voice`)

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
  problems.push(`"${part}" has no recording (${where}). Add a row to scripts/voice/lines.tsv and run npm run voice`)
}
for (const { where, code, why } of spoken.unknown) {
  problems.push(`${where}: cannot tell what voice.say() says in \`${code}\` (${why}). Use a string, a const or a list in the code`)
}

const files = readdirSync(join(root, 'public/voice/en'))
const listed = new Set(Object.values(VOICE_LINES).flat().map((c) => c.file.split('/').pop()))
for (const file of files) if (!listed.has(file)) problems.push(`public/voice/en/${file}: no line uses it. Run npm run voice`)
const bytes = files.reduce((sum, file) => sum + statSync(join(root, 'public/voice/en', file)).size, 0)

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`${problems.length} problems`)
  process.exit(1)
}
console.log(`ok: ${rows.length} lines, ${files.length} files, ${(bytes / 1024).toFixed(0)} KiB, voice ${voice} (${model}@${revision.slice(0, 8)}). ` +
  `${spoken.calls.length} voice.say() calls, ${texts} possible texts, all recorded`)
