// Tests of the game tutorials (src/modes/<id>/tutorial.ts): every game has one, each step has
// its text in English and Serbian and a recorded voice line, and no tutorial is too long.
// Runs in a second, no browser:
//
//   node --test scripts/tutorials.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { saveLevel } from '../src/game/level.ts'
import { autoStepMs, COACH_MOVES } from '../src/game/tour.ts'
import { en, sr } from '../src/i18n/tutorials.ts'
import { VOICE_LINES } from '../src/audio/voiceLines.generated.ts'
import { findClips } from '../src/audio/voiceMatch.ts'

const root = join(import.meta.dirname, '..')
const modes = join(root, 'src', 'modes')
const folders = readdirSync(modes).filter((folder) => existsSync(join(modes, folder, 'meta.ts')))
/** The pose ids of the dance coach, read from the source (poses.ts imports without .ts endings). */
const dancePoses = new Set([...readFileSync(join(modes, 'dance', 'poses.ts'), 'utf8').matchAll(/pose\('([\w-]+)'/g)].map((m) => m[1]))

const tutorials = []
for (const folder of folders) {
  const file = join(modes, folder, 'tutorial.ts')
  tutorials.push({ folder, tour: existsSync(file) ? (await import(file)).TUTORIAL : undefined })
}

/** The longest recording of a line, or null when it has no recording of its own. */
function voiceMs(say) {
  const found = findClips(say, VOICE_LINES)
  if (!found || found.length !== 1) return null
  return Math.max(...found[0].map((clip) => clip.ms))
}

test('every game on the menu has a tutorial of 2 to 4 steps that goes on by itself', () => {
  assert.ok(folders.length >= 27, `only ${folders.length} games`)
  for (const { folder, tour } of tutorials) {
    assert.ok(tour, `src/modes/${folder}/tutorial.ts: no TUTORIAL`)
    assert.equal(tour.id, folder, `${folder}: the tutorial id names its "seen" flag and must be the game id`)
    assert.equal(tour.auto, true, `${folder}: a game tutorial is an auto tour`)
    assert.ok(tour.steps.length >= 2 && tour.steps.length <= 4, `${folder}: ${tour.steps.length} steps`)
  }
})

test('each step has its sentence in English and Serbian, and the voice says the English sentence', () => {
  for (const { folder, tour } of tutorials) {
    for (const step of tour.steps) {
      assert.ok(step.text.startsWith(`${folder}.`), `${folder}: key ${step.text} of another game`)
      assert.equal(typeof en[step.text], 'string', `${folder}: no English text for ${step.text}`)
      assert.ok(sr[step.text]?.trim(), `${folder}: no Serbian text for ${step.text}`)
      assert.equal(step.say, en[step.text], `${folder} ${step.text}: the voice must say what the screen shows`)
      assert.notEqual(voiceMs(step.say), null, `${folder}: "${step.say}" has no recording. Add it to scripts/voice/lines.tsv and run npm run voice`)
    }
  }
})

test('each step shows a move, a picture or emojis that exist', () => {
  for (const { folder, tour } of tutorials) {
    // The seated variant of a step (game/seated) shows its own demo, or the one of its step
    const seated = tour.steps.flatMap((step) => (step.seated ? [{ ...step, ...step.seated }] : []))
    for (const { text, demo } of [...tour.steps, ...seated]) {
      assert.ok(demo, `${folder} ${text}: no demo; kids who cannot read need a picture or a move`)
      if ('poses' in demo) {
        assert.ok(demo.poses.length > 0, `${folder} ${text}: no poses`)
        for (const id of demo.poses) assert.ok(dancePoses.has(id) || id in COACH_MOVES, `${folder} ${text}: no coach pose ${id}`)
      } else if ('art' in demo) {
        assert.ok(existsSync(join(root, 'public', 'art', demo.art)), `${folder} ${text}: no public/art/${demo.art}`)
        assert.ok(demo.icon, `${folder} ${text}: no emoji for when the picture cannot load`)
      } else {
        assert.ok(demo.icons.length > 0, `${folder} ${text}: no emojis`)
      }
    }
  }
})

test('a tutorial takes at most 20 seconds when nobody presses a button', () => {
  for (const { folder, tour } of tutorials) {
    const ms = tour.steps.reduce((sum, step) => sum + autoStepMs(voiceMs(step.say) ?? 0), 0)
    assert.ok(ms <= 20000, `${folder}: ${(ms / 1000).toFixed(1)} s`)
  }
})

test('both Serbian star lessons invite a reach rather than a head strike', () => {
  for (const id of ['stars', 'stars-rush']) {
    assert.doesNotMatch(sr[`${id}.reach`], /udari/iu)
    assert.match(sr[`${id}.reach`], /ispruži/iu)
  }
})

test('cached lessons only teach penalties and tricks that are enabled this round', () => {
  try {
    for (const level of [0, 2, 0, 1]) {
      saveLevel(level)
      for (const folder of ['freeze', 'simon', 'puppets', 'duel']) {
        const { tour } = tutorials.find((entry) => entry.folder === folder)
        const tip = folder === 'duel' ? 'tip2' : 'tip'
        assert.equal(tour.steps.some((s) => s.text === `${folder}.${tip}`), level !== 0, `${folder} level ${level}`)
        assert.ok(tour.steps.length >= 2)
      }
    }
  } finally {
    saveLevel(1)
  }
})

test('the coach moves of the tour are not dance poses, so Copy the Coach does not pick them', () => {
  for (const id of Object.keys(COACH_MOVES)) assert.ok(!dancePoses.has(id), id)
})
