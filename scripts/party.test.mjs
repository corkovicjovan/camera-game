// Unit tests of Party mode (src/vision/party.ts, src/pose/moveNetPoints.ts, src/pose/MoveNet.ts):
// the 17 MoveNet points mapped to the 33 points of the games, 6 kids through the real tracker and
// player places when they cross, Party mode off on a phone, and TF.js not loaded without Party
// mode. Runs in seconds, no browser, no camera, no TF.js:
//
//   node --test scripts/party.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'party-test-'))

/** TF.js is replaced by a stub that counts how often it loads and fails each call. */
const tfjsStub = {
  name: 'tfjs-stub',
  setup(b) {
    b.onResolve({ filter: /^@tensorflow\// }, (args) => ({ path: args.path, namespace: 'tfjs-stub' }))
    b.onLoad({ filter: /.*/, namespace: 'tfjs-stub' }, () => ({
      contents: `globalThis.tfjsLoads = (globalThis.tfjsLoads ?? 0) + 1
        const fail = () => { throw new Error('TF.js stub') }
        export const browser = {}, image = {}
        export { fail as cast, fail as enableProdMode, fail as expandDims, fail as getBackend, fail as ready,
          fail as setBackend, fail as tidy, fail as zeros, fail as loadGraphModel }`,
      loader: 'js'
    }))
  }
}

async function bundle(name, contents) {
  const outfile = join(dir, `${name}.mjs`)
  await build({
    stdin: { contents, resolveDir: root, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    logLevel: 'error',
    external: ['@mediapipe/*'],
    define: { 'import.meta.env.BASE_URL': '"/"', __MEDIAPIPE_VERSION__: '"test"' },
    plugins: [tfjsStub]
  })
  return import(outfile)
}

const lib = await bundle('party', `
  export { LM, LANDMARK_COUNT, MIN_VISIBILITY, PoseFrameBuilder } from './src/pose/PoseDetector.ts'
  export { PlayerSlots } from './src/pose/players.ts'
  export { colorFrame, torsoColor } from './src/pose/appearance.ts'
  export * from './src/pose/moveNetPoints.ts'
  export { BodyFrame, Baseline, doesMove } from './src/modes/simon/moves.ts'
  export { PoseAngles, L_UPPER, R_UPPER, L_THIGH, TORSO } from './src/pose/poseMatch.ts'
  export { partyFits, partyOn, usesMoveNet, PARTY_PEOPLE, MEDIAPIPE_MAX_PEOPLE } from './src/vision/party.ts'
  export { PLAYER_COLORS } from './src/renderer/playerMarks.ts'`)
const {
  LM, LANDMARK_COUNT, MIN_VISIBILITY, PoseFrameBuilder, PlayerSlots, colorFrame, torsoColor, moveNetPeople, moveNetInputSize,
  scoreToVisibility, MOVENET_STRIDE, MOVENET_PEOPLE, MOVENET_TO_LM, SEEN_SCORE, BodyFrame, Baseline, doesMove,
  PoseAngles, L_UPPER, R_UPPER, L_THIGH, TORSO, partyFits, partyOn, usesMoveNet, PARTY_PEOPLE, MEDIAPIPE_MAX_PEOPLE, PLAYER_COLORS
} = lib

// MoveNet point order (COCO): what each MoveNet point is
const COCO = ['nose', 'leftEye', 'rightEye', 'leftEar', 'rightEar', 'leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow',
  'leftWrist', 'rightWrist', 'leftHip', 'rightHip', 'leftKnee', 'rightKnee', 'leftAnkle', 'rightAnkle']

/**
 * One MoveNet output row of a standing kid, in camera coordinates (not mirrored): `x` the body
 * middle (mirrored, like the game points), `torso` the shoulder-to-hip length, `score` how sure
 * the model is of the points, `person` of the person. `pose` 'up' raises both arms over the head.
 */
function row(out, at, { x, torso = 0.2, top = 0.3, score = 0.9, person = score, pose = 'down' }) {
  const half = 0.22 * torso
  const cx = 1 - x
  // In the camera picture the player's left is on the right
  const p = {
    nose: [cx, top - 0.4 * torso], leftEye: [cx + 0.03 * torso, top - 0.46 * torso], rightEye: [cx - 0.03 * torso, top - 0.46 * torso],
    leftEar: [cx + 0.07 * torso, top - 0.42 * torso], rightEar: [cx - 0.07 * torso, top - 0.42 * torso],
    leftShoulder: [cx + half, top], rightShoulder: [cx - half, top],
    leftHip: [cx + half * 0.8, top + torso], rightHip: [cx - half * 0.8, top + torso],
    leftKnee: [cx + half * 0.8, top + 1.9 * torso], rightKnee: [cx - half * 0.8, top + 1.9 * torso],
    leftAnkle: [cx + half * 0.8, top + 2.7 * torso], rightAnkle: [cx - half * 0.8, top + 2.7 * torso]
  }
  if (pose === 'up') {
    p.leftElbow = [cx + half, top - 0.6 * torso]
    p.rightElbow = [cx - half, top - 0.6 * torso]
    p.leftWrist = [cx + half, top - 1.2 * torso]
    p.rightWrist = [cx - half, top - 1.2 * torso]
  } else {
    p.leftElbow = [cx + half + 0.01, top + 0.6 * torso]
    p.rightElbow = [cx - half - 0.01, top + 0.6 * torso]
    p.leftWrist = [cx + half + 0.02, top + 1.1 * torso]
    p.rightWrist = [cx - half - 0.02, top + 1.1 * torso]
  }
  COCO.forEach((name, k) => {
    out[at + k * 3] = p[name][1]
    out[at + k * 3 + 1] = p[name][0]
    out[at + k * 3 + 2] = score
  })
  out.set([top - 0.6 * torso, cx - half * 1.2, top + 2.7 * torso, cx + half * 1.2, person], at + 51)
}

/** A full MoveNet output (6 rows); rows past `kids` are empty (score 0). */
function output(kids) {
  const out = new Float32Array(MOVENET_PEOPLE * MOVENET_STRIDE)
  kids.forEach((kid, i) => row(out, i * MOVENET_STRIDE, kid))
  return out
}

test('each of the 17 MoveNet points lands on its MediaPipe point, mirrored', () => {
  const [person] = moveNetPeople(output([{ x: 0.3 }]))
  assert.equal(person.length, LANDMARK_COUNT)
  assert.equal(new Set(MOVENET_TO_LM).size, 17)
  COCO.forEach((name, k) => assert.equal(MOVENET_TO_LM[k], LM[name], name))
  // Mirrored: the player's left shoulder is on the left of the screen
  assert.ok(person[LM.leftShoulder].x < person[LM.rightShoulder].x)
  assert.ok(Math.abs((person[LM.leftShoulder].x + person[LM.rightShoulder].x) / 2 - 0.3) < 1e-6)
  for (const p of person) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && p.z === 0, 'every point has a place')
})

test('people under the person score are left out; each row is one person', () => {
  const out = output([{ x: 0.2 }, { x: 0.5, person: 0.1 }, { x: 0.8 }])
  assert.equal(moveNetPeople(out).length, 2)
  assert.equal(moveNetPeople(output([])).length, 0)
})

test('the point score maps to the visibility of the games: SEEN_SCORE is MIN_VISIBILITY', () => {
  assert.equal(scoreToVisibility(SEEN_SCORE), MIN_VISIBILITY)
  assert.equal(scoreToVisibility(0), 0)
  assert.equal(scoreToVisibility(0.95), 1)
  assert.ok(scoreToVisibility(0.2) < MIN_VISIBILITY)
})

test('the points MoveNet lacks are guessed: hands past the wrist, feet below the ankle, mouth below the nose', () => {
  const [p] = moveNetPeople(output([{ x: 0.5 }]))
  for (const [elbow, wrist, ids] of [[LM.leftElbow, LM.leftWrist, [17, LM.leftIndex, 21]], [LM.rightElbow, LM.rightWrist, [18, LM.rightIndex, 22]]]) {
    for (const id of ids) {
      // Further down the forearm than the wrist, with the wrist's visibility
      assert.ok(p[id].y > p[wrist].y && p[wrist].y > p[elbow].y, `hand point ${id}`)
      assert.equal(p[id].visibility, p[wrist].visibility)
    }
  }
  for (const [ankle, ids] of [[LM.leftAnkle, [29, LM.leftFootIndex]], [LM.rightAnkle, [30, LM.rightFootIndex]]]) {
    for (const id of ids) assert.ok(p[id].y > p[ankle].y, `foot point ${id}`)
  }
  assert.ok(p[9].y > p[LM.nose].y && p[10].y > p[LM.nose].y, 'mouth below the nose')
  assert.ok(p[9].x < p[10].x, 'mouth left on the left')
})

test('the pose matcher and Simon Says read MoveNet points: arms up is "hands up", arms down is not', () => {
  const aspect = 4 / 3
  const angles = new PoseAngles()
  const [down] = moveNetPeople(output([{ x: 0.5 }]))
  angles.measure(down, aspect)
  assert.equal(angles.ok[L_UPPER], 1)
  assert.equal(angles.ok[L_THIGH], 1)
  assert.equal(angles.ok[TORSO], 1)
  const base = new Baseline()
  assert.equal(doesMove('hands-up', new BodyFrame().measure(down, aspect), base, 0.5), false)
  const [up] = moveNetPeople(output([{ x: 0.5, pose: 'up' }]))
  angles.measure(up, aspect)
  assert.ok(Math.abs(angles.angle[R_UPPER]) > 2.5, 'the right upper arm points up')
  assert.equal(doesMove('hands-up', new BodyFrame().measure(up, aspect), base, 0.5), true)
})

test('the picture for MoveNet: longest side 256, both sides multiples of 32', () => {
  assert.deepEqual(moveNetInputSize(640, 480), { width: 256, height: 192 })
  assert.deepEqual(moveNetInputSize(640, 360), { width: 256, height: 160 })
  assert.deepEqual(moveNetInputSize(480, 640), { width: 192, height: 256 })
  assert.deepEqual(moveNetInputSize(1000, 10), { width: 256, height: 32 })
})

// ---- 6 kids through the tracker, from MoveNet output

const W = 96
const H = 72
const STEP = 1000 / 30
const SHIRTS = [[200, 40, 40], [40, 60, 190], [40, 170, 60], [230, 210, 40], [130, 50, 170], [240, 130, 30]]

function random(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

/** The camera picture (not mirrored) with each kid's shirt over the torso; nearer kids drawn last. */
function paint(kids) {
  const pixels = new Uint8ClampedArray(W * H * 4).fill(128)
  for (const k of [...kids].sort((a, b) => b.depth - a.depth)) {
    const half = 0.22 * k.torso * 1.15
    for (let y = Math.floor(k.top * H); y < (k.top + k.torso) * H; y++) {
      for (let x = Math.max(0, Math.floor((1 - k.x - half) * W)); x < Math.min(W, (1 - k.x + half) * W); x++) {
        pixels.set([...k.shirt, 255], (y * W + x) * 4)
      }
    }
  }
  return colorFrame(pixels, W, H)
}

const lerp = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k))

test('6 kids keep their player places when two pairs cross (MoveNet points, no masks)', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const rand = random(seed)
    const kids = SHIRTS.map((shirt, i) => ({ shirt, x: 0.1 + i * 0.16, torso: 0.17, top: 0.3, depth: i === 1 || i === 4 ? 1 : 0, score: 0.9, person: 0.9 }))
    const frames = new PoseFrameBuilder({ smooth: true, holdMs: 200 })
    frames.maxPeople = PARTY_PEOPLE
    const slots = new PlayerSlots()
    slots.reset(PARTY_PEOPLE)
    const ids = kids.map(() => new Set())
    let wrong = 0
    let missing = 0
    for (let t = 0; t <= 4000; t += STEP) {
      // Kids 0 and 1 walk past each other, 1 behind 0; kids 3 and 4 too, 4 behind 3. The model
      // is unsure of the points of the kid behind while the other covers them
      kids[0].x = lerp(0.1, 0.26, (t - 500) / 2500)
      kids[1].x = lerp(0.26, 0.1, (t - 500) / 2500)
      kids[3].x = lerp(0.58, 0.74, (t - 800) / 2500)
      kids[4].x = lerp(0.74, 0.58, (t - 800) / 2500)
      for (const [front, back] of [[0, 1], [3, 4]]) kids[back].score = Math.abs(kids[front].x - kids[back].x) < 0.05 ? 0.2 : 0.9
      // The model gives the people in no fixed order
      const order = kids.map((_, i) => i).sort(() => rand() - 0.5)
      const people = moveNetPeople(output(order.map((i) => kids[i])))
      const picture = paint(kids)
      const result = frames.build(people, t, (lm, _i, out) => torsoColor(lm, picture, null, out))
      const kidOf = (person) => order[people.indexOf(person.rawLandmarks)]
      for (const person of result.people) ids[kidOf(person)].add(person.id)
      const players = slots.update(result.people, t)
      if (t === 0) slots.lock()
      players.forEach((p, place) => {
        if (!p) missing++
        else if (kidOf(p) !== place) wrong++
      })
    }
    assert.equal(wrong, 0, `seed ${seed}: frames with a player on the wrong kid`)
    assert.equal(missing, 0, `seed ${seed}: frames with a player missing`)
    ids.forEach((set, i) => assert.equal(set.size, 1, `seed ${seed}: kid ${i} kept one tracker id`))
  }
})

test('6 players have 6 colors', () => {
  assert.equal(PLAYER_COLORS.length, PARTY_PEOPLE)
})

// ---- When Party mode applies

const LAPTOP = { coarsePointer: false, webgl2: true }
const PHONE = { coarsePointer: true, webgl2: true }

test('Party mode fits a laptop or a TV computer with WebGL2, not a phone, a tablet or a computer without WebGL2', () => {
  assert.equal(partyFits(LAPTOP), true)
  assert.equal(partyFits(PHONE), false)
  assert.equal(partyFits({ coarsePointer: false, webgl2: false }), false)
  assert.equal(partyOn(true, () => LAPTOP), true)
  assert.equal(partyOn(true, () => PHONE), false)
  // With the switch off the device is not even read (no WebGL context for nothing)
  assert.equal(partyOn(false, () => { throw new Error('read') }), false)
})

test('only a game for more than 4 people runs MoveNet', () => {
  assert.equal(MEDIAPIPE_MAX_PEOPLE, 4)
  for (const people of [0, 1, 2, 4]) assert.equal(usesMoveNet(people), false, `${people}`)
  assert.equal(usesMoveNet(PARTY_PEOPLE), true)
})

test('on a phone-like device the Party switch changes nothing: the games keep 4 players', async () => {
  globalThis.matchMedia = (query) => ({ matches: query === '(pointer: coarse)' })
  globalThis.document = { createElement: () => ({ getContext: () => ({ getExtension: () => null }) }) }
  try {
    const games = await bundle('metas', `
      export { settings } from './src/game/settings.ts'
      export { meta as simon } from './src/modes/simon/meta.ts'
      export { meta as freeze } from './src/modes/freeze/meta.ts'
      export { meta as playroom } from './src/modes/playroom/meta.ts'`)
    for (const party of [false, true]) {
      games.settings.set({ party })
      for (const name of ['simon', 'freeze', 'playroom']) assert.equal(games[name].maxPeople, 4, `${name}, switch ${party}`)
    }
  } finally {
    delete globalThis.matchMedia
    delete globalThis.document
  }
})

test('on a laptop with the switch on the three games allow 6 players, and 4 with it off', async () => {
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.document = { createElement: () => ({ getContext: () => ({ getExtension: () => null }) }) }
  try {
    const games = await bundle('metas-laptop', `
      export { settings } from './src/game/settings.ts'
      export { meta as simon } from './src/modes/simon/meta.ts'
      export { meta as freeze } from './src/modes/freeze/meta.ts'
      export { meta as playroom } from './src/modes/playroom/meta.ts'`)
    for (const [party, want] of [[false, 4], [true, 6]]) {
      games.settings.set({ party })
      for (const name of ['simon', 'freeze', 'playroom']) assert.equal(games[name].maxPeople, want, `${name}, switch ${party}`)
    }
  } finally {
    delete globalThis.matchMedia
    delete globalThis.document
  }
})

test('TF.js does not load while Party mode is off; only loadParty loads it', async () => {
  globalThis.tfjsLoads = 0
  const { VisionModels } = await bundle('models', `export { VisionModels } from './src/vision/VisionModels.ts'`)
  const models = new VisionModels({ model: 'lite', presence: 0.5, faceCpu: false })
  const job = { timestamp: 1, pose: true, party: false, masks: false, only: null, hands: false, faces: null, objects: false, clothes: false }
  // A 4-player game: the MediaPipe pose model (not loaded here) runs, and TF.js stays out
  const { frame } = models.run({ width: 64, height: 48 }, job)
  assert.deepEqual(frame.people, [])
  assert.equal(usesMoveNet(4), false)
  assert.equal(globalThis.tfjsLoads, 0, 'TF.js loaded without Party mode')
  // Party mode: loadParty loads TF.js (the stub fails, as a browser without WebGL would)
  await assert.rejects(models.loadParty(PARTY_PEOPLE), /TF\.js stub/)
  assert.ok(globalThis.tfjsLoads > 0, 'loadParty loads TF.js')
  delete globalThis.tfjsLoads
})

test.after(() => rmSync(dir, { recursive: true, force: true }))
