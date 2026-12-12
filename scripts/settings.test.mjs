// Unit tests for the settings store (src/game/settings.ts). Runs in a second, no browser:
//
//   node --test scripts/settings.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SETTINGS, parseSettings, SETTINGS_KEY, SettingsStore, stepVolume } from '../src/game/settings.ts'

/** A storage that keeps the values in a Map; `broken` throws like a blocked localStorage. */
function memory(initial = {}, broken = false) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem: (key) => {
      if (broken) throw new Error('blocked')
      return values.get(key) ?? null
    },
    setItem: (key, value) => {
      if (broken) throw new Error('blocked')
      values.set(key, value)
    }
  }
}

test('no saved value gives the defaults', () => {
  assert.deepEqual(new SettingsStore(memory()).get(), DEFAULT_SETTINGS)
  assert.deepEqual(new SettingsStore(null).get(), DEFAULT_SETTINGS)
})

test('a broken or wrong saved value gives the defaults for each bad field', () => {
  assert.deepEqual(parseSettings('{not json'), DEFAULT_SETTINGS)
  assert.deepEqual(parseSettings('[1,2]'), DEFAULT_SETTINGS)
  assert.deepEqual(parseSettings('{"music":"loud","camera":"side","mirror":"no"}'), DEFAULT_SETTINGS)
  assert.deepEqual(parseSettings('{"music":0.5,"camera":"back"}'), { ...DEFAULT_SETTINGS, music: 0.5, camera: 'back' })
})

test('volumes snap to the four steps and stay in 0-1', () => {
  assert.equal(stepVolume(0.3), 0.25)
  assert.equal(stepVolume(0.4), 0.5)
  assert.equal(stepVolume(-1), 0)
  assert.equal(stepVolume(7), 1)
  assert.equal(stepVolume(Number.NaN), 1)
  assert.equal(parseSettings('{"voice":0.9}').voice, 1)
})

test('a change is saved, read back by a new store, and told to listeners at once', () => {
  const storage = memory()
  const store = new SettingsStore(storage)
  const seen = []
  const stop = store.subscribe((s) => seen.push(s.music))
  store.set({ music: 0.25, mirror: false })
  stop()
  store.set({ music: 0.75 })
  assert.deepEqual(seen, [1, 0.25])
  assert.deepEqual(JSON.parse(storage.values.get(SETTINGS_KEY)), { ...DEFAULT_SETTINGS, music: 0.75, mirror: false })
  assert.deepEqual(new SettingsStore(storage).get(), { ...DEFAULT_SETTINGS, music: 0.75, mirror: false })
})

test('blocked storage keeps the choice for the visit', () => {
  const store = new SettingsStore(memory({}, true))
  assert.deepEqual(store.get(), DEFAULT_SETTINGS)
  store.set({ camera: 'back' })
  assert.equal(store.get().camera, 'back')
})

test('the "Play your way" switches are off at first, saved, and only true turns them on', () => {
  assert.equal(DEFAULT_SETTINGS.seated, false)
  assert.equal(DEFAULT_SETTINGS.calm, false)
  assert.equal(DEFAULT_SETTINGS.bigText, false)
  assert.deepEqual(parseSettings('{"seated":"yes","calm":1,"bigText":null}'), DEFAULT_SETTINGS)
  const storage = memory()
  new SettingsStore(storage).set({ seated: true, calm: true, bigText: true })
  const back = new SettingsStore(storage).get()
  assert.deepEqual([back.seated, back.calm, back.bigText], [true, true, true])
  // An old saved value without the new fields keeps the old choices and gets the defaults
  assert.deepEqual(parseSettings('{"music":0.5,"mirror":false}'), { ...DEFAULT_SETTINGS, music: 0.5, mirror: false })
})
