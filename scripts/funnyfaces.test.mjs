// Unit tests of the face expressions (src/pose/expressions.ts), Funny Faces (src/modes/funnyfaces), the
// cheek puff of Space Flap: Puff (src/modes/spaceflap/puff.ts) and the face of the Face Landmarker in the
// head cut (faceFromMesh in src/pose/faces.ts): each face move with sample blendshape scores, the calm
// face, the hold time, and the puff that flaps. Runs in a second, no browser, no camera:
//
//   node --test scripts/funnyfaces.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'funnyfaces-test-'))
const outfile = join(dir, 'funnyfaces.mjs')
buildSync({
  stdin: {
    contents: `export * from './src/pose/expressions.ts'
      export { MOVES, EASY_MOVES } from './src/modes/funnyfaces/moves.ts'
      export * from './src/modes/funnyfaces/FunnyState.ts'
      export { LEVELS } from './src/modes/funnyfaces/levels.ts'
      export { meta } from './src/modes/funnyfaces/meta.ts'
      export { meta as puffMeta } from './src/modes/spaceflap-puff/meta.ts'
      export { PuffFlap, PUFF_LIFT } from './src/modes/spaceflap/puff.ts'
      export { FlapState } from './src/modes/spaceflap/FlapState.ts'
      export { faceFromMesh, MAX_OFF_CENTER } from './src/pose/faces.ts'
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
// FlapState reads coverRect from src/renderer/body.ts, which makes its canvases when it loads
globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }) }
const {
  CALM_MS, CHEER_MS, EASY_MOVES, faceFromMesh, FlapState, FunnyState, GRACE_MS, LANDMARK_COUNT, LEVELS, LM, MAX_OFF_CENTER,
  meta, MOVES, NeutralFace, PUFF, PUFF_LIFT, PuffFlap, puffMeta, RISE, SEATS
} = await import(outfile)
rmSync(dir, { recursive: true, force: true })

const FRAME_MS = 33

/** A calm face as the model scores it: every blendshape a little over 0. */
const CALM = {
  jawOpen: 0.03, mouthSmileLeft: 0.05, mouthSmileRight: 0.04, cheekPuff: 0.02, mouthPucker: 0.08,
  eyeBlinkLeft: 0.12, eyeBlinkRight: 0.1, browInnerUp: 0.06
}
const face = (scores) => ({ ...CALM, ...scores })

/** Sample scores of each face move made well, and made only a little (not enough). */
const SAMPLES = {
  mouth: { pass: { jawOpen: 0.62 }, fail: { jawOpen: 0.18 } },
  smile: { pass: { mouthSmileLeft: 0.7, mouthSmileRight: 0.55 }, fail: { mouthSmileLeft: 0.3, mouthSmileRight: 0.2 } },
  puff: { pass: { cheekPuff: 0.22 }, fail: { cheekPuff: 0.08, mouthPucker: 0.2 } },
  eyes: { pass: { eyeBlinkLeft: 0.85, eyeBlinkRight: 0.8 }, fail: { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.15 } },
  brows: { pass: { browInnerUp: 0.5 }, fail: { browInnerUp: 0.2 } },
  surprise: { pass: { jawOpen: 0.6, browInnerUp: 0.5 }, fail: { jawOpen: 0.7, browInnerUp: 0.1 } }
}

test('each face move counts when made, and not when made only a little', () => {
  const neutral = new NeutralFace()
  assert.deepEqual(Object.keys(SAMPLES).sort(), Object.keys(MOVES).sort())
  for (const [move, { pass, fail }] of Object.entries(SAMPLES)) {
    assert.ok(neutral.moveLevel(MOVES[move], face(pass)) >= 1, `${move}: ${JSON.stringify(pass)} counts`)
    assert.ok(neutral.moveLevel(MOVES[move], face(fail)) < 1, `${move}: ${JSON.stringify(fail)} does not count`)
    // A calm face is no move
    assert.ok(neutral.moveLevel(MOVES[move], CALM) < 0.5, `${move}: a calm face`)
  }
})

test('a puff counts with the cheeks or with round lips that blow', () => {
  const neutral = new NeutralFace()
  assert.ok(neutral.moveLevel(PUFF, face({ cheekPuff: 0.2 })) >= 1)
  assert.ok(neutral.moveLevel(PUFF, face({ mouthPucker: 0.5 })) >= 1)
  assert.ok(neutral.moveLevel(PUFF, CALM) < 1)
})

test('one table holds a threshold for each blendshape that a move reads', () => {
  for (const move of Object.values(MOVES)) {
    for (const part of move) for (const shape of part.shapes) assert.ok(RISE[shape] > 0 && RISE[shape] < 1, shape)
  }
})

test('the calm face lifts the thresholds of a face that scores high at rest (glasses, hair)', () => {
  // Glasses: the model reads the eyes half closed on a calm face
  const glasses = face({ eyeBlinkLeft: 0.45, eyeBlinkRight: 0.42 })
  const before = new NeutralFace()
  // Without the calm face, the calm face itself already "closes the eyes"
  assert.ok(before.moveLevel(MOVES.eyes, glasses) >= 1)
  const neutral = new NeutralFace()
  for (let i = 0; i < 30; i++) {
    // A blink now and then during the calm face does not count
    neutral.add(i % 10 === 0 ? face({ eyeBlinkLeft: 0.95, eyeBlinkRight: 0.95 }) : glasses)
  }
  assert.equal(neutral.finish(), true)
  assert.ok(Math.abs(neutral.base.eyeBlinkLeft - 0.45) < 0.01)
  assert.ok(neutral.moveLevel(MOVES.eyes, glasses) < 0.1)
  assert.ok(neutral.moveLevel(MOVES.eyes, face({ eyeBlinkLeft: 0.85, eyeBlinkRight: 0.82 })) >= 1)
  // The other moves keep their thresholds
  assert.ok(neutral.moveLevel(MOVES.mouth, face({ jawOpen: 0.62 })) >= 1)
})

test('a calm face with too few frames keeps the table; a high neutral score is capped', () => {
  const short = new NeutralFace()
  for (let i = 0; i < 3; i++) short.add(face({ eyeBlinkLeft: 0.6, eyeBlinkRight: 0.6 }))
  assert.equal(short.finish(), false)
  assert.equal(short.base.eyeBlinkLeft, 0)
  // A kid who smiles all through the calm face can still smile
  const smiler = new NeutralFace()
  for (let i = 0; i < 30; i++) smiler.add(face({ mouthSmileLeft: 0.8, mouthSmileRight: 0.8 }))
  smiler.finish()
  assert.equal(smiler.base.mouthSmileLeft, 0.5)
  assert.ok(smiler.moveLevel(MOVES.smile, face({ mouthSmileLeft: 0.9, mouthSmileRight: 0.88 })) >= 1)
})

/** A Funny Faces game; `play(scores, ms)` sends those scores (a face, null or undefined) for kid 0 for `ms`. */
function game({ level = 1 } = {}) {
  const log = []
  const state = new FunnyState({
    calm: () => log.push('calm'),
    ask: (move, again) => log.push(`${again ? 'again' : 'ask'} ${move}`),
    made: (seat, move) => log.push(`made ${seat} ${move}`),
    skip: (move) => log.push(`skip ${move}`)
  })
  // The same order each run
  let seed = 1
  state.reset(level, () => (seed = (seed * 16807) % 2147483647) / 2147483647)
  let now = 1000
  const play = (seats, ms) => {
    const list = Array.isArray(seats) ? seats : [seats, undefined]
    const end = now + ms
    while (now < end) {
      now += FRAME_MS
      state.observe(list, now)
      state.update(now)
    }
  }
  /** Past the calm face, to the first ask. */
  const start = () => play(CALM, CALM_MS + 2 * FRAME_MS)
  return { state, log, play, start }
}

test('the game starts with the calm face, then asks for a face', () => {
  const { state, log, play, start } = game()
  play(CALM, 500)
  assert.equal(state.phase, 'calm')
  assert.equal(log[0], 'calm')
  start()
  assert.equal(state.phase, 'ask')
  assert.equal(log[1], `ask ${state.move}`)
  assert.ok(EASY_MOVES.includes(state.move))
})

test('a face held for the hold time gives a point; a shorter one does not', () => {
  const { state, log, play, start } = game()
  start()
  const made = face(SAMPLES[state.move].pass)
  const hold = LEVELS.holdMs[1]
  play(made, hold - 4 * FRAME_MS)
  play(CALM, GRACE_MS + 2 * FRAME_MS)
  assert.equal(state.points[0], 0, 'too short')
  play(made, hold + 2 * FRAME_MS)
  assert.equal(state.points[0], 1)
  assert.ok(log.includes(`made 0 ${state.move}`))
  assert.equal(state.phase, 'cheer')
})

test('a blink of a dropped face shorter than the grace time keeps the hold', () => {
  const { state, play, start } = game()
  start()
  const made = face(SAMPLES[state.move].pass)
  const hold = LEVELS.holdMs[1]
  play(made, hold / 2)
  // The model misses the face for two frames
  play(null, 2 * FRAME_MS)
  play(made, hold / 2 + 2 * FRAME_MS)
  assert.equal(state.points[0], 1)
})

test('a face nobody makes passes after its time, with no fail; the game ends after its faces', () => {
  const { state, log, play, start } = game({ level: 0 })
  start()
  play(CALM, LEVELS.moveMs[0] + 2 * FRAME_MS)
  assert.ok(log.some((e) => e.startsWith('skip ')))
  assert.equal(state.results[0], false)
  for (let i = 0; i < LEVELS.faces[0] * 2 && state.phase !== 'done'; i++) {
    play(CALM, CHEER_MS + 2 * FRAME_MS)
    if (state.phase === 'ask') play(face(SAMPLES[state.move].pass), LEVELS.holdMs[0] + 2 * FRAME_MS)
  }
  assert.equal(state.phase, 'done')
  assert.equal(state.asked, LEVELS.faces[0])
  assert.equal(state.total, LEVELS.faces[0] - 1)
})

test('the face waits while nobody is in view, and does not wait for a face the model cannot see', () => {
  const away = game()
  away.start()
  away.play(undefined, LEVELS.moveMs[1] + 1000)
  assert.equal(away.state.phase, 'ask')
  const noFace = game()
  noFace.start()
  noFace.play(null, LEVELS.moveMs[1] + 2 * FRAME_MS)
  assert.equal(noFace.state.phase, 'cheer')
})

test('two kids: each gets a point, and the next face comes when both made it', () => {
  const { state, play, start } = game()
  play([CALM, CALM], CALM_MS + 2 * FRAME_MS)
  assert.equal(state.phase, 'ask')
  const made = face(SAMPLES[state.move].pass)
  play([made, CALM], LEVELS.holdMs[1] + 2 * FRAME_MS)
  assert.deepEqual(state.points, [1, 0])
  assert.equal(state.phase, 'ask', 'waits for Pink')
  play([CALM, made], LEVELS.holdMs[1] + 2 * FRAME_MS)
  assert.deepEqual(state.points, [1, 1])
  assert.equal(state.phase, 'cheer')
  assert.equal(SEATS, 2)
})

test('the faces come in a shuffled order, never the same twice in a row; Hard adds the surprised face', () => {
  for (const level of [0, 2]) {
    const { state, play, start } = game({ level })
    start()
    const asked = []
    while (state.phase !== 'done') {
      if (state.phase === 'ask' && asked.at(-1) !== state.move) asked.push(state.move)
      play(state.phase === 'ask' ? face(SAMPLES[state.move].pass) : CALM, LEVELS.holdMs[level] + 2 * FRAME_MS)
    }
    assert.equal(asked.length, LEVELS.faces[level])
    for (let i = 1; i < asked.length; i++) assert.notEqual(asked[i], asked[i - 1])
    // Hard: 9 faces from a deck of 6, so the surprised face comes at least once
    assert.equal(asked.includes('surprise'), level === 2)
  }
})

test('the menu cards read expressions, so only they load the face expression model', () => {
  assert.equal(meta.faces, 'expressions')
  assert.equal(meta.age, 3)
  assert.equal(puffMeta.faces, 'expressions')
})

test('cheek puff: each new puff lifts once, a held puff glides, the calm face comes first', () => {
  const puff = new PuffFlap()
  // Before the round (the countdown): the calm face, no lift
  for (let i = 0; i < 20; i++) assert.equal(puff.face(CALM, false), 0)
  assert.equal(puff.face(CALM, true), 0)
  assert.equal(puff.face(face({ cheekPuff: 0.25 }), true), PUFF_LIFT)
  // Held: no new flap, but the puff glides
  assert.equal(puff.face(face({ cheekPuff: 0.25 }), true), 0)
  assert.equal(puff.puffing, true)
  // A wobble under the threshold, not under the end of the puff: still the same puff
  assert.equal(puff.face(face({ cheekPuff: 0.11 }), true), 0)
  assert.equal(puff.face(face({ cheekPuff: 0.25 }), true), 0)
  // Let go, then a new puff
  assert.equal(puff.face(CALM, true), 0)
  assert.equal(puff.puffing, false)
  assert.equal(puff.face(face({ mouthPucker: 0.6 }), true), PUFF_LIFT)
  // No face: the puff ends
  assert.equal(puff.face(null, true), 0)
  assert.equal(puff.puffing, false)
})

test('cheek puff: a kid whose calm face scores a puff (round lips) does not fly by itself', () => {
  const puff = new PuffFlap()
  const pouty = face({ mouthPucker: 0.45 })
  for (let i = 0; i < 20; i++) puff.face(pouty, false)
  assert.equal(puff.face(pouty, true), 0)
  assert.equal(puff.face(face({ mouthPucker: 0.9 }), true), PUFF_LIFT)
})

/** A standing kid with the arms down, in mirrored 0-1 view coordinates. */
function player(armsUp = false) {
  const lm = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.6, z: 0, visibility: 1 }))
  const set = (k, x, y) => Object.assign(lm[k], { x, y })
  set(LM.nose, 0.5, 0.3)
  set(LM.leftShoulder, 0.44, 0.42)
  set(LM.rightShoulder, 0.56, 0.42)
  set(LM.leftHip, 0.46, 0.65)
  set(LM.rightHip, 0.54, 0.65)
  set(LM.leftWrist, armsUp ? 0.2 : 0.42, armsUp ? 0.42 : 0.62)
  set(LM.rightWrist, armsUp ? 0.8 : 0.58, armsUp ? 0.42 : 0.62)
  return { id: 1, landmarks: lm }
}

function flap(puff) {
  const state = new FlapState({ catchStar() {}, bump() {}, flap() {}, level() {}, hint() {}, tick() {} })
  state.resize(800, 600)
  state.reset(1, false, puff)
  return state
}

test('Space Flap: Puff flies with a puff, not with the arms; the arm game flies with the arms', () => {
  const puffing = flap(true)
  let now = 0
  for (let i = 0; i < 10; i++) puffing.setPlayer(player(), 4 / 3, (now += FRAME_MS), CALM)
  puffing.update(FRAME_MS, now)
  // An arm flap does nothing
  puffing.setPlayer(player(true), 4 / 3, (now += FRAME_MS), CALM)
  puffing.setPlayer(player(false), 4 / 3, (now += FRAME_MS), CALM)
  puffing.update(FRAME_MS, now)
  assert.equal(puffing.bird.onGround, true)
  puffing.setPlayer(player(), 4 / 3, (now += FRAME_MS), face({ cheekPuff: 0.3 }))
  puffing.update(FRAME_MS, now)
  assert.ok(puffing.bird.vy < 0, 'the puff lifts the bird')
  assert.equal(puffing.bird.gliding, true)

  const arms = flap(false)
  now = 0
  arms.update(FRAME_MS, (now += FRAME_MS))
  arms.setPlayer(player(true), 4 / 3, (now += FRAME_MS), face({ cheekPuff: 0.3 }))
  arms.setPlayer(player(false), 4 / 3, (now += FRAME_MS), face({ cheekPuff: 0.3 }))
  arms.update(FRAME_MS, now)
  assert.ok(arms.bird.vy < 0, 'the arm flap lifts the bird')
})

/** A face mesh of 478 points around (cx, cy), 0-1 of the head cut. */
function mesh(cx, cy) {
  return Array.from({ length: 478 }, (_, i) => ({ x: cx + Math.cos(i) * 0.15, y: cy + Math.sin(i) * 0.18 }))
}

test('the face in the middle of the head cut is the kid’s own; a face at the edge is a neighbor’s', () => {
  const crop = { x: 100, y: 50, size: 120 }
  const shapes = [{ categoryName: 'jawOpen', score: 0.7 }, { categoryName: 'cheekPuff', score: 0.1 }]
  const own = mesh(0.5, 0.5)
  own[1] = { x: 0.5, y: 0.52 }
  const found = faceFromMesh(own, shapes, crop, 640, 480, 3)
  assert.ok(found)
  assert.equal(found.personId, 3)
  assert.deepEqual(found.blendshapes, { jawOpen: 0.7, cheekPuff: 0.1 })
  assert.equal(found.points.length, 6)
  // Mirrored view coordinates: the middle of the cut is at 1 - (100 + 60) / 640
  assert.ok(Math.abs(found.box.x + found.box.width / 2 - (1 - 160 / 640)) < 0.01)
  const neighbor = mesh(0.85, 0.5)
  neighbor[1] = { x: 0.5 + MAX_OFF_CENTER + 0.1, y: 0.5 }
  assert.equal(faceFromMesh(neighbor, shapes, crop, 640, 480, 3), null)
  assert.equal(faceFromMesh(undefined, shapes, crop, 640, 480, 3), null)
})
