// Unit tests of the object model rules (src/pose/objects.ts) and the games that use them: Show and
// Find (src/modes/showfind) and Feed the Monster (src/modes/feedmonster). Sample detection results
// stand in for the model: the asked thing held up with a good score is found, a wrong label, a low
// score or a thing that nobody holds is not, the hold time, the kind time-out and the skip, the
// bites of the monster, and the label list has no unsafe thing. Runs in a second, no browser:
//
//   node --test scripts/objects.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'objects-test-'))
const outfile = join(dir, 'objects.mjs')
buildSync({
  stdin: {
    contents: `export * from './src/pose/objects.ts'
      export * from './src/modes/showfind/ShowFindState.ts'
      export { THINGS } from './src/modes/showfind/things.ts'
      export { LEVELS } from './src/modes/showfind/levels.ts'
      export { meta as showMeta } from './src/modes/showfind/meta.ts'
      export { onSpot, skipSpot, SKIP_RADIUS } from './src/modes/showfind/rules.ts'
      export { MonsterState, CHEW_MS } from './src/modes/feedmonster/MonsterState.ts'
      export { LEVELS as MONSTER_LEVELS } from './src/modes/feedmonster/levels.ts'
      export { meta as monsterMeta } from './src/modes/feedmonster/meta.ts'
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
  ASK_DELAY_MS, CHEW_MS, FRUIT_LABELS, heldObject, LANDMARK_COUNT, LEVELS, LM, MONSTER_LEVELS, monsterMeta,
  MonsterState, NEXT_MS, OBJECT_GAP_MS, OBJECT_LABELS, objectsFromDetections, onSpot, showMeta, ShowFindState, SKIP_MS,
  SKIP_RADIUS, skipSpot, THINGS
} = await import(outfile)
rmSync(dir, { recursive: true, force: true })

const ASPECT = 4 / 3
/** The object model runs every 100 ms on a fast device (MIN_OBJECT_MS in src/vision/visionPath.ts). */
const OBJECT_MS = 100
/** ...and every 200 ms at the slowest (MAX_OBJECT_MS). */
const SLOWEST_OBJECT_MS = 200
const NORMAL = LEVELS.minScore[1]

/** The 80 labels of the COCO data set that EfficientDet-Lite0 knows. */
const COCO = [
  'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat', 'traffic light', 'fire hydrant',
  'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra',
  'giraffe', 'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee', 'skis', 'snowboard', 'sports ball', 'kite',
  'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket', 'bottle', 'wine glass', 'cup', 'fork',
  'knife', 'spoon', 'bowl', 'banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut',
  'cake', 'chair', 'couch', 'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote',
  'keyboard', 'cell phone', 'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase', 'scissors',
  'teddy bear', 'hair drier', 'toothbrush'
]
/** Sharp, glass, heavy, hot, swung, alive, or not in reach of a kid of 3: never asked for. */
const UNSAFE = [
  'knife', 'scissors', 'fork', 'wine glass', 'bottle', 'vase', 'bowl', 'baseball bat', 'tennis racket', 'skateboard',
  'skis', 'snowboard', 'surfboard', 'hair drier', 'oven', 'microwave', 'toaster', 'sink', 'refrigerator', 'toilet',
  'chair', 'couch', 'bed', 'dining table', 'tv', 'laptop', 'potted plant', 'suitcase', 'backpack', 'cat', 'dog', 'person',
  'car', 'bicycle', 'motorcycle', 'cell phone'
]

/** A kid in the middle of the view; the right hand (on the right of the screen) at `hand`. */
function kid(hand = { x: 0.62, y: 0.45 }) {
  const lm = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.6, z: 0, visibility: 1 }))
  const set = (k, x, y) => Object.assign(lm[k], { x, y })
  set(LM.nose, 0.5, 0.3)
  set(LM.leftShoulder, 0.45, 0.42)
  set(LM.rightShoulder, 0.55, 0.42)
  set(LM.leftWrist, 0.42, 0.65)
  set(LM.leftIndex, 0.42, 0.68)
  set(LM.rightWrist, hand.x, hand.y)
  set(LM.rightIndex, hand.x, hand.y - 0.02)
  return { landmarks: lm, rawLandmarks: lm, bounds: {}, id: 1 }
}

/** The hand points of the kid, as pose/objects handPoints gives them. */
function hands(hand) {
  const lm = kid(hand).landmarks
  return [LM.leftWrist, LM.leftIndex, LM.rightWrist, LM.rightIndex].map((k) => ({ x: lm[k].x, y: lm[k].y }))
}

/** A thing seen by the model, its box centered on x, y; `size` in view heights. */
function thing(label, score, x = 0.62, y = 0.4, size = 0.1) {
  const width = size / ASPECT
  return { label, score, box: { x: x - width / 2, y: y - size / 2, width, height: size } }
}

/** A Show and Find game with its events in a log, at `level` (default Normal), the first ask set to `label`. */
function showFind(label, level = 1) {
  const log = []
  const state = new ShowFindState({
    ask: (t) => log.push(['ask', t.label]),
    remind: (t) => log.push(['remind', t.label]),
    wrong: (seen, wanted) => log.push(['wrong', seen.label, wanted.label]),
    found: (t) => log.push(['found', t.label]),
    next: (t, why) => log.push(['next', t.label, why])
  }, () => 0.5)
  state.reset(level, 0)
  if (label) state.thing = THINGS.find((t) => t.label === label)
  return { state, log }
}

/**
 * Runs a Show and Find game from `from` to `to` ms: a camera frame every 33 ms, and the objects of
 * `objectsAt(time)` every `every` ms (OBJECT_MS by default), as the vision loop sends them.
 */
function play(state, from, to, objectsAt, { hand, skip = false, every = OBJECT_MS } = {}) {
  for (let now = from; now <= to; now += 33) {
    const ran = Math.floor(now / every) !== Math.floor((now - 33) / every)
    state.observe({ objects: ran ? objectsAt(now) : undefined, hands: hands(hand), aspect: ASPECT, skip }, now)
    state.update(now)
  }
}

test('the label list has only safe everyday things, all known to the model', () => {
  for (const label of OBJECT_LABELS) {
    assert.ok(COCO.includes(label), `${label} is not a COCO label`)
    assert.ok(!UNSAFE.includes(label), `${label} is not safe for a kid to fetch`)
  }
  for (const t of THINGS) assert.ok(OBJECT_LABELS.includes(t.label), `${t.label}: not in OBJECT_LABELS`)
  for (const label of FRUIT_LABELS) assert.ok(OBJECT_LABELS.includes(label))
  assert.deepEqual([...FRUIT_LABELS].sort(), ['apple', 'banana', 'orange'])
  // Things in reach only: the voice says to look around the room, never to go to another one
  for (const t of THINGS) {
    assert.match(t.remind, /^Look around the room for /)
    for (const line of [t.ask, t.remind, t.that]) assert.doesNotMatch(line, /kitchen|bathroom|garden|outside|go to/i)
  }
})

test('detections become mirrored view boxes, and labels outside the list are dropped', () => {
  const box = { originX: 64, originY: 48, width: 128, height: 96, angle: 0 }
  const detections = [
    { categories: [{ categoryName: 'cup', score: 0.7, index: 0, displayName: '' }], boundingBox: box, keypoints: [] },
    { categories: [{ categoryName: 'knife', score: 0.9, index: 0, displayName: '' }], boundingBox: box, keypoints: [] }
  ]
  const objects = objectsFromDetections(detections, 640, 480)
  assert.equal(objects.length, 1)
  assert.equal(objects[0].label, 'cup')
  assert.equal(objects[0].score, 0.7)
  // The picture is not mirrored; the view is: the box at the left of the picture is on the right
  assert.ok(Math.abs(objects[0].box.x - 0.7) < 1e-9)
  assert.ok(Math.abs(objects[0].box.y - 0.1) < 1e-9)
  assert.ok(Math.abs(objects[0].box.width - 0.2) < 1e-9)
})

test('countdown poses and the delay before the ask cannot find, name or skip anything', () => {
  for (const label of ['cup', 'banana']) {
    const { state, log } = showFind('cup')
    const view = { objects: [thing(label, 0.9)], hands: hands(), aspect: ASPECT, skip: false }
    for (let now = 0; now < 3000; now += 33) state.observe(view, now)
    play(state, 0, ASK_DELAY_MS - 1, () => view.objects, { skip: true })
    assert.equal(state.wanted, null)
    assert.equal(state.holdProgress, 0)
    assert.equal(state.skipProgress, 0)
    assert.deepEqual(log, [])
    state.update(ASK_DELAY_MS)
    state.observe(view, ASK_DELAY_MS)
    assert.deepEqual(log, [['ask', 'cup']])
    assert.equal(state.holdProgress, 0)
  }
})

test('the asked thing, held up with a good score for the hold time, is found', () => {
  const { state, log } = showFind('cup')
  play(state, 0, 1000, () => [])
  assert.deepEqual(log, [['ask', 'cup']])
  const start = 1033
  // Just under the hold time: not yet
  play(state, start, start + LEVELS.holdMs[1] - 120, () => [thing('cup', NORMAL + 0.05)])
  assert.equal(state.phase, 'ask')
  assert.ok(state.holdProgress > 0.4 && state.holdProgress < 1, String(state.holdProgress))
  play(state, start + LEVELS.holdMs[1] - 90, start + LEVELS.holdMs[1] + 300, () => [thing('cup', NORMAL + 0.05)])
  assert.equal(state.phase, 'found')
  assert.deepEqual(log.at(-1), ['found', 'cup'])
  assert.deepEqual(state.found.map((t) => t.label), ['cup'])
})

test('at the slowest object cadence, with a run that misses the thing, the hold still finds it at every level', () => {
  for (const level of [0, 1, 2]) {
    const { state, log } = showFind('cup', level)
    play(state, 0, 1000, () => [], { every: SLOWEST_OBJECT_MS })
    // Every 3rd run misses the cup (a hand turns it): the hold goes on through the gap, so the
    // find comes at the first run that sees the cup after the hold time
    let run = 0
    const cup = () => (run++ % 3 === 2 ? [] : [thing('cup', LEVELS.minScore[level] + 0.05)])
    play(state, 1033, 1033 + LEVELS.holdMs[level] + 3 * SLOWEST_OBJECT_MS + 66, cup, { every: SLOWEST_OBJECT_MS })
    assert.equal(state.phase, 'found', `level ${level}`)
    assert.deepEqual(log.at(-1), ['found', 'cup'])
  }
})

test('a wrong label is not found; the voice names it once and asks again', () => {
  const { state, log } = showFind('cup')
  play(state, 0, 4000, () => [thing('banana', 0.9)])
  assert.equal(state.phase, 'ask')
  assert.equal(state.found.length, 0)
  assert.deepEqual(log.filter((e) => e[0] === 'wrong'), [['wrong', 'banana', 'cup']])
})

test('a low score is not found, and a cup on the table that nobody holds is not found', () => {
  const low = showFind('cup')
  play(low.state, 0, 4000, () => [thing('cup', NORMAL - 0.05)])
  assert.equal(low.state.phase, 'ask')
  // The cup is far from both hands, and small: it stands in the back of the room
  const table = showFind('cup')
  play(table.state, 0, 4000, () => [thing('cup', 0.9, 0.15, 0.75)])
  assert.equal(table.state.phase, 'ask')
  // A thing held up close to the camera is big: it counts also when the hands hide behind it
  assert.ok(heldObject([thing('cup', 0.9, 0.15, 0.6, 0.35)], ['cup'], NORMAL, hands(), ASPECT))
})

test('the hold survives a missed run, but a longer gap starts it again', () => {
  const holdMs = LEVELS.holdMs[1]
  // The model misses the cup in one run of three: the hold goes on
  const missed = showFind('cup')
  play(missed.state, 0, ASK_DELAY_MS + holdMs + 400, (now) => (Math.floor(now / OBJECT_MS) % 3 === 1 ? [] : [thing('cup', 0.8)]))
  assert.equal(missed.state.phase, 'found')
  // The cup goes down for longer than the gap after each short show: never found
  const gaps = showFind('cup')
  const period = holdMs - 200 + OBJECT_GAP_MS + 200
  play(gaps.state, 0, 6000, (now) => (now % period < holdMs - 200 ? [thing('cup', 0.8)] : []))
  assert.equal(gaps.state.phase, 'ask')
})

test('a thing that does not come gets a reminder, then a kind time-out to the next thing, never a fail', () => {
  const { state, log } = showFind('cup')
  const askMs = LEVELS.askMs[1]
  play(state, 0, askMs - 100, () => [])
  assert.deepEqual(log, [['ask', 'cup'], ['remind', 'cup']])
  play(state, askMs - 67, askMs + 100, () => [])
  assert.equal(state.phase, 'next')
  assert.deepEqual(log.at(-1), ['next', 'cup', 'timeout'])
  // After the kind word, the next thing, and never the same one twice in a row
  play(state, askMs + 133, askMs + NEXT_MS + ASK_DELAY_MS + 200, () => [])
  assert.equal(state.phase, 'ask')
  assert.notEqual(state.thing.label, 'cup')
  assert.equal(log.at(-1)[0], 'ask')
  // A whole game with no find still ends, and it still gives a sticker
  let now = askMs + NEXT_MS + ASK_DELAY_MS + 233
  for (let i = 0; i < LEVELS.goal[1] && state.phase !== 'done'; i++) {
    play(state, now, now + askMs + NEXT_MS + 100, () => [])
    now += askMs + NEXT_MS + 133
  }
  assert.equal(state.phase, 'done')
  assert.equal(state.finished, LEVELS.goal[1])
  assert.equal(log.filter((e) => e[0] === 'next').length, LEVELS.goal[1])
})

test('a hand held on the skip arrow skips the thing; a short touch does not', () => {
  const { state, log } = showFind('book')
  play(state, 0, SKIP_MS - 300, () => [], { skip: true })
  play(state, SKIP_MS - 267, SKIP_MS + 500, () => [], { skip: false })
  assert.equal(state.phase, 'ask')
  play(state, SKIP_MS + 533, 2 * SKIP_MS + 700, () => [], { skip: true })
  assert.equal(state.phase, 'next')
  assert.deepEqual(log.at(-1), ['next', 'book', 'skip'])
  // The arrow is beside the head of the kid, in reach, and a hand on it counts
  const person = kid()
  const spot = skipSpot(person, ASPECT)
  assert.ok(spot.y < person.landmarks[LM.leftShoulder].y)
  assert.ok(onSpot([spot], spot, SKIP_RADIUS, ASPECT))
  assert.ok(!onSpot(hands(), spot, SKIP_RADIUS, ASPECT))
})

test('the monster bites a fruit held at its mouth, not a cup, not a low score, and the fruit must go away between bites', () => {
  const log = []
  const state = new MonsterState({
    hungry: (first) => log.push(['hungry', first]),
    look: () => log.push(['look']),
    closer: () => log.push(['closer']),
    eat: (fruit) => log.push(['eat', fruit.label])
  })
  state.reset(1, 0)
  const mouth = { x: 0.8, y: 0.4 }
  const eatMs = MONSTER_LEVELS.eatMs[1]
  const run = (from, to, objects) => {
    for (let now = from; now <= to; now += OBJECT_MS) {
      state.observe({ objects, hands: hands(), mouth, aspect: ASPECT }, now)
      state.update(now)
    }
  }
  run(0, 1000, [])
  assert.deepEqual(log, [['hungry', true]])
  run(1100, 3000, [thing('cup', 0.9, 0.8, 0.4)])
  run(3100, 5000, [thing('apple', MONSTER_LEVELS.minScore[1] - 0.05, 0.8, 0.4)])
  assert.equal(state.bites, 0)
  run(5100, 5100 + eatMs + 100, [thing('apple', 0.8, 0.8, 0.4)])
  assert.equal(state.bites, 1)
  assert.deepEqual(log.at(-1), ['eat', 'apple'])
  // The kid keeps the apple at the mouth: after the chewing no new bite until it goes away
  const after = 5200 + eatMs + CHEW_MS
  run(5300 + eatMs, after + 2000, [thing('apple', 0.8, 0.8, 0.4)])
  assert.equal(state.bites, 1)
  assert.deepEqual(log.at(-1), ['hungry', false])
  run(after + 2100, after + 2300, [])
  run(after + 2400, after + 2400 + eatMs + 100, [thing('banana', 0.8, 0.8, 0.4)])
  assert.equal(state.bites, 2)
  assert.deepEqual(state.eaten, ['apple', 'banana'])
})

test('both games ask for the object model, for kids of 3 and up', () => {
  for (const meta of [showMeta, monsterMeta]) {
    assert.equal(meta.objects, true, meta.id)
    assert.equal(meta.age, 3, meta.id)
    assert.ok(!meta.faces, meta.id)
  }
  assert.equal(showMeta.playerCount, '1-2')
})
