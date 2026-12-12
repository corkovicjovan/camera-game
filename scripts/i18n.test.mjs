// Tests of the on-screen text in English and Serbian (src/i18n, src/modes/*/text.ts). Runs in a
// few seconds, no browser:
//
//   node --test scripts/i18n.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { defaultLang, format, serbianForm } from '../src/i18n/index.ts'
import { en as shellEn } from '../src/i18n/en.ts'
import { sr as shellSr } from '../src/i18n/sr.ts'
import { MODE_TEXT_SR } from '../src/i18n/modes.ts'
import { en as tutorialEn, sr as tutorialSr } from '../src/i18n/tutorials.ts'
import { en as parentsEn, sr as parentsSr } from '../src/i18n/parents.ts'
import { leftoverTexts } from './i18n-leftovers.mjs'

const root = join(import.meta.dirname, '..')
const modes = join(root, 'src', 'modes')
const folders = readdirSync(modes).filter((folder) => existsSync(join(modes, folder, 'meta.ts')))

/** Every pair of tables: the shell, the game tutorials, the Parents screen, and each game with a text.ts. */
const tables = [
  { name: 'src/i18n', en: shellEn, sr: shellSr },
  { name: 'src/i18n/tutorials.ts', en: tutorialEn, sr: tutorialSr },
  { name: 'src/i18n/parents.ts', en: parentsEn, sr: parentsSr }
]
for (const folder of folders) {
  if (!existsSync(join(modes, folder, 'text.ts'))) continue
  const { en, sr } = await import(join(modes, folder, 'text.ts'))
  tables.push({ name: `src/modes/${folder}/text.ts`, en, sr })
}

const params = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
/** The params of a Serbian text that the English text does not have: they would show as {name}. */
const unknown = (serbian, ...english) => params(serbian).filter((name) => !english.some((text) => params(text).includes(name)))

test('every English key has a Serbian text, and no Serbian key is extra', () => {
  for (const { name, en, sr } of tables) {
    const missing = Object.keys(en).filter((key) => !(key in sr))
    const extra = Object.keys(sr).filter((key) => !(key in en))
    assert.deepEqual(missing, [], `${name}: no Serbian text for ${missing.join(', ')}`)
    assert.deepEqual(extra, [], `${name}: Serbian keys without English: ${extra.join(', ')}`)
  }
})

test('Serbian uses only the params of the English text, has the plural forms and no empty text', () => {
  for (const { name, en, sr } of tables) {
    for (const [key, english] of Object.entries(en)) {
      const serbian = sr[key]
      if (typeof english === 'string') {
        assert.equal(typeof serbian, 'string', `${name} ${key}: English is a text, Serbian is not`)
        assert.ok(english.trim() && serbian.trim(), `${name} ${key}: empty text`)
        assert.deepEqual(unknown(serbian, english), [], `${name} ${key}: params that English does not give`)
        continue
      }
      assert.deepEqual(Object.keys(english).sort(), ['one', 'other'], `${name} ${key}: an English plural has one and other`)
      assert.deepEqual(Object.keys(serbian ?? {}).sort(), ['few', 'one', 'other'], `${name} ${key}: a Serbian plural has one, few and other`)
      for (const form of ['one', 'few', 'other']) {
        assert.deepEqual(unknown(serbian[form], english.one, english.other), [], `${name} ${key}.${form}: params that English does not give`)
      }
    }
  }
})

test('a game key never hides a shell key', () => {
  for (const { name, en } of tables.slice(1)) {
    const shared = Object.keys(en).filter((key) => key in shellEn)
    assert.deepEqual(shared, [], `${name}: keys of the shell: ${shared.join(', ')}`)
  }
})

test('every game has its Serbian title and how-to, and a find hint where it has one in English', async () => {
  assert.deepEqual(Object.keys(MODE_TEXT_SR).sort(), [...folders].sort())
  for (const folder of folders) {
    const { meta } = await import(join(modes, folder, 'meta.ts'))
    const serbian = MODE_TEXT_SR[folder]
    assert.ok(serbian.title.trim() && serbian.description.trim(), `${folder}: empty Serbian title or how-to`)
    assert.equal(serbian.findHint !== undefined, meta.findHint !== undefined, `${folder}: Serbian findHint only with an English one`)
  }
})

test('Serbian plural forms: 1, 2 to 4, 5 and more, and the teens', () => {
  const forms = Object.fromEntries([0, 1, 2, 4, 5, 11, 12, 14, 20, 21, 22, 25, 101, 111, 112].map((n) => [n, serbianForm(n)]))
  assert.deepEqual(forms, {
    0: 'other', 1: 'one', 2: 'few', 4: 'few', 5: 'other', 11: 'other', 12: 'other', 14: 'other',
    20: 'other', 21: 'one', 22: 'few', 25: 'other', 101: 'one', 111: 'other', 112: 'other'
  })
  const stars = { one: '{n} zvezda', few: '{n} zvezde', other: '{n} zvezda' }
  assert.equal(format(stars, 'sr', { n: 3 }), '3 zvezde')
  assert.equal(format({ one: '{n} star', other: '{n} stars' }, 'en', { n: 1 }), '1 star')
  assert.equal(format('Score {n} of {total}', 'en', { n: 4, total: 9 }), 'Score 4 of 9')
})

test('the default language is Serbian for sr, hr, bs and sh browsers', () => {
  for (const browser of ['sr', 'sr-RS', 'sr-Latn-RS', 'hr-HR', 'bs', 'sh']) assert.equal(defaultLang(browser), 'sr', browser)
  for (const browser of ['en-US', 'de', 'srn', undefined, '']) assert.equal(defaultLang(browser), 'en', String(browser))
})

test('no English on-screen text is left outside the text tables', () => {
  const found = leftoverTexts(root)
  assert.deepEqual(found.map(({ where, text }) => `${where}: ${text}`), [],
    'Move these texts to src/i18n or the game\'s text.ts (see "On-screen text" in README.md)')
})
