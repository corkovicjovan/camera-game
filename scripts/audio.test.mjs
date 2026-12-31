// Tests of the music in a pause (src/audio/AudioManager.ts) with a stub audio output: the loop and
// the music made in code go on from the same place. No browser, no sound:
//
//   node --test scripts/audio.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'audio-test-'))
const outfile = join(dir, 'audio.mjs')
buildSync({
  stdin: {
    contents: `export { AudioManager } from './src/audio/AudioManager.ts'
      export { MUSIC_FILES } from './src/audio/musicFiles.generated.ts'`,
    resolveDir: root,
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  define: { 'import.meta.env': '{"BASE_URL":"/"}' },
  outfile,
  logLevel: 'error'
})

/** The output: its clock, and every loop and note that started. */
let output
class FakeContext {
  currentTime = 10
  state = 'running'
  sampleRate = 48000
  destination = {}
  loops = []
  notes = []
  constructor() { output = this }
  node(extra) {
    const param = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} }
    return { gain: param, frequency: { ...param }, connect() {}, disconnect() {}, start() {}, stop() {}, ...extra }
  }
  createGain() { return this.node({}) }
  createBufferSource() {
    const loop = { at: 0, offset: 0, stopped: null }
    return this.node({ start: (at, offset) => { Object.assign(loop, { at, offset }); this.loops.push(loop) }, stop: () => { loop.stopped = this.currentTime } })
  }
  createOscillator() { return this.node({ start: (at) => { this.notes.push(at) } }) }
  decodeAudioData() { return Promise.resolve({ duration: 60 }) }
}
Object.assign(globalThis, {
  window: globalThis, AudioContext: FakeContext,
  setInterval: () => 1, clearInterval() {},
  fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })
})
const { AudioManager, MUSIC_FILES } = await import(outfile)
rmSync(dir, { recursive: true, force: true })
const settle = () => new Promise((done) => setImmediate(done))

async function playing(track) {
  const audio = new AudioManager()
  audio.setTrack(track)
  await settle()
  audio.startMusic()
  return audio
}

test('a loop goes on from the place where the pause stopped it', async () => {
  const audio = await playing('dance')
  const { loopStart, loopEnd } = MUSIC_FILES.dance
  const from = output.loops.at(-1).at
  output.currentTime += 7.5
  audio.pauseMusic()
  assert.equal(audio.musicPlaying, false)
  assert.equal(output.loops.at(-1).stopped, output.currentTime)
  // A pause in the pause, as when the kid is away and a grown-up opens the panel
  output.currentTime += 100
  audio.pauseMusic()
  audio.resumeMusic()
  const second = output.loops.at(-1)
  assert.equal(second.at, output.currentTime)
  assert.ok(Math.abs(second.offset - (loopStart + 7.5)) < 1e-9, `at ${second.offset}`)
  // Past the end of the loop, and a second pause
  output.currentTime += loopEnd - loopStart
  audio.pauseMusic()
  audio.resumeMusic()
  assert.ok(Math.abs(output.loops.at(-1).offset - (loopStart + 7.5)) < 1e-9)
  assert.equal(from, 10)
})

test('the music made in code goes on with its next note, on the beat', async () => {
  const audio = await playing(null)
  const { notes } = output
  const first = notes[0]
  audio.pauseMusic()
  output.currentTime += 30
  audio.resumeMusic()
  assert.equal(audio.musicTempo, 112)
  // The first note was planned but not heard: it comes after the pause, as long after "Go!" as it was away
  assert.ok(Math.abs(notes.at(-1) - (first + 30)) < 1e-9 || notes.some((at) => Math.abs(at - (first + 30)) < 1e-9), notes.join())
  assert.ok(audio.musicStep >= 1 && audio.musicStep <= 2)
})

test('music that did not play stays off after a pause, and stopped music does not come back', async () => {
  // Freeze Dance in the freeze: the music is off
  const audio = await playing('dance')
  audio.stopMusic(true)
  const loops = output.loops.length
  audio.pauseMusic()
  audio.resumeMusic()
  assert.equal(output.loops.length, loops)
  assert.equal(audio.musicPlaying, false)
  audio.startMusic()
  audio.pauseMusic()
  audio.stopMusic()
  audio.resumeMusic()
  assert.equal(audio.musicPlaying, false)
})
