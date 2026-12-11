#!/usr/bin/env node
// Proves that every file in public/music has a row in MUSIC-CREDITS.md with an allowed license,
// that every row names a file that exists, that the game names only files that exist
// (src/audio/musicFiles.generated.ts), that each game has a music choice (src/audio/music.ts),
// and that the files keep the size limits. `npm run build` runs it first, so a file without a
// credit stops the deploy. Plain Node, no TypeScript, so it runs on the Node of the build host.
//
//   npm run music:check
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** SPDX IDs; PD is public domain. NC, ND, SA, GPL and unknown licenses are not allowed. */
const ALLOWED = ['CC0-1.0', 'PD', 'CC-BY-4.0']
const MAX_FILE = 700 * 1024
const MAX_TOTAL = 5 * 1024 * 1024

const root = join(import.meta.dirname, '..', '..')
const dir = join(root, 'public', 'music')
const problems = []

const files = existsSync(dir) ? readdirSync(dir).filter((name) => !name.startsWith('.')).map((name) => `public/music/${name}`) : []

// The table rows: | File | Title | Author | License | Source | Retrieved | Changes |
const rows = new Map()
for (const [index, line] of readFileSync(join(root, 'MUSIC-CREDITS.md'), 'utf8').split('\n').entries()) {
  if (!line.startsWith('| public/')) continue
  const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
  const [file, title, author, license, source, retrieved, changes] = cells
  const where = `MUSIC-CREDITS.md:${index + 1}`
  if (cells.length !== 7) problems.push(`${where}: ${cells.length} columns, the table has 7`)
  if (rows.has(file)) problems.push(`${where}: a second row for ${file}`)
  rows.set(file, true)
  if (!files.includes(file)) problems.push(`${where}: ${file} does not exist`)
  if (!ALLOWED.includes(license)) problems.push(`${where}: license "${license}" of ${file} is not one of ${ALLOWED.join(', ')}`)
  if (!title || !author || !/^https?:\/\//.test(source ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(retrieved ?? '')) {
    problems.push(`${where}: ${file} needs a title, an author, a source link and the date it was retrieved`)
  }
  if (license?.startsWith('CC-BY') && !changes) problems.push(`${where}: ${file} is CC BY: say what changed in the last column`)
}

let total = 0
for (const file of files) {
  if (!rows.has(file)) problems.push(`${file}: no row in MUSIC-CREDITS.md`)
  const size = statSync(join(root, file)).size
  total += size
  if (size > MAX_FILE) problems.push(`${file}: ${Math.round(size / 1024)} KB, the limit is ${MAX_FILE / 1024} KB`)
}
if (total > MAX_TOTAL) problems.push(`public/music: ${(total / 1024 / 1024).toFixed(1)} MB together, the limit is 5 MB`)

const manifest = readFileSync(join(root, 'src', 'audio', 'musicFiles.generated.ts'), 'utf8')
for (const [file] of manifest.matchAll(/music\/[^'"]+\.mp3/g)) {
  if (!files.includes(`public/${file}`)) problems.push(`src/audio/musicFiles.generated.ts: public/${file} does not exist. Run scripts/music/build.mjs`)
}

const map = readFileSync(join(root, 'src', 'audio', 'music.ts'), 'utf8')
const modes = join(root, 'src', 'modes')
for (const id of readdirSync(modes)) {
  if (!existsSync(join(modes, id, 'meta.ts'))) continue
  if (!new RegExp(`^\\s*'?${id}'?: `, 'm').test(map)) problems.push(`src/audio/music.ts: no music for the game "${id}" in GAME_TRACKS`)
}

if (problems.length > 0) {
  console.error(`music:check found ${problems.length} problem(s):\n${problems.map((p) => `  ${p}`).join('\n')}`)
  process.exit(1)
}
console.log(`music:check: ${files.length} files, ${(total / 1024).toFixed(0)} KB, each with a credit and an allowed license`)
