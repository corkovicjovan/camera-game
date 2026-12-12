// Unit tests of Toy Hero: the point just above the raised hand that holds the toy, no cut
// without a raised hand, the hand trim on a sample mask (src/segmentation/toyMask.ts), and the
// toy box that forgets the toy when the page goes away and never writes it to storage
// (src/game/toyBox.ts). Runs in a second, no browser, no camera, no model:
//
//   node --test scripts/toy.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'toy-test-'))
const outfile = join(dir, 'toy.mjs')
buildSync({
  stdin: {
    contents: `export * from './src/segmentation/toyMask.ts'
      export * from './src/game/toyBox.ts'
      export { ToyState, COUNT_MS } from './src/modes/toyhero/ToyState.ts'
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
const toy = await import(outfile)
rmSync(dir, { recursive: true, force: true })
const { LM, LANDMARK_COUNT, toyAim, wristLine, maskAlpha, trimHand, maskBox, toySized, ToyBox, toyBox, forgetOnLeave, ToyState, COUNT_MS } = toy

const ASPECT = 4 / 3

/**
 * A kid in the middle of a 4:3 view, the shoulders at y 0.45, 0.2 view widths apart. `left`
 * and `right` are the elbow and the wrist of each arm (mirrored view points, as the pose
 * gives them); an arm that is not given hangs down.
 */
function kid({ left, right } = {}) {
  const points = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.9, z: 0, visibility: 0.9 }))
  const set = (i, x, y) => { points[i] = { x, y, z: 0, visibility: 0.9 } }
  set(LM.nose, 0.5, 0.32)
  set(LM.leftShoulder, 0.4, 0.45)
  set(LM.rightShoulder, 0.6, 0.45)
  set(LM.leftElbow, ...(left?.elbow ?? [0.38, 0.6]))
  set(LM.leftWrist, ...(left?.wrist ?? [0.38, 0.75]))
  set(LM.rightElbow, ...(right?.elbow ?? [0.62, 0.6]))
  set(LM.rightWrist, ...(right?.wrist ?? [0.62, 0.75]))
  return points
}

test('the cut point is just above a hand held up high, along the forearm', () => {
  const aim = toyAim(kid({ right: { elbow: [0.64, 0.38], wrist: [0.64, 0.25] } }), ASPECT)
  assert.ok(aim, 'a raised right hand gives an aim')
  assert.ok(Math.abs(aim.point.x - 0.64) < 0.01, `x ${aim.point.x}: straight above the wrist`)
  // 0.45 shoulder widths (0.2 view widths in a 4:3 view) above the wrist: just above the fist
  assert.ok(Math.abs(aim.point.y - (0.25 - 0.45 * 0.2 * ASPECT)) < 0.005, `y ${aim.point.y}: above the wrist, not far off`)
  assert.deepEqual(aim.wrist, { x: 0.64, y: 0.25 })
  assert.ok(aim.up.y < -0.99, 'the toy side of the wrist line is up')
})

test('a hand held up and out to the side aims along the arm, pulled up', () => {
  const aim = toyAim(kid({ left: { elbow: [0.3, 0.35], wrist: [0.22, 0.24] } }), ASPECT)
  assert.ok(aim)
  assert.ok(aim.point.x < 0.22, 'the point is out past the wrist, to the side of the arm')
  assert.ok(aim.point.y < 0.24, 'and above it')
})

test('with both hands up together, the point is above the middle of the hands', () => {
  const aim = toyAim(kid({ left: { elbow: [0.45, 0.33], wrist: [0.47, 0.2] }, right: { elbow: [0.55, 0.33], wrist: [0.53, 0.2] } }), ASPECT)
  assert.ok(aim)
  assert.ok(Math.abs(aim.point.x - 0.5) < 0.01, `x ${aim.point.x}`)
  assert.ok(aim.point.y < 0.2)
})

test('with both hands up far apart, the higher hand holds the toy', () => {
  const aim = toyAim(kid({ left: { elbow: [0.22, 0.4], wrist: [0.15, 0.3] }, right: { elbow: [0.78, 0.36], wrist: [0.85, 0.25] } }), ASPECT)
  assert.ok(aim)
  assert.ok(aim.point.x > 0.8, 'the right hand is higher')
})

test('no raised hand gives no cut', () => {
  assert.equal(toyAim(kid(), ASPECT), null, 'arms down')
  assert.equal(toyAim(kid({ right: { elbow: [0.7, 0.5], wrist: [0.75, 0.42] } }), ASPECT), null, 'a hand at shoulder height is not up high')
  const hidden = kid({ right: { elbow: [0.64, 0.33], wrist: [0.64, 0.2] } })
  hidden[LM.rightWrist] = { ...hidden[LM.rightWrist], visibility: 0.1 }
  assert.equal(toyAim(hidden, ASPECT), null, 'a wrist the model does not see')
  const away = kid({ right: { elbow: [0.64, 0.33], wrist: [0.64, 0.2] } })
  away[LM.leftShoulder] = { ...away[LM.leftShoulder], visibility: 0.1 }
  assert.equal(toyAim(away, ASPECT), null, 'no shoulders in view')
  assert.equal(toyAim(kid({ right: { elbow: [0.64, 0.12], wrist: [0.64, 0.02] } }), ASPECT), null, 'the toy would be above the view')
})

/** Feeds a Toy Hero round one pose each 33 ms for `ms`, from `start`. */
function play(state, aimAt, ms, start = 0) {
  for (let now = start; now <= start + ms; now += 33) {
    state.see(aimAt(now), now)
    state.update(now)
  }
}

function round() {
  const cuts = []
  const counts = []
  const state = new ToyState({ count: (n) => counts.push(n), raise() {}, cut: (aim) => cuts.push(aim), wow() {}, miss() {} })
  state.reset(0)
  return { state, cuts, counts }
}

test('the game never cuts while no hand is up, and cuts once after "Hold still: 3, 2, 1"', () => {
  const arms = kid()
  const { state, cuts, counts } = round()
  play(state, () => toyAim(arms, ASPECT), 10000)
  assert.equal(state.phase, 'aim')
  assert.deepEqual(cuts, [], 'no raised hand: no cut')

  const up = kid({ right: { elbow: [0.64, 0.38], wrist: [0.64, 0.25] } })
  play(state, () => toyAim(up, ASPECT), 3 * COUNT_MS + 400, 10000)
  assert.deepEqual(counts, [3, 2, 1])
  assert.equal(cuts.length, 1, 'one cut per toy')
  assert.equal(cuts[0].point.x, toyAim(up, ASPECT).point.x)
})

test('the count ends when the hand goes down before 1', () => {
  const up = kid({ right: { elbow: [0.64, 0.38], wrist: [0.64, 0.25] } })
  const { state, cuts } = round()
  play(state, (now) => (now < 1500 ? toyAim(up, ASPECT) : null), 6000)
  assert.equal(state.phase, 'aim')
  assert.deepEqual(cuts, [])
})

/**
 * A 40 x 40 mask of a toy held up: a round toy around (20, 12) and, below it, the hand and the
 * arm that hold it, a bar from y 18 down to the bottom edge. The wrist is at (20, 24).
 */
function toyAndArm() {
  const width = 40
  const height = 40
  const confidence = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inToy = Math.hypot(x + 0.5 - 20, y + 0.5 - 12) < 8
      const inArm = y >= 18 && Math.abs(x + 0.5 - 20) < 3
      confidence[y * width + x] = inToy || inArm ? 0.95 : 0.02
    }
  }
  return { width, height, alpha: maskAlpha(confidence) }
}

test('the hand trim keeps the toy above the wrist line and drops the arm below it', () => {
  const { width, height, alpha } = toyAndArm()
  const before = maskBox(alpha, width, height)
  assert.equal(before.y + before.height, 40, 'the arm reaches the bottom edge before the trim')
  // The wrist at (20, 24) of the mask; mirrored view x is 1 - 20/40 = 0.5. Straight up
  const aim = { point: { x: 0.5, y: 0.2 }, wrist: { x: 0.5, y: 0.6 }, up: { x: 0, y: -1 } }
  const line = wristLine(aim, width, height, 1)
  assert.deepEqual([line.x, line.y, Math.abs(line.dx), line.dy], [20, 24, 0, -1])
  assert.equal(trimHand(alpha, width, height, line), true)
  const after = maskBox(alpha, width, height)
  assert.ok(after.y + after.height <= 24, `nothing below the wrist line stays (bottom ${after.y + after.height})`)
  assert.equal(after.y, before.y, 'the top of the toy stays')
  assert.ok(after.area >= Math.PI * 7 * 7, 'the whole toy stays')
  assert.equal(alpha[38 * width + 20], 0, 'the arm is gone')
  assert.equal(alpha[12 * width + 20], 255, 'the middle of the toy is solid')
})

test('the wrist line turns with a tilted forearm, and the mask is not mirrored', () => {
  // Up and to the right of the screen is up and to the left in the camera picture
  const line = wristLine({ point: { x: 0.6, y: 0.3 }, wrist: { x: 0.5, y: 0.5 }, up: { x: Math.SQRT1_2, y: -Math.SQRT1_2 } }, 40, 40, 1)
  assert.ok(line.dx < -0.7 && line.dy < -0.7, `${line.dx}, ${line.dy}`)
})

test('the trim leaves the mask as it was when too little of the toy would stay', () => {
  const { width, height, alpha } = toyAndArm()
  const copy = alpha.slice()
  // A wrong line far up: it would keep only the top rim of the toy
  assert.equal(trimHand(alpha, width, height, { x: 20, y: 6, dx: 0, dy: -1 }), false)
  assert.deepEqual(alpha, copy)
  // A tap has no wrist: no line, nothing to trim
  assert.equal(wristLine({ point: { x: 0.5, y: 0.5 }, wrist: null, up: { x: 0, y: -1 } }, width, height, 1), null)
})

test('a cut is a toy only between a speck and most of the picture', () => {
  assert.equal(toySized(1, 640, 480), false)
  assert.equal(toySized(640 * 480 * 0.05, 640, 480), true)
  assert.equal(toySized(640 * 480 * 0.8, 640, 480), false)
})

/** A stand-in for window.localStorage, sessionStorage and indexedDB that records every write. */
function watchStorage() {
  const writes = []
  const storage = () => ({
    setItem: (key) => writes.push(key), getItem: () => null, removeItem: () => {}, clear: () => {}, key: () => null, length: 0
  })
  const saved = {}
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB', 'caches']) {
    saved[name] = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get: () => (name.endsWith('Storage') ? storage() : new Proxy({}, { get: (_, method) => () => writes.push(`${name}.${String(method)}`) }))
    })
  }
  return {
    writes,
    restore() {
      for (const [name, descriptor] of Object.entries(saved)) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor)
        else delete globalThis[name]
      }
    }
  }
}

test('the toy is dropped when the page goes away, with its pixels, and never written to storage', () => {
  const storage = watchStorage()
  try {
    const box = new ToyBox()
    const page = new EventTarget()
    forgetOnLeave(box, page)
    assert.equal(box.inGames, null, 'no toy, nothing in the games')
    const picture = { width: 120, height: 90 }
    box.keep(picture)
    assert.equal(box.picture, picture)
    assert.equal(box.inGames, picture, '"Keep it" puts the toy in the games')
    box.on = false
    assert.equal(box.inGames, null, 'the switch off: the games look as before')
    assert.equal(box.picture, picture, 'the toy is still kept')
    page.dispatchEvent(new Event('pagehide'))
    assert.equal(box.picture, null, 'gone when the page goes away')
    assert.equal(box.inGames, null)
    assert.equal(box.on, false)
    assert.deepEqual([picture.width, picture.height], [0, 0], 'its pixels are cleared')
    assert.deepEqual(storage.writes, [], 'nothing went to storage')
  } finally {
    storage.restore()
  }
})

test('a new toy replaces the last one and clears its pixels', () => {
  const box = new ToyBox()
  const first = { width: 10, height: 10 }
  const second = { width: 20, height: 20 }
  box.keep(first)
  box.keep(second)
  assert.equal(box.picture, second)
  assert.equal(first.width, 0)
  box.keep(second)
  assert.equal(second.width, 20, 'keeping the same toy again keeps its pixels')
})

test('the toy box of the page starts empty and off', () => {
  assert.equal(toyBox.picture, null)
  assert.equal(toyBox.on, false)
})
