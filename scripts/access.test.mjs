// Tests of seated play, calm effects and bigger text (src/game/access.ts, src/game/seated.ts):
// the settings they follow, the menu badge, the hints and the seated tutorials. Runs in a
// second, no browser:
//
//   node --test scripts/access.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { accessClasses, BIG_TEXT, CALM_FLASH, calm, flashAlpha, particles, seated, textScale } from '../src/game/access.ts'
import { hintBody, needsStanding, SEATED_HINTS, seatedStep, seatedTour, STANDING_WORDS } from '../src/game/seated.ts'
import { DEFAULT_SETTINGS, settings } from '../src/game/settings.ts'
import { en as shellEn } from '../src/i18n/en.ts'
import { sr as shellSr } from '../src/i18n/sr.ts'
import { en, sr } from '../src/i18n/tutorials.ts'
import { VOICE_LINES } from '../src/audio/voiceLines.generated.ts'
import { findClips } from '../src/audio/voiceMatch.ts'

const modes = join(import.meta.dirname, '..', 'src', 'modes')
const folders = readdirSync(modes).filter((folder) => existsSync(join(modes, folder, 'meta.ts')))
const games = []
for (const folder of folders) {
  games.push({
    meta: (await import(join(modes, folder, 'meta.ts'))).meta,
    tour: (await import(join(modes, folder, 'tutorial.ts'))).TUTORIAL
  })
}

test('the switches change the effects, and the html classes follow them', () => {
  settings.set({ seated: false, calm: false, bigText: false })
  assert.equal(seated(), false)
  assert.equal(calm(), false)
  assert.equal(textScale(), 1)
  assert.equal(flashAlpha(0.8), 0.8)
  assert.equal(particles(40), 40)
  settings.set({ seated: true, calm: true, bigText: true })
  assert.equal(seated(), true)
  assert.equal(flashAlpha(0.8), 0.8 * CALM_FLASH)
  assert.ok(particles(40) < 40 && particles(1) === 1, 'calm keeps fewer particles, never none')
  assert.equal(textScale(), BIG_TEXT)
  settings.set({ seated: false, calm: false, bigText: false })
  // The device setting for less motion turns calm effects on without the switch
  assert.deepEqual(accessClasses(DEFAULT_SETTINGS, true), { seated: false, calm: true, 'big-text': false })
  assert.deepEqual(accessClasses({ ...DEFAULT_SETTINGS, seated: true, bigText: true }, false), { seated: true, calm: false, 'big-text': true })
})

test('every game says how it plays from a chair; games for jumping are adapted, hand and arm games are chair games', () => {
  for (const { meta } of games) {
    assert.ok(meta.seated === 'chair' || meta.seated === 'adapted', `${meta.id}: seated is ${meta.seated}`)
    if (meta.body === 'jump') assert.equal(meta.seated, 'adapted', `${meta.id}: a jumping game needs a seated variant`)
    if (meta.body === 'hands' || meta.body === 'arms') assert.equal(meta.seated, 'chair', `${meta.id}: an arms game plays from a chair`)
  }
})

test('the "needs standing" badge shows only on games made for standing, and only with the switch on', () => {
  assert.equal(needsStanding({ seated: 'adapted' }, true), true)
  assert.equal(needsStanding({ seated: 'adapted' }, false), false)
  assert.equal(needsStanding({ seated: 'chair' }, true), false)
})

test('seated, the edge hints judge the distance as for an arms game and never say "step"', () => {
  assert.equal(hintBody('jump', true), 'arms')
  assert.equal(hintBody('body', true), 'arms')
  assert.equal(hintBody('hands', true), 'hands')
  assert.equal(hintBody('jump', false), 'jump')
  for (const [hint, { say, text }] of Object.entries(SEATED_HINTS)) {
    assert.doesNotMatch(say, STANDING_WORDS, hint)
    assert.ok(shellEn[text] && shellSr[text], `${hint}: no text ${text} in English and Serbian`)
    assert.doesNotMatch(shellEn[text], STANDING_WORDS, hint)
    assert.ok(findClips(say, VOICE_LINES), `${hint}: "${say}" has no recording`)
  }
})

test('a seated tour swaps only the steps with a seated variant', () => {
  const step = { text: 'a', say: 'Step left.', demo: { icons: ['x'] }, seated: { text: 'b', say: 'Lean left.' } }
  assert.equal(seatedStep(step, false), step)
  const swapped = seatedStep(step, true)
  assert.deepEqual([swapped.text, swapped.say, swapped.demo], ['b', 'Lean left.', { icons: ['x'] }])
  const plain = { text: 'c', say: 'Wave.' }
  assert.equal(seatedStep(plain, true), plain)
  const tour = { id: 't', t: (k) => k, steps: [step, plain] }
  assert.equal(seatedTour(tour, false), tour)
  assert.deepEqual(seatedTour(tour, true).steps.map((s) => s.say), ['Lean left.', 'Wave.'])
})

test('seated, no game tutorial asks to step, jump, squat or use the legs, and each seated step has its text and recording', () => {
  for (const { meta, tour } of games) {
    for (const step of seatedTour(tour, true).steps) {
      assert.doesNotMatch(step.say, STANDING_WORDS, `${meta.id} ${step.text}: "${step.say}" asks a seated kid to stand. Add a \`seated\` variant`)
      assert.ok(step.text.startsWith(`${meta.id}.`), `${meta.id}: key ${step.text} of another game`)
      assert.equal(step.say, en[step.text], `${meta.id} ${step.text}: the voice must say what the screen shows`)
      assert.ok(sr[step.text]?.trim(), `${meta.id}: no Serbian text for ${step.text}`)
      assert.ok(findClips(step.say, VOICE_LINES), `${meta.id}: "${step.say}" has no recording. Add it to scripts/voice/lines.tsv and run npm run voice`)
    }
  }
})

test('the shell hints for a seated kid say "sit" and "move", not "stand" and "step"', () => {
  for (const key of ['menu.tip.seated', 'find.seated.one', 'find.seated.two', 'find.seated.nobody', 'calib.look.seated', 'calib.moveBack', 'room.hint.seated']) {
    assert.doesNotMatch(shellEn[key], STANDING_WORDS, key)
    assert.ok(shellSr[key]?.trim(), `${key}: no Serbian text`)
  }
})
