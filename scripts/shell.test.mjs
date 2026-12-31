// Tests of the shell (src/game/Game.ts) with synthetic kids in a camera picture: the real start of
// a game from the menu, the wait for friends, the countdown, the view (vision/Framing), the player
// places and the hints, with a stub for the browser, the camera and (mostly) the game. The model
// sees only what is in the view, as with a real camera. Runs in some seconds, no browser:
//
//   node --test scripts/shell.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const modes = join(root, 'src/modes')
const dir = mkdtempSync(join(tmpdir(), 'shell-test-'))
const outfile = join(dir, 'shell.mjs')
buildSync({
  stdin: {
    contents: `export { Game } from './src/game/Game.ts'
      export { Framing } from './src/vision/Framing.ts'
      export { settings } from './src/game/settings.ts'
      export { BowInput } from './src/modes/archery/BowInput.ts'
      export { BeatState } from './src/modes/beatblocks/BeatState.ts'`,
    resolveDir: root,
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  define: { 'import.meta.glob': 'viteFiles', 'import.meta.env': '{"BASE_URL":"/"}' },
  outfile,
  logLevel: 'error'
})

// ---- The browser: a clock, a storage and elements that do nothing

let clock = 1000
Object.defineProperty(performance, 'now', { value: () => clock, configurable: true })
const nothing = new Proxy(function () {}, {
  get: (_target, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'then' ? undefined : key === Symbol.iterator ? function* () {} : nothing),
  set: () => true, apply: () => nothing, construct: () => nothing
})
const INFOS = Object.fromEntries(await Promise.all(readdirSync(modes)
  .filter((id) => existsSync(join(modes, id, 'meta.ts')))
  .map(async (id) => [`./${id}/meta.ts`, (await import(join(modes, id, 'meta.ts'))).meta])))
const stored = new Map()
class Quiet {
  addEventListener() {}
  decode() { return new Promise(() => {}) }
}
Object.assign(globalThis, {
  // import.meta.glob of Vite: the menu cards, and for each a code that no test loads
  viteFiles: (pattern) => (pattern === './*/meta.ts' ? INFOS
    : pattern === './*/index.ts' ? Object.fromEntries(Object.keys(INFOS).map((path) => [path.replace('meta', 'index'), () => {}]))
      : pattern.endsWith('.webp') ? Object.fromEntries(readdirSync(join(root, 'src/assets/sprites')).map((file) => [file, file])) : {}),
  localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) },
  document: { createElement: () => nothing, documentElement: nothing, body: nothing, readyState: 'loading', addEventListener() {}, activeElement: null },
  location: { search: '', href: 'http://localhost/' }, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
  matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, removeEventListener() {},
  requestAnimationFrame: () => 0, cancelAnimationFrame() {}, requestIdleCallback: () => 0, Image: Quiet, Audio: Quiet, screen: {},
  history: { state: null, pushState() {}, replaceState() {}, back() {} }
})
globalThis.window = globalThis

const { BeatState, BowInput, Framing, Game, settings } = await import(outfile)
rmSync(dir, { recursive: true, force: true })

// ---- Kids in the camera picture

const FRAME = 33
/**
 * A standing kid: body middle `x`, `size` 1 fills the picture from the nose (y 0.24) to the feet
 * (0.95). `up` moves the body up in the picture (nearer to a low camera). `see`: changed points.
 */
function kid({ id = 1, x = 0.5, size = 1, up = 0, hands = null, see = {} } = {}, aspect = 4 / 3) {
  const lm = Array.from({ length: 33 }, () => ({ x, y: 0.95 - 0.35 * size - up, z: 0, visibility: 1 }))
  const set = (i, dx, y) => { lm[i] = { x: x + (dx * size) / aspect, y: 0.95 - (0.95 - y) * size - up, z: 0, visibility: 1 } }
  set(0, 0, 0.24)
  for (const side of [-1, 1]) {
    const k = side < 0 ? 0 : 1
    set(11 + k, side * 0.085, 0.35)
    set(13 + k, side * 0.12, 0.47)
    set(15 + k, side * 0.13, 0.58)
    set(23 + k, side * 0.06, 0.6)
    set(25 + k, side * 0.07, 0.78)
    set(27 + k, side * 0.07, 0.94)
  }
  if (hands) for (const i of [15, 16, 17, 18, 19, 20, 21, 22]) lm[i] = { x: hands[i % 2 === 1 ? 0 : 1][0], y: hands[i % 2 === 1 ? 0 : 1][1], z: 0, visibility: 1 }
  for (const [i, point] of Object.entries(see)) Object.assign(lm[i], point)
  return { id, lm }
}

/** Starts a game from the menu as a tap does, with a stub for the game itself (`game`). */
async function start(id, { game = {}, width = 1280, height = 800, aspect = 4 / 3, zoom = null, seated = false } = {}) {
  stored.clear()
  stored.set(`camera-game-tour-${id}`, 'seen')
  if (zoom) stored.set('camera-game-framing', JSON.stringify(zoom))
  settings.set({ seated })
  Object.assign(globalThis, { innerWidth: width, innerHeight: height })
  clock += 60_000
  const shell = new Game()
  const said = []
  const poses = []
  const hint = { textContent: '', classList: { toggle() {}, add() {}, remove() {} }, offsetWidth: 0 }
  let onFrame = null
  const framing = new Framing()
  Object.assign(shell, {
    app: nothing, overlay: nothing, bar: nothing, soundButton: nothing, backButton: nothing, quickButton: nothing, modeTargets: nothing,
    toast: nothing, canvas: nothing, handsFree: nothing, audio: nothing, wake: nothing, sim: true, phase: 'READY', hint,
    voice: { say: (text) => { said.push({ text, at: clock }); return Promise.resolve() }, stop() {}, unlock() {} },
    view: { width, height, dpr: 1, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
    vision: {
      framing, aspect, showOnly: null, layers: { revision: 0, bodyCanvas: nothing, glowCanvas: nothing },
      init: async () => {}, preload() {}, hold() {}, close() {}, open: async (_needs, take) => { onFrame = take }
    }
  })
  const instance = {
    resize() {}, reset() {}, render() {}, update: () => null, ...game,
    onPose(frame, now) {
      poses.push(frame.players.map((p) => p?.id ?? null))
      game.onPose?.(frame, now)
    }
  }
  shell.instances.set(id, Promise.resolve(instance))
  await shell.startGame(id)
  assert.equal(shell.phase, 'PLAYING')
  // The body tests of Bowling and Bow Hero have their own tests (framing.test.mjs)
  shell.needCalibration = false
  for (let i = 0; i < 5; i++) await Promise.resolve()
  const run = {
    shell, framing, said, poses, hint,
    get stage() { return shell.stage },
    /** The camera sees `kids` for `ms`, or until `until` is true; returns how long that took. */
    watch(kids, ms, until = null) {
      const from = clock
      while (clock - from < ms) {
        clock += FRAME
        framing.step(clock)
        const { crop } = framing
        const people = (typeof kids === 'function' ? kids(clock - from) : kids).flatMap(({ id: person, lm }) => {
          const landmarks = lm.map((p) => {
            const [px, py] = [(p.x - crop.x) / crop.w, (p.y - crop.y) / crop.h]
            return { ...p, x: px, y: py, visibility: px < 0 || px > 1 || py < 0 || py > 1 ? Math.min(p.visibility, 0.1) : p.visibility }
          })
          const middle = (landmarks[11].x + landmarks[12].x + landmarks[23].x + landmarks[24].x) / 4
          return middle > 0 && middle < 1 ? [{ id: person, landmarks, bounds: { rawCenterX: middle } }] : []
        })
        onFrame({ timestamp: clock, people })
        shell.gameLoop(clock)
        if (until?.()) return clock - from
      }
      return until ? Infinity : ms
    },
    /** To the first frame of play after "Go!". */
    play(kids) {
      const took = run.watch(kids, 30_000, () => shell.stage === 'countdown')
      assert.ok(took < 30_000, 'the round starts')
      run.watch(kids, 6000, () => shell.stage === 'play')
      run.watch(kids, 800)
      return took
    }
  }
  return run
}

// ---- The start

test('a kid alone starts soon', async () => {
  for (const id of ['goalie', 'freeze', 'slice']) {
    const run = await start(id)
    assert.ok(run.watch([kid()], 10_000, () => run.stage === 'countdown') <= 2600, id)
  }
})

test('a second person who comes and goes cannot hold up the start for more than 6 s', async () => {
  for (const zoom of [null, { zoom: 1, x: 0.5, y: 0.5, auto: false }]) {
    for (const [id, period] of [['goalie', 300], ['goalie', 900], ['freeze', 300], ['freeze', 2500]]) {
      const run = await start(id, { zoom })
      const took = run.watch((t) => [kid({ x: 0.35 }), ...(Math.floor(t / period) % 2 ? [kid({ id: 2 + Math.floor(t / period), x: 0.7 })] : [])],
        15_000, () => run.stage === 'countdown')
      assert.ok(took <= 6100, `${id}, every ${period} ms: ${took} ms`)
    }
  }
})

test('the limit of 6 s also holds when the tracker keeps losing the kid', async () => {
  for (const id of ['goalie', 'slice']) {
    const run = await start(id)
    const took = run.watch((t) => (Math.floor(t / 350) % 2 ? [] : [kid()]), 15_000, () => run.stage === 'countdown')
    assert.ok(took <= 6500, `${id}: ${took} ms`)
  }
})

test('a friend who comes during the wait is in the round, and gets in during the round too', async () => {
  const run = await start('freeze')
  const one = kid({ x: 0.3, size: 0.5 })
  const two = kid({ id: 2, x: 0.85, size: 0.5 })
  run.watch([one], 1500)
  assert.equal(run.stage, 'find')
  run.play([one, two])
  assert.deepEqual(run.poses.at(-1).slice(0, 2), [1, 2])
  run.watch([one, two, kid({ id: 3, x: 0.6, size: 0.5 })], 1000)
  assert.deepEqual(run.poses.at(-1), [1, 2, 3, null])
})

// ---- Who gets a place

test('a small figure in the background is no friend: no wait, no place, and a nearer kid gets in', async () => {
  const run = await start('goalie')
  const near = kid({ x: 0.4 })
  const far = kid({ id: 9, x: 0.8, size: 0.3, up: 0.3 })
  // The figure shows up late and would start the wait again
  assert.ok(run.watch((t) => (t > 1500 ? [near, far] : [near]), 10_000, () => run.stage === 'countdown') <= 2600)
  run.watch([near, far], 4000)
  assert.deepEqual(run.poses.at(-1), [1, null])
  run.watch([near, far, kid({ id: 2, x: 0.7, size: 0.9 })], 1000)
  assert.deepEqual(run.poses.at(-1), [1, 2])
})

test('a figure in the background gets no place while the kid in front is lost for a short time', async () => {
  const run = await start('goalie')
  const front = kid({ x: 0.35 })
  const figure = kid({ id: 9, x: 0.8, size: 0.32, up: 0.3 })
  run.play([front, figure])
  for (const lost of [500, 3500]) {
    run.watch([figure], lost)
    // The tracker may give the kid a new number
    const back = kid({ id: 10 + lost, x: 0.35 })
    run.watch([back, figure], 500)
    assert.deepEqual(run.poses.at(-1), [back.id, null], `lost for ${lost} ms`)
  }
  run.watch([kid({ id: 3510, x: 0.35 }), figure, kid({ id: 2, x: 0.7, size: 0.9 })], 500)
  assert.deepEqual(run.poses.at(-1), [3510, 2])
})

test('a figure that got a place while the kid was long away gives it to a nearer kid', async () => {
  const run = await start('goalie')
  const figure = kid({ id: 9, x: 0.8, size: 0.32, up: 0.3 })
  run.play([kid({ x: 0.35 }), figure])
  run.watch([figure], 14_000)
  assert.ok(run.poses.at(-1).includes(9), 'nobody else is there')
  run.watch([kid({ id: 2, x: 0.35 }), figure, kid({ id: 3, x: 0.7, size: 0.9 })], 500)
  assert.deepEqual([...run.poses.at(-1)].sort(), [2, 3])
  // A kid who only walked back keeps the place
  const walked = await start('goalie')
  walked.play([kid({ x: 0.3 }), kid({ id: 2, x: 0.7 })])
  walked.watch([kid({ x: 0.3 }), kid({ id: 2, x: 0.7, size: 0.35 }), kid({ id: 3, x: 0.5 })], 1000)
  assert.deepEqual(walked.poses.at(-1), [1, 2])
})

test('a 3-year-old beside an adult at the same distance is a player', async () => {
  // 0.96 m beside 1.80 m; the torso of a small child is a bit longer for the height
  const adult = kid({ x: 0.3 })
  const child = kid({ id: 2, x: 0.6, size: 0.53 })
  const run = await start('goalie')
  run.play([adult, child])
  assert.deepEqual(run.poses.at(-1), [1, 2])
  // Also when the child comes in the round, and in a game for exactly two
  const later = await start('goalie')
  later.play([adult])
  later.watch([adult, child], 1000)
  assert.deepEqual(later.poses.at(-1), [1, 2])
  const duel = await start('duel')
  duel.play([adult, child])
  assert.deepEqual(duel.poses.at(-1), [1, 2])
})

test('a game for exactly two starts with a second kid who stands far back', async () => {
  const run = await start('duel')
  run.play([kid({ x: 0.3 }), kid({ id: 2, x: 0.7, size: 0.35 })])
  assert.deepEqual(run.poses.at(-1), [1, 2])
})

// ---- The view

const CAMERA_GAMES = Object.values(INFOS).filter((info) => info.needs !== 'hands')

test('from the countdown to the end of the round the view stands still, in every game', async () => {
  for (const info of CAMERA_GAMES) {
    let result = null
    const run = await start(info.id, { game: { update: () => result } })
    // Everybody whom the round needs, side by side
    const kids = (size) => Array.from({ length: info.players }, (_, i) => kid({ id: i + 1, x: info.players === 1 ? 0.5 : 0.4 + 0.2 * i, size }))
    assert.ok(run.watch(kids(0.35), 10_000, () => run.stage === 'countdown') < 10_000, info.id)
    const at = { ...run.framing.crop }
    let countdowns = 0
    let before = 'countdown'
    const still = () => {
      assert.deepEqual({ ...run.framing.crop }, at, info.id)
      if (run.stage === 'countdown' && before !== 'countdown') countdowns++
      before = run.stage
      return false
    }
    run.watch(kids(0.35), 4000, still)
    // Closer with the head past the top of the view, out of the camera picture, away, and back
    run.watch(kids(0.95), 6000, still)
    run.watch([], 4000, still)
    run.watch(kids(0.95), 4000, still)
    assert.equal(countdowns, 0, `${info.id}: no new 3-2-1`)
    // The countdown after a pause by a person
    run.shell.startCountdown(clock)
    run.watch(kids(0.95), 4000, still)
    result = { score: 1, detail: '', rating: 1 }
    run.watch(kids(0.95), FRAME * 2)
    assert.equal(run.stage, 'over', info.id)
  }
})

/** The size at which the head just left the top of the view, with the shoulders still in it. */
const headJustOut = ({ framing: { crop } }) => (0.95 - crop.y) / 0.67

test('Bow Hero: a kid who holds a full draw and comes closer shoots only at the release', async () => {
  const bow = new BowInput()
  const run = await start('archery', { game: { onPose: ({ players: [person] }, now) => { if (person) bow.update(person.landmarks, 4 / 3, now) } } })
  /** The left arm holds the bow; the right hand is `pull` (0-1) of the way from the bow to the cheek. */
  const archer = (size, pull, drop = 0) => {
    const at = (dx, y) => [0.5 + (dx * size) / (4 / 3), 0.95 - (0.95 - y) * size]
    return kid({ size, hands: [at(-0.32, 0.35), at(-0.29 + 0.31 * pull, 0.35 - 0.03 * pull + drop)] })
  }
  run.play([archer(0.35, 0)])
  assert.ok(run.framing.view.zoom > 1.2)
  run.watch((t) => [archer(0.35, Math.min(1, t / 900))], 2000)
  assert.equal(bow.phase, 'drawing')
  assert.ok(bow.letGo, 'the draw is full')
  let shots = 0
  const count = () => {
    if (bow.shot > 0) shots++
    bow.shot = 0
    return false
  }
  const near = headJustOut(run)
  run.watch((t) => [archer(0.35 + (near - 0.35) * Math.min(1, t / 1500), 1)], 9000, count)
  assert.equal(shots, 0)
  assert.equal(bow.phase, 'drawing')
  // Back in the view, the kid draws again, and a real release shoots
  run.watch((t) => [archer(near + (0.35 - near) * Math.min(1, t / 1500), 1)], 3000, count)
  run.watch([archer(0.35, 0)], 1000, count)
  run.watch((t) => [archer(0.35, Math.min(1, t / 900))], 2000, count)
  assert.equal(shots, 0)
  run.watch((t) => [archer(0.35, 1, Math.min(0.3, t / 400))], 600, count)
  assert.equal(shots, 1)
})

test('Beat Blocks: hands that hold still cut nothing while the kid comes closer', async () => {
  // The moment on the beat and the place of the hands differ from round to round
  for (const wait of [0, 700, 1400, 2100]) {
    for (const [x, y] of [[0.1, 0.7], [0.1, 0.8], [0.15, 0.75], [0.05, 0.85]]) {
      let cuts = 0
      const beat = new BeatState({ cut() { cuts++ }, miss() {}, wrongHand() { cuts++ }, wrongWay() { cuts++ }, part() {}, beat() {} }, 500, 0)
      beat.resize(1280, 800)
      beat.reset(1)
      const run = await start('beatblocks', {
        game: {
          onPose: ({ players: [person] }, now) => beat.setPlayer(person, 4 / 3, now),
          update: (dt, now) => { beat.update(dt, now); return null },
          render: (now) => beat.track(now)
        }
      })
      const hands = [[0.5 - x, y], [0.5 + x, y]]
      run.play([kid({ size: 0.35, hands })])
      assert.ok(run.framing.view.zoom > 1.2)
      run.watch([kid({ size: 0.35, hands })], 6000 + wait)
      run.watch([kid({ size: headJustOut(run), hands })], 12_000)
      assert.equal(cuts, 0, `hands at ${x}, ${y} after ${wait} ms`)
    }
  }
})

test('games without zoom play at exactly 1x, also after a game with zoom', async () => {
  const flat = CAMERA_GAMES.filter((info) => (info.maxPeople ?? info.players) > info.players || info.body === 'jump')
  assert.ok(flat.length > 10)
  for (const { id, players } of flat) {
    const run = await start(id, { zoom: { zoom: 1.7, x: 0.45, y: 0.6, auto: true } })
    run.watch(Array.from({ length: players }, (_, i) => kid({ id: i + 1, x: players === 1 ? 0.5 : 0.35 + 0.3 * i, size: 0.5 })), 10_000, () => run.stage === 'countdown')
    assert.equal(run.stage, 'countdown', id)
    assert.deepEqual({ ...run.framing.crop }, { x: 0, y: 0, w: 1, h: 1 }, id)
  }
})

test('"Play again" fits where the kid stands now', async () => {
  let result = null
  const run = await start('slice', { game: { update: () => result } })
  run.play([kid({ size: 0.35 })])
  result = { score: 1, detail: '', rating: 1 }
  const near = kid({ size: 0.95 })
  run.watch([near], 3000)
  assert.equal(run.stage, 'over')
  result = null
  run.shell.restartGame()
  run.play([near])
  const { crop } = run.framing
  assert.ok((near.lm[0].y - crop.y) / crop.h > 0.05, 'the head shows')
})

// ---- The hints

/** The words and the arrows that a round showed while the camera saw `kids`. */
function shown(run, kids, ms = 9000) {
  const words = new Set()
  let arrows = 0
  run.watch(kids, ms, () => {
    if (run.stage === 'play' && run.hint.textContent) words.add(run.hint.textContent)
    if (run.shell.edge && !run.shell.edge.first) arrows++
    return false
  })
  return { words: [...words], arrows }
}

test('no hint for a kid who shows on the screen or is in the camera picture', async () => {
  const cases = [
    // The screen cuts the top of a 4:3 picture on a phone held sideways; the nose is in the picture
    ['windowwipe', { width: 844, height: 390 }, kid({ up: 0.12 }), kid({ up: 0.12 })],
    ['playroom', { width: 844, height: 390 }, kid(), kid({ size: 1.15 })],
    // A phone held upright, the kid at the left of the camera picture and in the middle of the zoomed screen
    ['slice', { width: 390, height: 844 }, kid({ x: 0.27, size: 0.45 }), kid({ x: 0.27, size: 0.45 })],
    ['slice', {}, kid({ x: 0.2, size: 0.45 }), kid({ x: 0.2, size: 0.5 })],
    ['goalie', {}, kid({ size: 0.5 }), kid({ size: 1.1 })],
    // Small, but in the picture, in a game that keeps the whole picture for a friend
    ['windowwipe', {}, kid({ size: 0.45 }), kid({ size: 0.45 })]
  ]
  for (const [id, screen, first, then] of cases) {
    const run = await start(id, screen)
    run.play([first])
    assert.deepEqual(shown(run, [then]), { words: [], arrows: 0 }, `${id} ${JSON.stringify(screen)}`)
  }
})

test('a head that left the screen of a zoomed view gets one hint with words, then the arrow', async () => {
  for (const [id, screen] of [['slice', {}], ['archery', {}], ['duel-solo', { width: 844, height: 390, aspect: 16 / 9 }]]) {
    const run = await start(id, screen)
    const far = kid({ size: 0.35 }, screen.aspect)
    const near = kid({ size: 0.95 }, screen.aspect)
    run.play([far])
    assert.ok(run.framing.view.zoom > 1.2, id)
    // A jump, or a moment too close, is no reason
    assert.deepEqual(shown(run, [near], 1300), { words: [], arrows: 0 }, id)
    assert.deepEqual(shown(run, [far], 5000), { words: [], arrows: 0 }, id)
    const { words, arrows } = shown(run, [near])
    assert.deepEqual(words, ['Step back'], id)
    assert.ok(arrows > 0, id)
    // The head is back on the screen: nothing more
    run.watch([far], 100)
    assert.deepEqual(shown(run, [far]), { words: [], arrows: 0 }, id)
  }
})

test('a kid who is out of the camera picture gets help, first with words, then with an arrow', async () => {
  // The head out of the top: sure, or a weak guess with the shoulders at the edge
  for (const visibility of [0.9, 0.2]) {
    const run = await start('goalie')
    run.play([kid()])
    const near = kid({ size: 1.4, see: { 0: { visibility } } })
    if (visibility > 0.5) near.lm[0].visibility = visibility
    const { words, arrows } = shown(run, [near])
    assert.deepEqual(words, ['Step back'], `visibility ${visibility}`)
    assert.ok(arrows > 0)
  }
  const side = await start('goalie')
  side.play([kid()])
  assert.deepEqual(shown(side, [kid({ x: 0.04 })]).words, ['Step right'])
})

test('later hints draw a sign for each hint, also in a game with a view of its own', async () => {
  const run = await start('goalie')
  const drawn = []
  run.shell.canvas = {
    getContext: () => new Proxy({}, { get: (_t, key) => (key === 'measureText' ? () => ({ width: 1 }) : (...args) => { drawn.push([key, ...args]) }), set: () => true })
  }
  run.play([kid()])
  const reach = kid({ hands: [[0.3, -0.2], [0.7, -0.2]], see: { 15: { visibility: 0.2 }, 16: { visibility: 0.2 } } })
  assert.deepEqual(shown(run, [reach], 4000).words, ['Hands in the picture'])
  run.watch([reach], 8000, () => run.shell.edge && !run.shell.edge.first)
  drawn.length = 0
  run.watch([reach], 100)
  assert.ok(drawn.some(([key]) => key === 'fill' || key === 'fillText'), 'the later hint shows')
})

test('a hint leaves the screen on the frame on which a freeze starts, and no line starts there', async () => {
  let quiet = false
  // The phase changes in update(), after the last pose
  const run = await start('duel-solo', { game: { quiet: () => quiet } })
  run.play([kid()])
  const side = [kid({ x: 0.04 })]
  assert.ok(run.watch(side, 5000, () => run.hint.textContent !== '') < 5000)
  quiet = true
  clock += 8
  run.shell.gameLoop(clock)
  assert.equal(run.hint.textContent, '')
  // The hint is due on the very frame of the freeze
  const due = await start('duel-solo', { game: { quiet: () => quiet } })
  quiet = false
  due.play([kid()])
  due.said.length = 0
  let was = false
  due.shell.game.update = () => {
    if (due.shell.edge) was = quiet = true
    return null
  }
  due.watch(side, 5000, () => was)
  assert.ok(was)
  assert.equal(due.hint.textContent, '')
  assert.deepEqual(due.said, [])
})

test('"Move apart" is for the two kids who stand there now', async () => {
  const run = await start('freeze')
  const at = (id, x) => kid({ id, x, size: 0.6 })
  run.play([at(1, 0.2), at(2, 0.4), at(3, 0.6), at(4, 0.85)])
  assert.ok(run.watch([at(1, 0.34), at(2, 0.4), at(3, 0.6), at(4, 0.85)], 5000, () => /Move apart/.test(run.hint.textContent)) < 5000)
  assert.match(run.hint.textContent, /Blue \+ ▲ Pink/)
  // Pink leaves, and Green stands beside Blue
  run.watch([at(1, 0.34), at(3, 0.4), at(4, 0.85)], 400)
  assert.doesNotMatch(run.hint.textContent, /Pink/)
})

// ---- The find screen

test('seated play needs no feet on the find outline', async () => {
  // The strokes of the outline, with the ankles under the table
  const feetGreen = async (seated) => {
    const run = await start('simon', { seated })
    const green = new Set()
    const ctx = new Proxy({ strokeStyle: '' }, {
      get: (target, key) => (key === 'moveTo' || key === 'lineTo' ? (_x, y) => { target.low = Math.max(target.low ?? 0, y) }
        : key === 'beginPath' ? () => { target.low = 0 }
          : key === 'stroke' ? () => { if (target.strokeStyle === '#3DDC97') green.add(Math.round(target.low)) } : () => nothing),
      set: (target, key, value) => { target[key] = value; return true }
    })
    run.shell.canvas = { getContext: () => ctx }
    run.watch([kid({ see: { 27: { visibility: 0.1 }, 28: { visibility: 0.1 } } })], 500)
    return Math.max(...green) > 600
  }
  assert.equal(await feetGreen(true), true)
  assert.equal(await feetGreen(false), false)
})

test('the find voice says what the text says, or nothing', async () => {
  for (const id of ['freeze', 'goalie', 'slice']) {
    const run = await start(id)
    run.said.length = 0
    run.watch([], 2000)
    const text = run.hint.textContent
    assert.match(text, /Stand where I can see you/)
    // The recordings of this line spoke of hands, and invited no friends
    assert.deepEqual(run.said, [], id)
    run.watch([], 2000)
    assert.ok(run.said.every((line) => line.text === run.hint.textContent), id)
  }
})
