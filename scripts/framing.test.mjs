// Unit tests of the view that the games get (src/vision/Framing.ts): auto fit before a round, the
// lock, the view that opens during a round and follows the kids between rounds, and the room for a
// friend. Also: the body tests of Bowling and Bow Hero (src/pose/calibration.ts) still fit when the
// view changed after them, and the games are quiet in the moments where a hint would spoil them.
// Runs in a second, no browser, no camera:
//
//   node --test scripts/framing.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'framing-test-'))
const outfile = join(dir, 'framing.mjs')
const QUIET_GAMES = ['freeze', 'simon', 'mirror', 'shapewall']
buildSync({
  stdin: {
    contents: `export { Framing, MAX_ZOOM } from './src/vision/Framing.ts'
      export { newProfile, stepMeter } from './src/pose/calibration.ts'
      export { SwingDetector } from './src/modes/bowling/swing.ts'
      export { BowInput } from './src/modes/archery/BowInput.ts'
      ${QUIET_GAMES.map((id) => `export { mode as ${id} } from './src/modes/${id}/index.ts'`).join('\n')}`,
    resolveDir: root,
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  external: ['@mediapipe/tasks-vision'],
  define: { 'import.meta.glob': 'noFiles', 'import.meta.env': '{"BASE_URL":"/"}' },
  loader: { '.webp': 'empty' },
  outfile,
  logLevel: 'error'
})

// What the games and Framing touch of the browser: a clock, a storage, a canvas that draws nothing
let clock = 0
Object.defineProperty(performance, 'now', { value: () => clock, configurable: true })
const nothing = new Proxy(function () {}, {
  get: (_target, key) => (key === Symbol.toPrimitive ? () => 0 : nothing),
  set: () => true, apply: () => nothing, construct: () => nothing
})
const stored = new Map()
globalThis.localStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) }
globalThis.document = { createElement: () => nothing, readyState: 'loading', documentElement: nothing, body: nothing, addEventListener() {} }
globalThis.location = { search: '' }
globalThis.window = Object.assign(globalThis, { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), devicePixelRatio: 1 })
globalThis.Image = class {
  addEventListener() {}
  decode() {
    return new Promise(() => {})
  }
}
globalThis.requestIdleCallback = () => 0
// Vite lists the pictures and games of a folder with import.meta.glob
globalThis.noFiles = () => Object.fromEntries(['heart', 'snowflake', 'star', 'mirror-camera'].map((name) => [`${name}.webp`, name]))

const game = await import(outfile)
const { BowInput, Framing, MAX_ZOOM, newProfile, stepMeter, SwingDetector } = game
rmSync(dir, { recursive: true, force: true })

const FRAME = 33
const ASPECT = 4 / 3
/**
 * A kid in the camera picture: `size` 1 fills it from y 0.2 (nose) to 0.95 (feet); smaller stands
 * farther away. `arms`: [left, right] wrist from its shoulder, in shoulder widths (x out, y down, z).
 */
function kid({ x = 0.5, size = 1, arms = [[0.2, 1.5, 0], [0.2, 1.5, 0]] } = {}) {
  const sw = 0.17 * size
  const y = (at) => 0.95 - (0.95 - at) * size
  const lm = Array.from({ length: 33 }, () => ({ x, y: y(0.45), z: 0, visibility: 1 }))
  const set = (i, dx, py, z = 0) => { lm[i] = { x: x + dx / ASPECT, y: py, z: z / ASPECT, visibility: 1 } }
  set(0, 0, y(0.2))
  set(7, -0.03 * size, y(0.2))
  set(8, 0.03 * size, y(0.2))
  for (const side of [0, 1]) {
    const sign = side === 0 ? -1 : 1
    const [out, down, z] = arms[side]
    const at = (k) => [sign * (sw / 2 + out * sw * k), y(0.33) + down * sw * k, z * sw * k]
    set(11 + side, ...at(0))
    set(13 + side, ...at(0.5))
    set(15 + side, ...at(1))
    set(23 + side, sign * sw * 0.35, y(0.57))
    set(25 + side, sign * sw * 0.35, y(0.76))
    set(27 + side, sign * sw * 0.35, y(0.95))
  }
  return lm
}

/** What the games get of these points through the view `crop`. */
const through = (lm, crop) => lm.map((p) => ({ ...p, x: (p.x - crop.x) / crop.w, y: (p.y - crop.y) / crop.h, z: p.z / crop.w }))

/** Feeds the camera for `ms`: `kids` in the camera picture; the model sees only who is in the view. */
function watch(framing, kids, ms, places = kids.length) {
  for (const end = clock + ms; clock < end; clock += FRAME) {
    framing.step(clock)
    const seen = kids.map((lm) => ({ landmarks: through(lm, framing.crop) }))
      .filter(({ landmarks: [nose] }) => nose.x > 0 && nose.x < 1 && nose.y > 0 && nose.y < 1)
    framing.observe([...seen, ...Array(Math.max(0, places - seen.length)).fill(null)], clock)
  }
}

const holds = (outer, inner) => outer.x <= inner.x + 1e-9 && outer.y <= inner.y + 1e-9 &&
  outer.x + outer.w >= inner.x + inner.w - 1e-9 && outer.y + outer.h >= inner.y + inner.h - 1e-9

function fresh() {
  stored.clear()
  clock += 10_000
  const framing = new Framing()
  framing.need = 1
  framing.unlock()
  return framing
}

test('the lock leaves room: a kid who takes a third of the way to the camera keeps the head in the view', () => {
  const framing = fresh()
  watch(framing, [kid({ size: 0.5 })], 3000)
  assert.ok(framing.settled && framing.view.zoom > 1, `zoom ${framing.view.zoom}`)
  framing.lock()
  const [nose] = through(kid({ size: 0.72 }), framing.crop)
  assert.ok(nose.y > 0.03, `nose at ${nose.y}`)
})

test('in a round the view opens slowly, keeps all that it showed, and never closes', () => {
  const framing = fresh()
  watch(framing, [kid({ size: 0.4 })], 3000)
  framing.lock()
  const zoom = framing.view.zoom
  assert.ok(zoom > 1.2)
  watch(framing, [kid({ size: 1 })], 1000)
  assert.equal(framing.view.zoom, zoom, 'it stands still until a kid leaves it')
  framing.opening = true
  let before = { ...framing.crop }
  for (let i = 0; i < 300; i++) {
    framing.step(clock += FRAME)
    assert.ok(holds(framing.crop, before), 'the old view is in the new one')
    assert.ok(framing.crop.w - before.w < 0.02, 'no jump')
    before = { ...framing.crop }
  }
  assert.ok(framing.view.zoom < 1.05, `zoom ${framing.view.zoom}`)
  framing.opening = false
  watch(framing, [kid({ size: 0.4 })], 2000)
  assert.ok(framing.view.zoom < 1.05, 'it does not zoom in again in the round')
})

test('a zoom set by hand does not open', () => {
  const framing = fresh()
  framing.setManual(2, 0.5, 0.5)
  for (let i = 0; i < 100; i++) framing.step(clock += FRAME)
  framing.lock()
  assert.ok(framing.view.zoom > 1.99)
  framing.opening = true
  for (let i = 0; i < 100; i++) framing.step(clock += FRAME)
  assert.ok(framing.view.zoom > 1.99, `zoom ${framing.view.zoom}`)
})

test('between the rounds the view follows a kid who came closer', () => {
  const framing = fresh()
  watch(framing, [kid({ size: 0.3 })], 3000)
  framing.lock()
  const near = kid({ size: 1 })
  // The head is out of the locked view; the shoulders and the rest of the body still show
  assert.ok(through(near, framing.crop)[0].y < 0)
  framing.unlock()
  for (const end = clock + 3000; clock < end; clock += FRAME) {
    framing.step(clock)
    framing.observe([{ landmarks: through(near, framing.crop) }], clock)
  }
  framing.lock()
  const [nose] = through(near, framing.crop)
  assert.ok(nose.y > 0.05 && nose.y < 1, `nose at ${nose.y}`)
})

test('while a friend can join, the view stays the whole picture; with all places taken it fits them', () => {
  const framing = fresh()
  const first = kid({ x: 0.4, size: 0.4 })
  framing.setLimit(1)
  watch(framing, [first], 2000)
  assert.ok(framing.settled, 'a kid alone can start')
  assert.equal(framing.view.zoom, 1)
  const friend = kid({ x: 0.6, size: 0.4 })
  framing.setLimit(MAX_ZOOM)
  framing.observe([first, friend].map((lm) => ({ landmarks: through(lm, framing.crop) })), clock)
  assert.equal(framing.settled, false, 'the start waits until the view has moved')
  watch(framing, [first, friend], 3000)
  assert.ok(framing.settled && framing.view.zoom > 1.1, `zoom ${framing.view.zoom}`)
  for (const lm of [first, friend]) {
    const [nose] = through(lm, framing.crop)
    assert.ok(nose.x > 0.1 && nose.x < 0.9 && nose.y > 0.05)
  }
  // The limit goes with the round
  framing.setLimit(1)
  framing.unlock()
  watch(framing, [first, friend], 3000)
  assert.ok(framing.view.zoom > 1.1)
})

// ---- The body tests before the first round, and a new view after them

const VIEWS = { far: { x: 0.25, y: 0.4, w: 0.55, h: 0.55 }, whole: { x: 0, y: 0, w: 1, h: 1 } }

/** One arm that swings by `angle` (radians, forward positive). */
const swinging = (angle, size) => kid({ size, arms: [[0.2, 1.5, 0], [0.1, 1.5 * Math.cos(angle), -1.5 * Math.sin(angle)]] })

function measured(view, size) {
  const profile = newProfile()
  const tpose = stepMeter('tpose')
  for (let t = 0; t <= 1300; t += FRAME) tpose.update(through(kid({ size, arms: [[1.4, 0.1, 0], [1.4, -0.1, 0]] }), view), ASPECT, t)
  tpose.apply(profile)
  profile.steps.push('tpose')
  const swing = stepMeter('swing')
  for (let t = 0; t <= 6000; t += FRAME) swing.update(through(swinging(0.7 * Math.sin(t / 300), size), view), ASPECT, t)
  swing.apply(profile)
  profile.steps.push('swing')
  return profile
}

const close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} and ${b}`)

test('the body tests measure the same in any view', () => {
  const a = measured(VIEWS.far, 0.5)
  const b = measured(VIEWS.whole, 0.5)
  for (const key of ['torso', 'head', 'arm', 'swing']) close(a[key], b[key], key)
  for (const key of ['level', 'hang']) for (const side of [0, 1]) close(a[key][side], b[key][side], key)
  assert.notEqual(a.arm, newProfile().arm)
  assert.notEqual(a.swing, newProfile().swing)
})

test('Bowling: after a body test in one view, a swing in another view rolls the same ball', () => {
  const body = measured(VIEWS.far, 0.5)
  const roll = (view, size) => {
    const swing = new SwingDetector()
    swing.configure(body)
    swing.reset()
    for (let t = 0; t < 2500; t += FRAME) {
      const angle = t < 600 ? 0 : t < 1100 ? -0.8 * (t - 600) / 500 : Math.min(0.8, -0.8 + 1.6 * (t - 1100) / 500)
      const shot = swing.update(through(swinging(angle, size), view), ASPECT, 10_000 + t)
      if (shot) return shot
    }
    return null
  }
  const same = roll(VIEWS.far, 0.5)
  assert.ok(same && same.power > 0)
  for (const other of [roll(VIEWS.whole, 0.5), roll(VIEWS.whole, 0.9)]) {
    close(other.power, same.power, 'power')
    close(other.angle, same.angle, 'angle')
  }
})

test('Bow Hero: after a body test in one view, the bow aims and draws the same in another view', () => {
  const body = measured(VIEWS.far, 0.5)
  const shoot = (view, size) => {
    const bow = new BowInput()
    bow.body = body
    bow.reset()
    const seen = []
    for (let t = 0; t < 2400; t += FRAME) {
      // The left arm holds the bow and rises a little; the right hand nocks, then pulls back
      const pull = t < 500 ? 0 : Math.min(1, (t - 500) / 900)
      const lift = t < 500 ? 0.1 : 0.1 - 0.4 * pull
      const right = t < 200 ? [0.2, 1.5, 0] : [-2.2 + 2 * pull, 0.05 - 0.2 * pull, 0]
      bow.update(through(kid({ size, arms: [[1.4, lift, 0], right] }), view), ASPECT, 10_000 + t)
      seen.push([bow.phase, bow.draw, bow.aimX, bow.aimY])
    }
    return seen
  }
  const same = shoot(VIEWS.far, 0.5)
  assert.ok(same.some(([phase, draw]) => phase === 'drawing' && draw > 0.5), 'the bow was drawn')
  for (const other of [shoot(VIEWS.whole, 0.5), shoot(VIEWS.whole, 0.9)]) {
    other.forEach(([phase, draw, aimX, aimY], i) => {
      assert.equal(phase, same[i][0])
      close(draw, same[i][1], 'draw')
      // Before the nock the aim also follows the place of the body in the view; the nock sets it to the target
      if (phase === 'drawing') close(aimX, same[i][2], 'aim across')
      close(aimY, same[i][3], 'aim up')
    })
  }
})

// ---- Quiet moments

/** Whether a game is quiet, and what it says, in each frame of the first `ms` of a round with one kid who stands still. */
function phases(id, ms) {
  const context = {
    ctx: nothing, audio: nothing, body: nothing, cameraAspect: () => ASPECT, level: 1, seated: false, best: () => 0,
    voice: { say: (text) => { lines.push(text) } }
  }
  const lines = []
  const instance = game[id].create(context)
  instance.resize({ width: 1280, height: 800, dpr: 1, safe: { top: 0, right: 0, bottom: 0, left: 0 } })
  instance.reset()
  const out = []
  for (const end = clock + ms; clock < end; clock += FRAME) {
    const person = { id: 1, landmarks: kid(), bounds: { rawCenterX: 0.5 } }
    instance.onPose({ timestamp: clock, people: [person], players: [person, null] }, clock)
    instance.update(FRAME, clock)
    out.push({ quiet: instance.quiet?.() ?? false, line: lines.splice(0).join(' ') })
  }
  return out
}

test('a freeze is quiet from "Freeze!" to its end, the dance is not', () => {
  const round = phases('freeze', 16_000)
  const at = round.findIndex(({ line }) => line.includes('Freeze!'))
  assert.ok(at > 0, 'the music stopped')
  assert.equal(round[at - 2].quiet, false, 'a hint may come in the dance')
  assert.ok(round.slice(at, at + Math.floor(2500 / FRAME)).every(({ quiet }) => quiet))
  assert.ok(round.slice(at).some(({ quiet }) => !quiet), 'the freeze ends')
})

test('a Simon move is quiet from the call on', () => {
  const round = phases('simon', 12_000)
  const at = round.findIndex(({ line }) => /Simon says/.test(line))
  assert.ok(at > 0)
  assert.ok(round.slice(at, at + Math.floor(1500 / FRAME)).every(({ quiet }) => quiet))
  assert.ok(round.slice(at).some(({ quiet }) => !quiet), 'between two moves a hint may come')
})

test('Copy Cat and Shape Wall have quiet poses, and moments where a hint may come', () => {
  for (const id of ['mirror', 'shapewall']) {
    const round = phases(id, 14_000)
    const quiet = round.filter((moment) => moment.quiet).length / round.length
    assert.ok(quiet > 0.4 && quiet < 1, `${id}: quiet ${quiet}`)
  }
})

test('the shell frees the view when a round ends, so "Play again" fits where the kids stand now', () => {
  const shell = readFileSync(join(root, 'src/game/Game.ts'), 'utf8')
  const endRound = shell.slice(shell.indexOf('private endRound('))
  assert.match(endRound.slice(0, endRound.indexOf('\n  }')), /framing\.unlock\(\)/)
})
