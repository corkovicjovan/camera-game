// Unit tests of Peekaboo (src/modes/peekaboo) and the head cut of the face model (src/pose/faces.ts):
// hands at the face with no face is hiding, a kid who walks out is not hiding, a short flicker does
// not count, the peekaboo count, the turns of two kids, and where the face model looks. Runs in a
// second, no browser, no camera:
//
//   node --test scripts/peekaboo.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'peekaboo-test-'))
const outfile = join(dir, 'peekaboo.mjs')
buildSync({
  stdin: {
    contents: `export * from './src/modes/peekaboo/rules.ts'
      export * from './src/modes/peekaboo/PeekabooState.ts'
      export { LEVELS } from './src/modes/peekaboo/levels.ts'
      export { meta } from './src/modes/peekaboo/meta.ts'
      export { faceInCrop, headCrop } from './src/pose/faces.ts'
      export { LM, LANDMARK_COUNT } from './src/pose/PoseDetector.ts'`,
    resolveDir: root,
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  external: ['@mediapipe/tasks-vision'],
  outfile,
  logLevel: 'error'
})
const {
  ASK_DELAY_MS, faceInCrop, FOUND_MS, GAP_MS, headCrop, LANDMARK_COUNT, LEVELS, LM, meta, OPEN_MS, PeekabooState,
  SEATS, SHOW_MS, signalOf
} = await import(outfile)
rmSync(dir, { recursive: true, force: true })

const ASPECT = 4 / 3
const FRAME_MS = 33

/**
 * A standing kid seen from 1 to 2 m, in mirrored 0-1 view coordinates. `hands`: 'down', 'face'
 * (both hands over the face) or 'one' (the left hand over the face, the right one down).
 */
function kid({ x = 0.5, hands = 'down', id = 1 } = {}) {
  const lm = Array.from({ length: LANDMARK_COUNT }, () => ({ x, y: 0.6, z: 0, visibility: 1 }))
  const set = (k, px, py) => Object.assign(lm[k], { x: px, y: py })
  set(LM.nose, x, 0.3)
  set(LM.leftEar, x - 0.03, 0.29)
  set(LM.rightEar, x + 0.03, 0.29)
  set(LM.leftShoulder, x - 0.07, 0.42)
  set(LM.rightShoulder, x + 0.07, 0.42)
  const down = { left: [x - 0.09, 0.62], right: [x + 0.09, 0.62] }
  const face = { left: [x - 0.02, 0.31], right: [x + 0.02, 0.31] }
  const left = hands === 'down' ? down.left : face.left
  const right = hands === 'face' ? face.right : down.right
  for (const k of [LM.leftWrist, LM.leftIndex]) set(k, left[0], left[1] + (k === LM.leftIndex ? -0.03 : 0))
  for (const k of [LM.rightWrist, LM.rightIndex]) set(k, right[0], right[1] + (k === LM.rightIndex ? -0.03 : 0))
  return { id, landmarks: lm }
}

const faceOf = (person) => ({ personId: person.id, box: { x: 0.45, y: 0.25, width: 0.1, height: 0.12 }, score: 0.9, points: [] })

test('hands at the face and no face found is hiding; a face found is not', () => {
  const hiding = kid({ hands: 'face' })
  assert.equal(signalOf(hiding, [], 2, ASPECT), 'hidden')
  // Peeking through the fingers: the face model still finds the face
  assert.equal(signalOf(hiding, [faceOf(hiding)], 2, ASPECT), 'face')
  // Hands down and no face (looks away, bad light): not hiding
  assert.equal(signalOf(kid(), [], 2, ASPECT), 'open')
  // The face of another kid does not count for this one
  assert.equal(signalOf(hiding, [faceOf(kid({ id: 7 }))], 2, ASPECT), 'hidden')
})

test('one hand at the face hides only on the level that asks for one hand', () => {
  const one = kid({ hands: 'one' })
  assert.equal(signalOf(one, [], 1, ASPECT), 'hidden')
  assert.equal(signalOf(one, [], 2, ASPECT), 'open')
  assert.deepEqual(LEVELS.hands, [1, 2, 2])
})

test('a kid who walks out of view is away, not hiding', () => {
  assert.equal(signalOf(null, [], 1, ASPECT), 'away')
  // Head out of the picture, hands still "at the face"
  const out = kid({ x: 1.08, hands: 'face' })
  assert.equal(signalOf(out, [], 1, ASPECT), 'away')
})

/** A game with its events; `play(signal, ms)` sends that signal for kid 0 for `ms`. */
function game({ level = 1, start = 0 } = {}) {
  const log = []
  const state = new PeekabooState({
    ask: (seat, named) => log.push(`ask ${seat}${named ? ' named' : ''}`),
    lost: (seat) => log.push(`lost ${seat}`),
    found: (seat) => log.push(`found ${seat}`)
  })
  state.reset(level, start)
  let now = start
  const play = (signals, ms) => {
    const list = typeof signals === 'string' ? [signals, 'away'] : signals
    const end = now + ms
    while (now < end) {
      now += FRAME_MS
      state.observe(list, now)
      state.update(now)
    }
  }
  const wait = (ms) => {
    const end = now + ms
    while (now < end) {
      now += FRAME_MS
      state.update(now)
    }
  }
  return { state, log, play, wait, now: () => now }
}

test('hiding for the hide time loses the kid; the face back is a peekaboo', () => {
  const { state, log, play } = game()
  play('face', 300)
  assert.equal(state.phase, 'peek')
  play('hidden', LEVELS.hideMs[1] + 2 * FRAME_MS)
  assert.equal(state.phase, 'lost')
  play('face', SHOW_MS + 2 * FRAME_MS)
  assert.equal(state.phase, 'found')
  assert.equal(state.count, 1)
  assert.deepEqual(log.filter((e) => !e.startsWith('ask')), ['lost 0', 'found 0'])
})

test('a short flicker does not count, before or after the hide', () => {
  const { state, log, play } = game()
  // The face model misses the face for a few frames while the hands pass the face
  for (let i = 0; i < 5; i++) {
    play('hidden', 100)
    play('face', 200)
  }
  assert.equal(state.phase, 'peek')
  assert.equal(state.count, 0)
  // Hidden: a face seen for one frame (a lucky detection between the fingers) is not a peekaboo
  play('hidden', 1000)
  assert.equal(state.phase, 'lost')
  play('face', FRAME_MS)
  play('hidden', 300)
  assert.equal(state.phase, 'lost')
  assert.equal(state.count, 0)
  assert.ok(!log.includes('found 0'))
})

test('hands open without a face found still finds the kid, after a longer time', () => {
  const { state, play } = game()
  play('hidden', 1000)
  play('open', OPEN_MS / 2)
  assert.equal(state.phase, 'lost')
  play('open', OPEN_MS / 2 + 2 * FRAME_MS)
  assert.equal(state.phase, 'found')
  assert.equal(state.count, 1)
})

test('a kid who walks out while hiding is not found: no peekaboo', () => {
  const { state, play, wait } = game()
  play('hidden', 1000)
  assert.equal(state.phase, 'lost')
  play('away', 100)
  assert.equal(state.phase, 'peek')
  play('face', 1000)
  assert.equal(state.count, 0)

  // The shell sends no frames while the only kid is out of view: the same
  play('hidden', 1000)
  assert.equal(state.phase, 'lost')
  wait(GAP_MS + 2 * FRAME_MS)
  assert.equal(state.phase, 'peek')
  play('face', 1000)
  assert.equal(state.count, 0)
})

test('the game counts the peekaboos and ends at its goal, with no way to lose', () => {
  const { state, log, play } = game({ level: 0 })
  for (let i = 0; i < LEVELS.goal[0]; i++) {
    assert.equal(state.phase, 'peek')
    play('hidden', 800)
    play('face', 300)
    assert.equal(state.count, i + 1)
    play('face', FOUND_MS)
  }
  assert.equal(state.phase, 'done')
  assert.deepEqual(state.counts, [LEVELS.goal[0], 0])
  assert.equal(log.filter((e) => e === 'found 0').length, LEVELS.goal[0])
  // A long wait asks again, it never ends the game
  const { state: idle, log: idleLog, play: idlePlay } = game()
  idlePlay('face', 30_000)
  assert.equal(idle.phase, 'peek')
  assert.ok(idleLog.filter((e) => e === 'ask 0').length >= 3)
})

test('two kids take turns, and the chick says their names', () => {
  const { state, log, play, now } = game()
  play(['face', 'face'], ASK_DELAY_MS + 100)
  assert.ok(log.includes('ask 0 named'))
  // Pink hides first: not Pink's turn, nothing happens
  play(['face', 'hidden'], 1000)
  assert.equal(state.phase, 'peek')
  play(['hidden', 'face'], 1000)
  play(['face', 'face'], 300)
  assert.equal(state.phase, 'found')
  play(['face', 'face'], FOUND_MS)
  assert.equal(state.turn, 1)
  play(['face', 'hidden'], 1000)
  play(['face', 'face'], 300)
  assert.deepEqual(state.counts, [1, 1])
  // Then Blue again
  play(['face', 'face'], FOUND_MS)
  assert.equal(state.turn, 0)
  // Pink walks away: the chick plays with Blue alone, without names
  play(['face', 'away'], 2000)
  assert.equal(state.twoKids(now()), false)
  play(['hidden', 'away'], 1000)
  play(['face', 'away'], 300)
  assert.equal(log.at(-1), 'found 0')
  play(['face', 'away'], FOUND_MS)
  assert.equal(state.turn, 0)
})

test('the menu card plays with 1 or 2 kids and asks for faces', () => {
  assert.equal(meta.maxPeople, SEATS)
  assert.equal(meta.playerCount, '1-2')
  assert.equal(meta.faces, true)
  assert.equal(meta.age, 3)
})

test('the head cut is a square around the nose, inside the picture', () => {
  const person = kid()
  const crop = headCrop(person.landmarks, 640, 480)
  // 3 head widths: the shoulders are 0.14 * 640 = 90 px, so the head is about 45 px
  assert.ok(crop.size > 120 && crop.size < 150, `size ${crop.size}`)
  // Mirrored: the nose at x 0.5 is the middle of the picture
  assert.ok(Math.abs(crop.x + crop.size / 2 - 320) < 1)
  assert.ok(Math.abs(crop.y + crop.size / 2 - 144) < 1)
  // A head at the edge: the cut stays inside the picture
  const edge = headCrop(kid({ x: 0.02 }).landmarks, 640, 480)
  assert.ok(edge.x >= 0 && edge.x + edge.size <= 640)
  // The nose out of the picture: no face to look for
  assert.equal(headCrop(kid({ x: 1.1 }).landmarks, 640, 480), null)
})

test('the face in the cut is the one in the middle, mapped back to the mirrored view', () => {
  const crop = { x: 100, y: 50, size: 192 }
  const detection = (x, y, score) => ({
    categories: [{ score, index: 0, categoryName: '', displayName: '' }],
    boundingBox: { originX: x, originY: y, width: 48, height: 48, angle: 0 },
    keypoints: [{ x: 0.5, y: 0.5 }]
  })
  // The middle one wins over a stronger face at the side (a kid close by)
  const face = faceInCrop([detection(0, 0, 0.99), detection(72, 72, 0.6)], crop, 192, 640, 480, 3)
  assert.equal(face.personId, 3)
  assert.equal(face.score, 0.6)
  // Box: picture x 172 to 220, mirrored: 1 - 220 / 640
  assert.ok(Math.abs(face.box.x - (1 - 220 / 640)) < 1e-9)
  assert.ok(Math.abs(face.box.y - 122 / 480) < 1e-9)
  assert.ok(Math.abs(face.box.width - 48 / 640) < 1e-9)
  assert.ok(Math.abs(face.points[0].x - (1 - 196 / 640)) < 1e-9)
  assert.equal(faceInCrop([], crop, 192, 640, 480, 3), null)
})
