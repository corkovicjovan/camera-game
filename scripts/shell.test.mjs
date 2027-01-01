// Tests of the shell (src/game/Game.ts) with synthetic kids in a camera picture: the real start of
// a game from the menu, the wait for friends, the countdown, the view (vision/Framing), the player
// places and the hints, with a stub for the browser, the camera and (mostly) the game. The model
// sees only what is in the view, as with a real camera. Runs in some seconds, no browser:
//
//   node --test scripts/shell.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const modes = join(root, 'src/modes')
const ids = readdirSync(modes).filter((id) => existsSync(join(modes, id, 'meta.ts')))
const dir = mkdtempSync(join(tmpdir(), 'shell-test-'))
const outfile = join(dir, 'shell.mjs')
buildSync({
  stdin: {
    contents: `export { Game } from './src/game/Game.ts'
      export { Framing } from './src/vision/Framing.ts'
      export { settings } from './src/game/settings.ts'
      export { BowInput } from './src/modes/archery/BowInput.ts'
      export { BeatState } from './src/modes/beatblocks/BeatState.ts'
      export { playClock } from './src/game/playClock.ts'
      export { DuelState } from './src/modes/duel/DuelState.ts'
      export { VolleyState } from './src/modes/volley/VolleyState.ts'
      export { RaceState } from './src/modes/race/RaceState.ts'
      export { FreezeState } from './src/modes/freeze/FreezeState.ts'
      export { SimonState } from './src/modes/simon/SimonState.ts'
      export { SliceState } from './src/modes/slice/SliceState.ts'
      ${ids.map((id, i) => `import { mode as mode${i} } from './src/modes/${id}/index.ts'`).join('\n')}
      export const CODE = { ${ids.map((id, i) => `'${id}': mode${i}`).join(', ')} }`,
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
  get: (_target, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'then' ? undefined : key === Symbol.iterator ? () => Array(8).fill(nothing).values() : nothing),
  set: () => true, apply: () => nothing, construct: () => nothing
})
const INFOS = Object.fromEntries(await Promise.all(ids.map(async (id) => [`./${id}/meta.ts`, (await import(join(modes, id, 'meta.ts'))).meta])))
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
// A test can choose the numbers that the games throw (a game may keep Math.random from its start)
let random = Math.random
Math.random = () => random()

const { BeatState, BowInput, CODE, DuelState, FreezeState, Framing, Game, playClock, RaceState, settings, SimonState, SliceState, VolleyState } = await import(outfile)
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

const ELBOWS_UP = { 13: { y: 0.23 }, 14: { y: 0.23 } }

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
  const music = []
  const hint = { textContent: '', classList: { toggle() {}, add() {}, remove() {} }, offsetWidth: 0 }
  let onFrame = null
  const framing = new Framing()
  Object.assign(shell, {
    app: nothing, overlay: nothing, bar: nothing, soundButton: nothing, backButton: nothing, quickButton: nothing, modeTargets: nothing,
    toast: nothing, canvas: nothing, handsFree: nothing, wake: nothing, sim: true,
    audio: new Proxy({}, { get: (_t, key) => (/Music$/.test(key) ? () => { music.push(key) } : nothing) }), phase: 'READY', hint,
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
    shell, framing, said, poses, hint, music,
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
        run.frame = { timestamp: clock, people }
        onFrame(run.frame)
        shell.gameLoop(clock)
        if (until?.()) return clock - from
      }
      return until ? Infinity : ms
    },
    /** The camera sees `hands` (an x and a score each) for `ms`, in a hands-only game. */
    watchHands(hands, ms, until = null) {
      const from = clock
      while (clock - from < ms) {
        clock += FRAME
        onFrame({
          timestamp: clock, people: [],
          hands: hands.map(([x, score = 1], id) => ({
            id, score, handedness: 'Right', gesture: 'None', landmarks: Array.from({ length: 21 }, () => ({ x, y: 0.6, z: 0, visibility: 1 }))
          }))
        })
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

test('a small figure in the background does not make the wait longer', async () => {
  const near = kid({ x: 0.4 })
  for (const id of ['goalie', 'freeze']) {
    const run = await start(id)
    const far = kid({ id: 9, x: 0.8, size: 0.3, up: 0.3 })
    assert.ok(run.watch((t) => (t > 1500 ? [near, far] : [near]), 10_000, () => run.stage === 'countdown') <= 2600, id)
  }
  // A 3-year-old who comes to an adult at the same distance is a friend
  const run = await start('freeze')
  const child = kid({ id: 2, x: 0.7, size: 0.53 })
  const took = run.watch((t) => (t > 1500 ? [near, child] : [near]), 10_000, () => run.stage === 'countdown')
  assert.ok(took >= 3500 && took <= 4500, `${took} ms`)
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
    // A pause by a person, with its countdown
    run.shell.freeze()
    run.watch(kids(0.95), 1000, still)
    run.shell.resumeGame()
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

// ---- Kids who leave

/** A game that notes its time: each update and render with `now`. */
function clockGame(more = {}) {
  const log = { updates: 0, now: NaN, drawn: NaN }
  return {
    log,
    game: {
      update(_dt, now) { log.updates++; log.now = now; return null },
      render(now) { log.drawn = now },
      ...more
    }
  }
}
const pair = (size = 0.8) => [kid({ x: 0.3, size }), kid({ id: 2, x: 0.7, size })]

test('nobody in view: the round stands still in every game, and goes on from the same place', async () => {
  for (const info of CAMERA_GAMES) {
    const { log, game } = clockGame()
    const run = await start(info.id, { game })
    const kids = info.players === 2 ? pair() : [kid()]
    run.play(kids)
    assert.deepEqual(run.music.filter((call) => call === 'startMusic').length, 1, info.id)
    assert.ok(run.watch([], 5000, () => run.stage === 'away') <= 1600, info.id)
    const { updates, now } = log
    run.watch([], 20_000)
    assert.equal(log.updates, updates, `${info.id}: no update`)
    assert.ok(Math.abs(log.drawn - now) <= FRAME, `${info.id}: the picture stands still`)
    assert.match(run.hint.textContent, /Come back/, info.id)
    assert.equal(run.music.at(-1), 'pauseMusic', info.id)
    const back = run.watch(kids, 5000, () => run.stage === 'play')
    assert.ok(back >= 900 && back <= 1300, `${info.id}: ${back} ms`)
    assert.equal(run.music.at(-1), 'resumeMusic', info.id)
    assert.ok(log.now - now <= FRAME * 3, `${info.id}: ${log.now - now} ms of the round are lost`)
    assert.equal(run.said.at(-1).text, 'Go!', info.id)
  }
})

test('"Ready" shows before the round goes on, and a kid who leaves again gets no "Go!"', async () => {
  const run = await start('slice')
  run.play([kid()])
  run.watch([], 3000)
  run.said.length = 0
  run.watch([kid()], 300)
  assert.equal(run.stage, 'ready')
  assert.match(run.hint.textContent, /Ready/)
  run.watch([], 4000)
  assert.equal(run.stage, 'away')
  assert.ok(!run.said.some(({ text }) => text === 'Go!'))
})

test('a kid who is there does not stop the round: a gap, a jump, a duck, sitting, turning around', async () => {
  const moves = {
    'a gap of 0.5 s': (t) => (t % 1500 < 500 ? [] : [kid()]),
    'a gap of 1.4 s': (t) => (t < 1400 ? [] : [kid()]),
    jumps: (t) => [kid({ up: 0.15 * Math.abs(Math.sin(t / 200)) })],
    ducks: () => [kid({ see: { 0: { y: 0.6 }, 11: { y: 0.68 }, 12: { y: 0.68 }, 23: { y: 0.8 }, 24: { y: 0.8 } } })],
    sits: () => [kid({ size: 0.6, see: { 25: { visibility: 0.1 }, 26: { visibility: 0.1 }, 27: { visibility: 0.1 }, 28: { visibility: 0.1 } } })],
    'turns around': () => {
      const { id, lm } = kid()
      for (const [a, b] of [[11, 12], [13, 14], [15, 16], [23, 24]]) [lm[a], lm[b]] = [lm[b], lm[a]]
      for (let i = 0; i <= 10; i++) lm[i].visibility = 0.05
      return [{ id, lm }]
    }
  }
  for (const [name, kids] of Object.entries(moves)) {
    for (const id of ['slice', 'freeze', 'race-solo']) {
      const run = await start(id)
      run.play([kid()])
      assert.equal(run.watch(kids, 6000, () => run.stage !== 'play'), Infinity, `${id}: ${name}`)
    }
  }
})

test('one of two leaves: the other one plays on, and only the missing kid is called', async () => {
  for (const id of ['duel', 'volley', 'race']) {
    const { log, game } = clockGame({ playsOn: () => [0, 1] })
    const run = await start(id, { game })
    const [blue, pink] = pair()
    run.play([blue, pink])
    run.said.length = 0
    const { updates } = log
    run.watch([blue], 9000)
    assert.equal(run.stage, 'play', id)
    assert.ok(log.updates > updates + 200, id)
    assert.deepEqual(run.poses.at(-1), [1, null], id)
    assert.match(run.hint.textContent, /Pink: Come back/, id)
    assert.ok(run.said.length > 0 && run.said.every(({ text }) => text === 'Where is Pink?'), id)
    // Back: a short stop for both, then "Go!"
    assert.ok(run.watch([blue, pink], 2000, () => run.stage === 'ready') <= 100, id)
    run.watch([blue, pink], 200)
    assert.deepEqual(run.frame.players.map((p) => p.id), [1, 2], `${id}: the pictures know who is who in "Ready"`)
    const took = run.watch([blue, pink], 5000, () => run.stage === 'play')
    assert.ok(took >= 700 && took <= 1100, `${id}: ${took} ms`)
    assert.equal(run.said.at(-1).text, 'Go!', id)
    // A short gap calls nobody and needs no cue
    run.watch([blue, pink], 1000)
    run.said.length = 0
    run.watch([pink], 1000)
    assert.equal(run.watch([blue, pink], 3000, () => run.stage !== 'play'), Infinity, id)
    assert.deepEqual(run.said, [], id)
  }
})

test('all kids gone in 3-2-1: no "Go!"; back in view, it counts again', async () => {
  for (const id of ['slice', 'duel', 'freeze']) {
    const { log, game } = clockGame()
    const run = await start(id, { game })
    const kids = id === 'duel' ? pair() : [kid()]
    run.watch(kids, 10_000, () => run.stage === 'countdown')
    run.watch(kids, 1500)
    run.watch([], 6000)
    assert.equal(run.stage, 'away', id)
    assert.ok(!run.said.some(({ text }) => text === 'Go!'), id)
    assert.equal(log.updates, 0, id)
    run.said.length = 0
    run.watch(kids, 6000, () => run.stage === 'play')
    assert.deepEqual(run.said.map(({ text }) => text), ['Three', 'Two', 'One', 'Go!'], id)
    assert.ok(run.music.includes('startMusic'), id)
  }
})

test('Rock Paper Scissors Duel starts with one hand on each side, seen now', async () => {
  const starts = async (id, hands) => {
    const run = await start(id)
    return run.watchHands(hands, 3000, () => run.stage === 'countdown') < 3000
  }
  assert.equal(await starts('rps-duo', [[0.3]]), false, 'one hand')
  assert.equal(await starts('rps-duo', [[0.2], [0.4]]), false, 'two hands on one side')
  assert.equal(await starts('rps-duo', [[0.3], [0.7, 0]]), false, 'the model lost the second hand')
  assert.equal(await starts('rps-duo', [[0.3], [0.7]]), true)
  assert.equal(await starts('rps', [[0.3]]), true, 'alone, one hand is enough')
  assert.equal(await starts('puppets', [[0.7]]), true)
})

// ---- One clock that stops in a pause

test('a pause takes no time from the round and brings no old position into it', async () => {
  const { log, game } = clockGame()
  const run = await start('slice', { game })
  run.play([kid()])
  for (const wait of [500, 60_000]) {
    const { now } = log
    const poses = run.poses.length
    run.shell.freeze()
    run.watch([kid()], wait)
    run.shell.resumeGame()
    run.watch([kid()], 2300)
    assert.equal(run.stage, 'countdown')
    assert.equal(run.poses.length, poses, 'no pose while the round stands still')
    run.watch([kid()], 5000, () => run.stage === 'play')
    assert.ok(log.now - now <= FRAME * 3, `${log.now - now} ms`)
  }
  assert.deepEqual(run.music.filter((call) => call !== 'stopMusic'), ['startMusic', 'pauseMusic', 'resumeMusic', 'pauseMusic', 'resumeMusic'])
})

test('the games read only the clock of the round', () => {
  const files = readdirSync(modes, { recursive: true }).filter((file) => file.endsWith('.ts'))
  assert.ok(files.length > 100)
  for (const file of files) {
    const code = readFileSync(join(modes, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
    assert.doesNotMatch(code, /performance\.now\(\)|Date\.now\(\)/, file)
  }
})

const silent = new Proxy({}, { get: () => () => {} })

test('Freeze Dance and Simon Says: a pause in a turn does not end the turn', async () => {
  for (const [id, make, phase] of [['freeze', () => new FreezeState(silent), 'freeze'], ['simon', () => new SimonState(silent), 'move']]) {
    const state = make()
    state.reset(1, false)
    const run = await start(id, {
      game: {
        onPose: (frame, now) => state.onPose(frame, now, 4 / 3), update: (dt, now) => { state.update(dt, now); return null }
      }
    })
    run.play([kid()])
    assert.ok(run.watch([kid()], 20_000, () => state.phase === phase) < 20_000)
    run.watch([kid()], 300)
    const { round } = state
    const left = state.phaseEnd - playClock.now(clock)
    run.shell.freeze()
    run.watch([kid()], 30_000)
    run.shell.resumeGame()
    // Another place, closer to the camera: no move of the kid
    const back = [kid({ x: 0.7, size: 1.1 })]
    run.watch(back, 5000, () => run.stage === 'play')
    assert.equal(state.phase, phase, id)
    assert.ok(Math.abs(state.phaseEnd - playClock.now(clock) - left) < FRAME * 3, `${id}: the time that was left`)
    run.watch(back, 600)
    assert.equal(state.round, round, id)
    assert.ok(state.players.every((p) => p.lives === 3 && !p.caught && (p.mark ?? 'none') === 'none'), `${id}: no heart lost`)
  }
})

test('Simon Says: a move held for 495 of 600 ms counts after a pause, also at a new place', async () => {
  for (const [move, pose] of [['hands-up', { hands: [[0.42, 0.1], [0.58, 0.1]], see: ELBOWS_UP }], ['step-left', { x: 0.35 }]]) {
    for (const shift of [0, 0.15]) {
      const state = new SimonState(silent)
      state.reset(1, false)
      const run = await start('simon', {
        game: { onPose: (frame, now) => state.onPose(frame, now, 4 / 3), update: (dt, now) => { state.update(dt, now); return null } }
      })
      run.play([kid()])
      run.watch([kid()], 20_000, () => state.phase === 'move')
      Object.assign(state, { move, simon: true })
      run.watch([kid()], 200)
      const need = move === 'hands-up' ? 495 : 230
      run.watch([kid(pose)], 2000, () => state.players[0].held >= need - 20)
      const { held } = state.players[0]
      assert.ok(held > 0 && state.players[0].mark === 'none')
      const there = [kid({ ...pose, x: (pose.x ?? 0.5) + shift, hands: pose.hands?.map(([x, y]) => [x + shift, y]) })]
      run.shell.freeze()
      run.watch(there, 1000)
      run.shell.resumeGame()
      run.watch(there, 5000, () => run.stage === 'play')
      assert.ok(state.players[0].held >= held && state.players[0].held <= held + 2 * FRAME, `${move}: ${state.players[0].held} of ${held}`)
      assert.ok(run.watch(there, 1000, () => state.players[0].mark === 'right') <= 200, move)
      assert.equal(state.players[0].lives, 3)
    }
    // Standing all the time, but somewhere else after the pause: no step
    const state = new SimonState(silent)
    state.reset(1, false)
    const run = await start('simon', {
      game: { onPose: (frame, now) => state.onPose(frame, now, 4 / 3), update: (dt, now) => { state.update(dt, now); return null } }
    })
    run.play([kid()])
    run.watch([kid()], 20_000, () => state.phase === 'move')
    Object.assign(state, { move: 'step-left', simon: false })
    run.watch([kid()], 200)
    pause(run, [kid({ x: 0.3, size: 0.9 })])
    run.watch([kid({ x: 0.3, size: 0.9 })], 600)
    assert.equal(state.players[0].mark, 'none')
  }
})

test('Bow Hero: a pause keeps the drawn arrow, and arms that went down in it shoot nothing', async () => {
  const at = (dx, y) => [0.5 + dx / (4 / 3), y]
  const archer = (pull, drop = 0) => [kid({ hands: [at(-0.32, 0.35), at(-0.29 + 0.31 * pull, 0.35 - 0.03 * pull + drop)] })]
  for (const [after, shots] of [[archer(1), 1], [archer(1, 0.4), 0], [[kid()], 0]]) {
    const bow = new BowInput()
    let shot = 0
    const run = await start('archery', {
      game: {
        onPose: ({ players: [person] }, now) => { bow.update(person.landmarks, 4 / 3, now) },
        update: () => { if (bow.shot > 0) shot++; bow.shot = 0; return null }
      }
    })
    run.play(archer(0))
    run.watch((t) => archer(Math.min(1, t / 900)), 1600)
    assert.ok(bow.letGo && bow.phase === 'drawing')
    pause(run, after)
    if (shots > 0) assert.ok(bow.phase === 'drawing' && bow.draw >= 0.8, 'the arrow is still drawn')
    run.watch(after, 1000)
    assert.equal(shot, 0)
    if (shots > 0) run.watch((t) => archer(1, Math.min(0.3, t / 400)), 600)
    assert.equal(shot, shots)
  }
})

test('Super Slice: a hand at a new place after a stop cuts nothing on the way', async () => {
  const slice = new SliceState({ sounds: silent, shake() {} })
  slice.resize(1280, 800)
  slice.reset(1)
  let cuts = 0
  const run = await start('slice', {
    game: {
      onPose: ({ players: [person] }, now) => { slice.setAspect(4 / 3); slice.setHands(person.landmarks, now) },
      update: (_dt, now) => { slice.stepBlades(now); if (slice.blades.some((blade) => blade.cut)) cuts++; return null }
    }
  })
  const at = (x) => [kid({ hands: [[x, 0.3], [x + 0.1, 0.3]] })]
  run.play(at(0.1))
  for (const stop of [() => run.watch([], 3000), () => { run.shell.freeze(); run.shell.resumeGame() }]) {
    cuts = 0
    stop()
    run.watch(at(0.8), 6000, () => run.stage === 'play')
    run.watch(at(0.8), 1000)
    assert.equal(cuts, 0)
    run.watch(at(0.1), 1000)
  }
})

// ---- Balloon Battle, Beach Volley and Sprint Race with one kid away

/** Feeds a 2-player state: `kids` for `ms`; returns nothing. */
function feed(state, kids, ms, each = () => {}) {
  for (const end = clock + ms; clock < end;) {
    clock += FRAME
    const people = [1, 2].map((id) => {
      const found = kids(clock).find((k) => k.id === id)
      return found ? { id, landmarks: found.lm, bounds: {} } : null
    })
    if (state instanceof RaceState) state.setPeople(people, clock)
    else state.setPeople(people, 4 / 3, clock)
    state.trackHands?.(clock)
    state.update(FRAME, clock)
    each()
  }
}
/** Blue sweeps both hands over the left half. */
const busy = (now) => kid({ x: 0.25, hands: [[0.12 + 0.1 * Math.sin(now / 150), 0.5], [0.35 + 0.1 * Math.cos(now / 170), 0.5]] })
const still = (now) => kid({ id: 2, x: 0.75 + 0 * now })

test('Balloon Battle: one kid pops on without score and clock, and both start again with an empty sky', () => {
  playClock.reset()
  const pops = []
  const duel = new DuelState({ pop: (player, _b, points) => pops.push([player, points]), spiky() {}, freeze() {}, tick() {}, finalStretch() {} })
  duel.resize(1280, 800)
  duel.reset(1)
  feed(duel, (now) => [busy(now), still(now)], 5000)
  feed(duel, (now) => [busy(now)], 2500)
  const { clock: time } = duel
  const { score } = duel.players[0]
  pops.length = 0
  // A freeze from before must not stop the kid who is alone
  duel.players[0].frozenUntil = time + 3000
  feed(duel, (now) => [busy(now)], 15_000)
  assert.ok(pops.length >= 5, `${pops.length} balloons popped`)
  assert.ok(pops.every(([player, points]) => player === 0 && points === 0))
  assert.equal(duel.players[0].score, score)
  assert.ok(duel.clock - time < 50)
  assert.ok(!duel.isPresent(1, clock) && duel.players[0].presence === 1)
  assert.ok(!duel.isFrozen(0), 'no frozen side with a countdown that stands still')
  // Alone, the kid may stand in the middle or on the other side
  pops.length = 0
  feed(duel, (now) => [{ ...busy(now), lm: busy(now).lm.map((p, i) => (i >= 13 && i <= 22 ? p : { ...p, x: p.x + 0.4 })) }], 8000)
  assert.ok(pops.length > 0 && duel.players[0].presence === 1)
  feed(duel, (now) => [busy(now), still(now)], 100)
  assert.equal(duel.balloons.filter((b) => b.active).length, 0)
  duel.players[0].frozenUntil = 0
  feed(duel, (now) => [busy(now), still(now)], 8000)
  assert.ok(duel.players[0].score > score && duel.clock > time + 5000)
})

test('Beach Volley: the ball comes back to the kid who is alone, without points; then a new serve', () => {
  playClock.reset()
  let hits = 0
  const volley = new VolleyState(new Proxy({}, { get: (_t, key) => (key === 'hit' ? () => { hits++ } : () => {}) }))
  volley.resize(1280, 800)
  volley.reset(1)
  /** Blue follows the ball. */
  const follow = () => {
    const ball = volley.balls.find((b) => b.active)
    const x = Math.min(0.48, Math.max(0.03, (ball?.x ?? 320) / 1280))
    return kid({ x: 0.25, hands: [[x, Math.max(0.5, Math.min(0.75, ((ball?.y ?? 400) + 60) / 800))], [x, 0.7]] })
  }
  feed(volley, () => [follow(), still(0)], 1000)
  feed(volley, () => [follow()], 2500)
  const { clock: time, bestRally, server } = volley
  hits = 0
  feed(volley, () => [follow()], 20_000, () => {
    const ball = volley.balls.find((b) => b.active)
    assert.ok(!ball || ball.x < 1280 * 0.55, 'the ball stays on the side of the kid')
  })
  assert.ok(hits >= 5, `${hits} hits`)
  assert.deepEqual(volley.players.map((p) => p.score), [0, 0])
  assert.equal(volley.bestRally, bestRally)
  assert.ok(volley.clock - time < 50)
  assert.ok(volley.server === server && volley.serving === 0, 'Blue has the ball, whoever serves next')
  feed(volley, () => [follow(), still(0)], 100)
  assert.equal(volley.phase, 'serve')
  assert.equal(volley.server, server)
  // A gap of 1 s keeps the rally
  feed(volley, () => [follow(), still(0)], 2500)
  const { phaseStart } = volley
  feed(volley, () => [follow()], 1000)
  feed(volley, () => [follow(), still(0)], 200)
  assert.equal(volley.phaseStart, phaseStart)
})

test('Sprint Race: while one kid is away nothing counts, and both start from rest', () => {
  playClock.reset()
  const race = new RaceState(silent)
  race.reset(1)
  /** Knees up in turn, about 3 steps a second. */
  const runner = (id, x) => {
    const up = Math.sin((clock / 1000) * 3 * Math.PI)
    return kid({ id, x, see: { 25: { y: 0.78 - 0.13 * Math.max(0, up) }, 26: { y: 0.78 - 0.13 * Math.max(0, -up) } } })
  }
  feed(race, () => [runner(1, 0.3), runner(2, 0.7)], 6000)
  assert.ok(race.runners[0].distance > 5)
  feed(race, () => [runner(1, 0.3)], 2500)
  const meters = race.runners.map((r) => r.distance)
  const { clock: time } = race
  feed(race, () => [runner(1, 0.3)], 8000)
  assert.equal(race.runners[0].speed, 0)
  race.runners.forEach((r, i) => assert.ok(r.distance - meters[i] < 0.05))
  assert.ok(race.clock - time < 50)
  // Blue ran all the time, but stands still now: no meter for free
  feed(race, () => [kid({ x: 0.3 }), kid({ id: 2, x: 0.7 })], 3000)
  assert.ok(race.runners[0].distance - meters[0] < 0.6, `${race.runners[0].distance - meters[0]} m for free`)
  feed(race, () => [runner(1, 0.3), runner(2, 0.7)], 4000)
  assert.ok(race.runners[0].distance > meters[0] + 2)
})

/** Numbers from 0 to 1, the same in each run. */
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

test('Balloon Battle, Beach Volley, Sprint Race: a score or meters only while the clock runs, the clock only with both kids', async () => {
  const states = {
    duel: () => new DuelState(silent), volley: () => new VolleyState(silent), race: () => new RaceState(silent)
  }
  for (const [id, make] of Object.entries(states)) {
    let counted = 0
    for (let seed = 1; seed <= 12; seed++) {
      const random = dice(seed * 7919)
      const state = make()
      state.resize?.(1280, 800)
      state.reset(1)
      const kids = state.runners ?? state.players
      const total = () => [...kids.map((k) => k.score ?? k.distance), state.bestRally, state.server].join()
      const seen = [0, 0]
      let since = 0
      let last = clock
      const grace = id === 'race' ? 600 : 500
      const run = await start(id, {
        game: {
          playsOn: () => state.order ?? [0, 1],
          onPose: ({ players, timestamp }, now) => (id === 'race' ? state.setPeople(players, timestamp) : state.setPeople(players, 4 / 3, now)),
          update(dt, now) {
            const [time, before] = [state.clock, total()]
            if (clock - last > 200) since = clock
            last = clock
            state.update(dt, now)
            const ran = state.clock > time
            if (ran) counted++
            const both = seen.every((at) => at >= since && clock - at <= grace)
            assert.ok(!ran || both, `${id} ${seed}: the clock runs with one kid`)
            assert.ok(ran || total() === before, `${id} ${seed}: ${before} is now ${total()} while the clock stands still`)
            if (id === 'race' && !ran) assert.ok(kids.every((k) => k.speed === 0 && k.stepCount === 0), `${id} ${seed}: speed or steps are kept`)
            return null
          }
        }
      })
      /** Both move all the time: hands over their half, knees in turn. */
      const mover = (n, x) => {
        const [a, b] = [Math.sin(clock / 150 + n), Math.cos(clock / 170 + n)]
        return kid({ id: n + 1, x, hands: [[x - 0.1 + 0.08 * a, 0.45 + 0.1 * b], [x + 0.1 + 0.08 * b, 0.45 + 0.1 * a]],
          see: { 25: { y: 0.78 - 0.13 * Math.max(0, a) }, 26: { y: 0.78 - 0.13 * Math.max(0, -a) } } })
      }
      const show = (here) => () => {
        const kids = [mover(0, 0.27), mover(1, 0.73)].filter((_k, n) => here[n])
        for (const { id: n } of kids) seen[n - 1] = clock
        return kids
      }
      run.play(show([true, true]))
      for (let k = 0; k < 25; k++) {
        const here = [random() < 0.7, random() < 0.7]
        run.watch(show(here), [33, 200, 700, 1200, 2600][Math.floor(random() * 5)])
        if (random() < 0.25 && run.shell.freeze()) {
          run.watch(show([random() < 0.7, random() < 0.7]), 100 + random() * 1000)
          run.shell.resumeGame()
        }
        if (random() < 0.4) run.watch(show([true, true]), 2500)
      }
    }
    assert.ok(counted > 1000, `${id}: the clock did run`)
  }
})

test('a kid who is back for one frame brings no "Go!", and one who is back in 3-2-1 no second one', async () => {
  const { game } = clockGame({ playsOn: () => [0, 1] })
  const run = await start('duel', { game })
  const [blue, pink] = pair()
  run.play([blue, pink])
  run.watch([blue], 4000)
  run.said.length = 0
  run.watch((t) => (t < 40 ? [blue, pink] : [blue]), 3000)
  assert.equal(run.stage, 'play')
  assert.match(run.hint.textContent, /Pink: Come back/)
  assert.ok(!run.said.some(({ text }) => text === 'Go!'))
  // A pause, and Pink comes back in its countdown
  run.shell.freeze()
  run.watch([blue], 500)
  run.shell.resumeGame()
  run.said.length = 0
  run.watch((t) => (t < 1000 ? [blue] : [blue, pink]), 6000)
  assert.deepEqual(run.said.map(({ text }) => text), ['Three', 'Two', 'One', 'Go!'])
  // Pink leaves in a countdown: Blue goes on for fun, without "Go!"
  run.shell.freeze()
  run.shell.resumeGame()
  run.said.length = 0
  run.watch((t) => (t < 1000 ? [blue, pink] : [blue]), 4000)
  assert.equal(run.stage, 'play')
  assert.deepEqual([...new Set(run.said.map(({ text }) => text))], ['Three', 'Two', 'One', 'Where is Pink?'])
})

test('after the kids changed sides, the shell calls the color of the missing kid', async () => {
  const duel = new DuelState(silent)
  duel.resize(1280, 800)
  duel.reset(1)
  const run = await start('duel', {
    game: {
      playsOn: () => duel.order,
      onPose: ({ players }, now) => duel.setPeople(players, 4 / 3, now),
      update: (dt, now) => { duel.update(dt, now); return null }
    }
  })
  run.play(pair())
  const swapped = [kid({ x: 0.7, size: 0.8 }), kid({ id: 2, x: 0.3, size: 0.8 })]
  run.watch((t) => pair().map((k, i) => ({ id: k.id, lm: k.lm.map((p) => ({ ...p, x: p.x + (i ? -0.4 : 0.4) * Math.min(1, t / 1500) })) })), 1500)
  run.watch(swapped, 4000)
  assert.deepEqual([...duel.order], [1, 0])
  run.said.length = 0
  run.watch([swapped[1]], 3000)
  assert.ok(run.said.length > 0 && run.said.every(({ text }) => text === 'Where is Pink?'))
  assert.match(run.hint.textContent, /Pink/)
  // Blue plays alone on the other side for long: still Blue
  run.watch([kid({ id: 2, x: 0.7, size: 0.8 })], 6000)
  assert.deepEqual([...duel.order], [1, 0])
})

test('"Go!" waits for a kid who left just before it', async () => {
  for (const id of ['slice', 'duel']) {
    const run = await start(id, { game: clockGame().game })
    const kids = id === 'duel' ? pair() : [kid()]
    run.watch(kids, 10_000, () => run.stage === 'countdown')
    run.watch((t) => (t < 2100 ? kids : []), 6000)
    assert.equal(run.stage, 'away', id)
    assert.ok(!run.said.some(({ text }) => text === 'Go!'), id)
  }
})

// ---- A pause in every game

const POSES = {
  'stands still': {},
  'hands up': { hands: [[0.42, 0.1], [0.58, 0.1]], see: ELBOWS_UP },
  'arms out': { hands: [[0.3, 0.36], [0.7, 0.36]], see: { 13: { y: 0.36 }, 14: { y: 0.36 } } },
  'one hand high': { hands: [[0.4, 0.1], [0.55, 0.58]] },
  'arms bent': { hands: [[0.45, 0.42], [0.55, 0.42]] },
  'knee up': { see: { 25: { y: 0.6 } } },
  'step aside': { x: 0.3 },
  squats: { see: { 0: { y: 0.42 }, 11: { y: 0.53 }, 12: { y: 0.53 }, 23: { y: 0.76 }, 24: { y: 0.76 } } },
  'in the air': { up: 0.09 }
}
/**
 * The real code of a game, with all it plays and says as [frame of play, call]. The kids stand at
 * the start; `play(run, at)` goes on from there, `at(pose)` gives the kids in a pose.
 */
async function record(info, seated, play) {
  const calls = []
  let frames = 0
  const note = (name) => new Proxy({}, {
    get: (_t, key) => (...args) => {
      calls.push([frames, [name, String(key), ...args.map((arg) => (typeof arg === 'number' ? arg.toFixed(3) : typeof arg === 'string' ? arg : ''))].join(' ')])
      return Promise.resolve()
    }
  })
  const before = random
  random = dice(1)
  try {
    const game = CODE[info.id].create({
      ctx: nothing, audio: note('audio'), voice: note('voice'), body: { revision: 0, bodyCanvas: nothing, glowCanvas: nothing },
      cameraAspect: () => 4 / 3, level: 1, seated, best: () => 0, cutToy: async () => null
    })
    game.resize({ width: 1280, height: 800, dpr: 1, safe: { top: 0, right: 0, bottom: 0, left: 0 } })
    const run = await start(info.id, {
      seated, game: { ...game, resize() {}, render() {}, update(dt, now) { frames++; return game.update(dt, now) } }
    })
    const at = (pose) => (info.players === 1 ? [kid(pose)] : [-0.2, 0.2].map((side, i) =>
      kid({ ...pose, id: i + 1, size: 0.8, x: (pose.x ?? 0.5) + side, hands: pose.hands?.map(([x, y]) => [x + side, y]) })))
    run.watch(at({}), 30_000, () => run.stage === 'countdown')
    random = dice(7)
    run.watch(at({}), 6000, () => run.stage === 'play')
    assert.equal(run.stage, 'play', info.id)
    play(run, at)
    return { calls, frames }
  } finally {
    random = before
  }
}
function pause(run, kids) {
  run.shell.freeze()
  run.watch(kids, 700)
  run.shell.resumeGame()
  run.watch(kids, 5000, () => run.stage === 'play')
}

test('a pause in a held move changes nothing: each game plays and says the same, frame by frame', async () => {
  const wrong = []
  for (const info of CAMERA_GAMES) {
    for (const seated of [false, true]) {
      for (const [name, pose] of Object.entries(POSES)) {
        const hold = (pauses) => (run, at) => {
          run.watch(at({}), 700)
          for (let k = 0; k < 14 && run.stage === 'play'; k++) {
            run.watch(at(pose), 1000 + 100 * (k % 7))
            if (pauses && run.stage === 'play') pause(run, at(pose))
          }
        }
        const without = await record(info, seated, hold(false))
        const paused = await record(info, seated, hold(true))
        // Each "Go!" is a frame of its own, so the end of the run comes some frames later
        const end = Math.min(without.frames, paused.frames) - 20
        const calls = ({ calls }) => calls.map(([frame, call]) => ({ frame, call }))
        const [a, b] = [calls(without), calls(paused)]
        const i = Array.from({ length: Math.max(a.length, b.length) }, (_, k) => k)
          .find((k) => a[k]?.call !== b[k]?.call || Math.abs(a[k].frame - b[k].frame) > 16)
        const at = Math.min(a[i]?.frame ?? Infinity, b[i]?.frame ?? Infinity)
        if (at < end) wrong.push(`${info.id}${seated ? ', seated' : ''}, ${name}, frame ${at}: ${b[i]?.call}, not ${a[i]?.call}`)
      }
    }
  }
  assert.deepEqual(wrong, [])
})

test('a move that the kid makes in a pause is no move in the game', async () => {
  const wrong = []
  // The games that measure moves by themselves; the others use game/hitPoints
  for (const id of ['runner', 'race-solo', 'race', 'sportsday', 'boxing', 'slice', 'spaceflap', 'archery', 'bowling-solo', 'freeze', 'simon']) {
    const info = CAMERA_GAMES.find((game) => game.id === id)
    for (const seated of [false, true]) {
      for (const [name, pose] of Object.entries(POSES)) {
        // Far enough into the round for the run of Sports Day and the first move of Simon
        const change = (pose) => (run, at) => {
          run.watch(at({}), 3400)
          pause(run, at(pose))
          // In Metro Dash another lane soon has other coins
          run.watch(at(pose), id === 'runner' ? 100 : 250)
        }
        const same = await record(info, seated, change({}))
        const moved = await record(info, seated, change(pose))
        const known = new Set(same.calls.map(([, call]) => call))
        const extra = moved.calls.filter(([, call]) => !known.has(call))
        if (extra.length > 0) wrong.push(`${id}${seated ? ', seated' : ''}: ${name}: ${extra[0]}`)
      }
    }
  }
  assert.deepEqual(wrong, [])
})
