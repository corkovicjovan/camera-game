// Unit tests for the mobile performance rules: the canvas resolution governor (judder, a steady
// 30 fps screen, recovery without back and forth), the scenery layers that go when a game
// leaves, the glow pictures that are made once per camera frame and color, the object model
// cadence, and the pose model that is built once with the options of the first game. Runs in
// seconds, no browser, no camera, no MediaPipe:
//
//   node --test scripts/perf.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'perf-test-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))

/** MediaPipe is replaced by a stub that records how the pose model is built and rebuilt. */
const mediapipeStub = {
  name: 'mediapipe-stub',
  setup(b) {
    b.onResolve({ filter: /^@mediapipe\/tasks-vision$/ }, () => ({ path: 'mp', namespace: 'mediapipe-stub' }))
    b.onLoad({ filter: /.*/, namespace: 'mediapipe-stub' }, () => ({
      contents: `const calls = globalThis.mpCalls
        export class PoseLandmarker {
          static async createFromOptions(fileset, options) {
            calls.create.push({ numPoses: options.numPoses, masks: options.outputSegmentationMasks })
            await new Promise((resolve) => setTimeout(resolve, 5))
            return {
              async setOptions(o) { calls.setOptions.push(o) },
              detectForVideo() { calls.runs++; return { landmarks: [], segmentationMasks: [], close() {} } },
              close() {}
            }
          }
        }
        export const FilesetResolver = { forVisionTasks: async () => ({ wasmLoaderPath: '/l.js', wasmBinaryPath: '/b.wasm' }) }`,
      loader: 'js'
    }))
  }
}

async function bundle(name, contents, plugins = []) {
  const outfile = join(dir, `${name}.mjs`)
  await build({
    stdin: { contents, resolveDir: root, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    logLevel: 'error',
    define: { 'import.meta.env.BASE_URL': '"/"', __MEDIAPIPE_VERSION__: '"test"' },
    plugins: [mediapipeStub, ...plugins]
  })
  return import(outfile)
}

/** A 2D canvas without a browser: it records the draws into it. */
const draws = []
let canvases = 0
function fakeCanvas() {
  canvases++
  const canvas = { width: 300, height: 150 }
  const ctx = {
    canvas, globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '', filter: 'none',
    setTransform() {}, save() {}, restore() {}, translate() {}, scale() {}, fillRect() {}, clearRect() {},
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData(image) { this.image = image },
    drawImage(source, ...args) { draws.push({ into: canvas, source, args, alpha: this.globalAlpha, op: this.globalCompositeOperation }) }
  }
  canvas.getContext = () => ctx
  return canvas
}
globalThis.document = { createElement: () => fakeCanvas() }
globalThis.mpCalls = { create: [], setOptions: [], runs: 0 }

const {
  ResolutionGovernor, createLayer, releaseLayers, splitAlpha, MadeCache, drawBody, objectInterval, MIN_OBJECT_MS, MAX_OBJECT_MS,
  PoseDetector, BodySegmenter, MaskPicture, lightFromAbove, playerLayers, LM
} = await bundle('perf', `
  export { ResolutionGovernor, createLayer, releaseLayers } from './src/renderer/canvas.ts'
  export { splitAlpha, MadeCache } from './src/renderer/tint.ts'
  export { drawBody, lightFromAbove } from './src/renderer/body.ts'
  export { playerLayers } from './src/renderer/playerLayers.ts'
  export { BodySegmenter } from './src/segmentation/BodySegmenter.ts'
  export { MaskPicture } from './src/segmentation/MaskPicture.ts'
  export { LM } from './src/pose/PoseDetector.ts'
  export { objectInterval, MIN_OBJECT_MS, MAX_OBJECT_MS } from './src/vision/visionPath.ts'
  export { PoseDetector } from './src/pose/PoseLandmarker.ts'`)

/** Plays `seconds` of frames with the given frame times (ms, repeated) and gives the maxDpr after each change. */
function play(governor, frameTimes, seconds, { dpr = 2, top = 2, start = 0 } = {}) {
  let now = start
  const changes = []
  let i = 0
  while (now < start + seconds * 1000) {
    now += frameTimes[i++ % frameTimes.length]
    if (governor.tick(now, dpr, top)) {
      dpr = governor.maxDpr
      changes.push({ at: Math.round(now - start), dpr })
    }
  }
  return { changes, dpr, end: now }
}

test('a smooth 60 fps game and a steady 30 fps screen keep the sharp canvas', () => {
  assert.deepEqual(play(new ResolutionGovernor(), [16.7], 30).changes, [])
  assert.deepEqual(play(new ResolutionGovernor(), [33.3], 30).changes, [])
  // A 120 Hz screen that draws at 60 fps
  assert.deepEqual(play(new ResolutionGovernor(), [8.3, 16.7], 30).changes, [])
  // A 60 Hz screen that misses a refresh now and then (1 frame in 10)
  assert.deepEqual(play(new ResolutionGovernor(), [16.7, 16.7, 16.7, 16.7, 16.7, 16.7, 16.7, 16.7, 16.7, 33.3], 30).changes, [])
})

test('judder at 24 fps (33 ms and 50 ms in turn) lowers the canvas after 3 s, one step', () => {
  const { changes } = play(new ResolutionGovernor(), [16.7, 33.3, 50, 33.3, 50, 33.3, 50], 3.1)
  assert.equal(changes.length, 1)
  assert.equal(changes[0].dpr, 1.5)
  assert.ok(changes[0].at >= 3000, String(changes[0].at))
})

test('most frames slow (the old rule) still lowers the canvas in one window', () => {
  const { changes } = play(new ResolutionGovernor(), [45], 1.6)
  assert.deepEqual(changes.map((c) => c.dpr), [1.5])
})

test('a busy start (one window of judder, a long frame) does not lower the canvas', () => {
  const governor = new ResolutionGovernor()
  play(governor, [33.3, 50], 1.5)
  play(governor, [200, 16.7, 16.7, 16.7, 16.7], 1.5, { start: 1500 })
  assert.deepEqual(play(governor, [16.7], 20, { start: 3000 }).changes, [])
})

test('after 15 s of smooth frames the canvas goes one step up, and a step left twice stays off', () => {
  const governor = new ResolutionGovernor()
  let state = play(governor, [33.3, 50], 3.1)
  assert.equal(state.dpr, 1.5)
  const loweredAt = state.changes[0].at
  state = play(governor, [16.7], 16, { dpr: 1.5, start: state.end })
  assert.deepEqual(state.changes.map((c) => c.dpr), [2])
  // 15 s after the step down (the smooth frames start a little after it)
  assert.ok(state.changes[0].at + 3100 - loweredAt >= 15000, String(state.changes[0].at))
  // Judder again at 2x (the first window still has smooth frames): down, and no second try
  state = play(governor, [33.3, 50], 4.6, { dpr: 2, start: state.end })
  assert.equal(state.dpr, 1.5)
  state = play(governor, [16.7], 60, { dpr: 1.5, start: state.end })
  assert.deepEqual(state.changes, [])
})

test('the canvas never goes above the screen resolution or the cap', () => {
  const governor = new ResolutionGovernor()
  assert.deepEqual(play(governor, [16.7], 30, { dpr: 1, top: 1 }).changes, [])
  assert.deepEqual(play(governor, [16.7], 30, { dpr: 2, top: 2, start: 30000 }).changes, [])
})

test('the layers of a game that left are emptied; layers made after that stay', () => {
  const view = { width: 100, height: 50, dpr: 2 }
  const a = createLayer(view, () => {})
  const b = createLayer(view, () => {}, { margin: 10 })
  assert.equal(a.width, 200)
  assert.equal(releaseLayers(), 2)
  assert.deepEqual([a.width, a.height, b.width, b.height], [0, 0, 0, 0])
  const c = createLayer(view, () => {})
  assert.equal(releaseLayers(), 1)
  assert.equal(c.width, 0)
  assert.equal(releaseLayers(), 0)
})

test('a glow color splits into its opaque color and its alpha', () => {
  assert.deepEqual(splitAlpha('rgba(255, 255, 255, 0.8)'), { rgb: 'rgb(255, 255, 255)', alpha: 0.8 })
  assert.deepEqual(splitAlpha('rgba(61,220,151,0.9)'), { rgb: 'rgb(61, 220, 151)', alpha: 0.9 })
  assert.deepEqual(splitAlpha('#FF5D5D'), { rgb: '#FF5D5D', alpha: 1 })
  assert.deepEqual(splitAlpha('white'), { rgb: 'white', alpha: 1 })
})

test('made pictures stay while the layers and the color stay, and are repainted in place', () => {
  const cache = new MadeCache()
  const source = {}
  const before = canvases
  assert.equal(cache.take(source, 1, 'red').stale, true)
  assert.equal(cache.take(source, 1, 'red').stale, false)
  // Two players in their own colors keep both
  assert.equal(cache.take(source, 1, 'blue').stale, true)
  assert.equal(cache.take(source, 1, 'red').stale, false)
  assert.equal(cache.take(source, 1, 'blue').stale, false)
  // New layers: made again, in the canvases there are
  assert.equal(cache.take(source, 2, 'red').stale, true)
  assert.equal(cache.take(source, 2, 'blue').stale, true)
  assert.equal(cache.take(source, 2, 'green').stale, true)
  assert.equal(canvases - before, 2)
})

test('Camera mode makes the halo and the composite once per camera frame, also when the glow pulses', () => {
  const body = fakeCanvas()
  const glow = fakeCanvas()
  Object.assign(body, { width: 640, height: 360 })
  Object.assign(glow, { width: 64, height: 36 })
  const layers = { bodyCanvas: body, glowCanvas: glow, revision: 1 }
  const screen = fakeCanvas().getContext()
  const halos = () => draws.filter((d) => d.source === glow).length
  const frame = (color) => {
    draws.length = 0
    drawBody(screen, layers, 400, 0, 720, color)
    return { halos: halos(), toScreen: draws.filter((d) => d.into === screen.canvas).length, all: draws.length }
  }
  const first = frame('rgba(255, 255, 255, 0.8)')
  assert.equal(first.halos, 7, 'one thin ring, not two wide rings')
  assert.equal(first.toScreen, 1)
  // The next screen frame of the same camera frame: only the one draw to the screen
  assert.deepEqual(frame('rgba(255, 255, 255, 0.8)'), { halos: 0, toScreen: 1, all: 1 })
  // A pulse (alpha only): the composite again, the halo not
  const pulse = frame('rgba(255, 255, 255, 0.6)')
  assert.equal(pulse.halos, 0)
  assert.equal(pulse.toScreen, 1)
  // A new camera frame: all again
  layers.revision++
  assert.equal(frame('rgba(255, 255, 255, 0.6)').halos, 7)
  // No layers (the mask was lost): nothing; back: drawn again
  const width = body.width
  body.width = 0
  layers.revision++
  assert.equal(frame('rgba(255, 255, 255, 0.6)').all, 0)
  body.width = width
  layers.revision++
  assert.equal(frame('rgba(255, 255, 255, 0.6)').halos, 7)
})

test('the detector labels the masks before a left-to-right sort or a held track can mix them up', () => {
  const detector = new PoseDetector()
  const person = x => Array.from({ length: 33 }, () => ({ x, y: 0.5, z: 0, visibility: 1 }))
  const left = person(0.8), right = person(0.2) // camera points, not mirrored yet
  const result = { landmarks: [right, left], segmentationMasks: ['right', 'left'], close() {} }
  detector.poseLandmarker = { detectForVideo: () => result }
  const image = { width: 0, height: 0 } // no color samples
  const frame = detector.detect(image, 100, masks => assert.deepEqual(masks, ['right', 'left']))
  const [a, b] = frame.people
  assert.deepEqual(frame.maskIds, [b.id, a.id])
  const solo = detector.detect(image, 130, masks => assert.deepEqual(masks, ['left']), a.id)
  assert.deepEqual(solo.maskIds, [a.id])
  result.landmarks = [right]
  result.segmentationMasks = ['right']
  const held = detector.detect(image, 160, () => {})
  assert.equal(held.people.length, 2)
  assert.deepEqual(held.maskIds, [b.id])
})

// Run the games' real side assignment, render loop and hand rings. Record the final
// drawPlayer call so a swapped color OR a swapped atlas row in a game fails here.
const playerSpy = {
  name: 'player-spy',
  setup(b) {
    b.onLoad({ filter: /renderer\/sprites\.ts$/ }, () => ({ contents: `
      export function drawHills() {}; export function drawSprite() {}; export function getSprite() {}` }))
    b.onLoad({ filter: /renderer\/player\.ts$/ }, () => ({ contents: `
      export function drawPlayer(ctx, layers, x, y, h, color, scene) { ctx.player(layers, color, scene) }
      export function displayMode() { return 'camera' }` }))
  }
}
const games = await bundle('draw-games', `
  export { FreezeRenderer } from './src/modes/freeze/FreezeRenderer.ts'
  export { SimonRenderer } from './src/modes/simon/SimonRenderer.ts'
  export { ShapeWallRenderer } from './src/modes/shapewall/ShapeWallRenderer.ts'
  export { settings } from './src/game/settings.ts'
  export { setLang } from './src/i18n/index.ts'
  export { DuelState } from './src/modes/duel/DuelState.ts'
  export { DuelRenderer } from './src/modes/duel/DuelRenderer.ts'
  export { VolleyState } from './src/modes/volley/VolleyState.ts'
  export { VolleyRenderer } from './src/modes/volley/VolleyRenderer.ts'
  export { RaceRenderer } from './src/modes/race/RaceRenderer.ts'
  export { GoalieRenderer } from './src/modes/goalie/GoalieRenderer.ts'
  export { BowlingRenderer } from './src/modes/bowling/BowlingRenderer.ts'
  export { RunnerRenderer } from './src/modes/runner/RunnerRenderer.ts'`, [playerSpy])

// Record the actual boxes of words, cards and the coach's head, hands and feet in CSS pixels.
function layoutCanvas(width, height) {
  const boxes = [], stack = []
  let x = 0, y = 0, scale = 1
  const ctx = Object.assign(fakeCanvas().getContext(), {
    boxes, player() {}, beginPath() {}, fill() {}, stroke() {}, strokeText() {}, moveTo() {}, lineTo() {}, ellipse() {},
    save() { stack.push([x, y, scale]) }, restore() { [x, y, scale] = stack.pop() },
    translate(a, b) { x += a * scale; y += b * scale }, scale(s) { scale *= s },
    measureText(text) { return { width: text.length * parseFloat(this.font.split(' ')[1]) * 0.55 } },
    fillText(text, a, b) {
      const w = this.measureText(text).width, h = parseFloat(this.font.split(' ')[1])
      this.roundRect(a - (this.textAlign === 'left' ? 0 : w / 2), b - h / 2, w, h, 0, 'text')
    },
    arc(a, b, r) { this.roundRect(a - r, b - r, r * 2, r * 2, 0, 'circle') },
    roundRect(a, b, w, h, _, kind = 'card') {
      boxes.push({ kind, left: x + a * scale, right: x + (a + w) * scale, top: y + b * scale, bottom: y + (b + h) * scale })
    }
  })
  const view = { width, height, safe: { left: 0, right: 0, top: 0, bottom: 0 } }
  return Class => Object.assign(Object.create(Class.prototype), {
    ctx, width, height, view, cameraAspect: () => width / height, body: { bodyCanvas: ctx.canvas }, scene: {},
    clock: { tick: () => 1 }, shake: { x: 0, y: 0, update() {} }, joints: new Float32Array(32), cardJoints: new Float32Array(32),
    drawLights() {}, drawParticles() {}, drawFlash() {}, drawMarks() {}, drawPopups() {}, drawRound() {}, drawCards: () => 70
  })
}

for (const [width, height] of [[1280, 800], [844, 390], [390, 844]]) {
  for (const game of ['Freeze', 'Simon', 'ShapeWall']) test(`${game}: faces clear at ${width}×${height}`, () => {
    const render = layoutCanvas(width, height)(games[game + 'Renderer'])
    const boxes = render.ctx.boxes
    for (const lang of ['en', 'sr']) {
      games.setLang(lang)
      games.settings.set({ bigText: lang === 'sr' })
      for (let n = 1; n <= (game === 'ShapeWall' ? 2 : 4); n++) {
        const torso = Math.min(0.25, width / (n * height))
        const players = Array.from({ length: n }, (_, i) => {
          const x = (i + 0.5) / n
          return { head: { x, y: 0.24 - torso * 0.45 }, torso, joints: [x * width, height * 0.24] }
        })
        const state = { players, present: () => true, phaseStart: 0, phaseEnd: 4000, judgeFrom: 300, simon: true, move: 'victory' }
        let firstSize
        for (const now of [500, 1100]) {
          boxes.length = 0
          if (game === 'ShapeWall') {
            render.cardSize = Math.min(width * 0.28, height * 0.24)
            render.cardX = n === 1 ? width - 14 - render.cardSize / 2 : width / 2
            render.drawCard({ phase: 'preview', phaseTime: now, previewMs: 1300,
              shape: { spec: { name: 'shape.rocket' }, angles: new Float32Array(9) },
              players: players.map(p => ({ ...p, torso: torso * height })) }, () => true)
          } else {
            state.phase = game === 'Simon' ? 'move' : 'freeze'
            render.render(state, now, game === 'Simon' ? false : -1, false)
          }
          const word = boxes.find(b => b.kind === 'text')
          assert.ok(word)
          if (now === 500) firstSize = word.bottom - word.top
          else if (width === 1280 && game !== 'ShapeWall') assert.ok(word.bottom - word.top < firstSize, 'smaller after the first beat')
          if (game === 'Simon' && width > height && n <= 2) {
            const figure = boxes.filter(b => b.kind === 'circle')
            assert.ok(Math.max(...figure.map(b => b.bottom)) - Math.min(...figure.map(b => b.top)) >= height * 0.4)
          }
          const r = torso * height * 0.32
          for (const p of players) for (const b of boxes) {
            const [x, y] = p.joints
            assert.ok(b.right <= x - r || b.left >= x + r || b.bottom <= y - r || b.top >= y + r,
              `${lang}, ${n} kids, ${now}ms: ${JSON.stringify(b)} at ${x},${y}`)
          }
        }
      }
    }
    games.setLang('en')
    games.settings.set({ bigText: false })
  })
}

test('Balloon Battle: the phone clock clears a head near the middle', () => {
  const r = layoutCanvas(844, 390)(games.DuelRenderer)
  r.drawTug = () => {}
  r.count = 0 // only the clock
  const head = { visible: true, x: 422, y: 142, radius: 38 }
  r.drawHud({ players: [{ points: [null, null, head] }], clock: 9000, roundMs: 45000 }, 0)
  assert.ok(r.ctx.boxes[0].top > head.y + head.radius)
})

for (const game of ['Duel', 'Volley']) {
  for (const replay of [false, true]) test(`${game}: masks match the rings after ${replay ? 'swapping before Play again' : 'a sustained side change'}`, () => {
    const state = new games[game + 'State']({ serve() {} })
    state.resize(800, 600)
    const ctx = fakeCanvas().getContext()
    const body = { bodyCanvas: fakeCanvas(), glowCanvas: fakeCanvas(), maskAtlas: fakeCanvas(), revision: 0 }
    const rims = [], rings = [], clips = []
    Object.assign(ctx, {
      player(layers, color, scene) { rims.push([color, layers.maskRow, scene.slot]) },
      beginPath() {}, arc(x) { this.x = x }, stroke() { if (this.lineWidth === 7) rings.push([this.strokeStyle, this.x]) },
      rect(x, y, w) { clips.push([x, x + w]) }, clip() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}
    })
    const renderer = Object.assign(Object.create(games[game + 'Renderer'].prototype), {
      ctx, body, width: 800, height: 600, cameraAspect: () => 4 / 3, count: 2, handGlows: [],
      clock: { tick() {} }, shake: { update() {} }, scene: {}
    })
    for (const part of ['Balloons', 'Rings', 'Particles', 'Popups', 'Hud', 'Banners', 'Net', 'Shadows', 'ServeArrow', 'Balls']) {
      renderer['draw' + part] = () => {}
    }
    const person = (id, x) => ({ id, landmarks: Array.from({ length: 33 }, () => ({ x, y: 0.5, visibility: 1 })) })
    function pose(time, x) {
      const players = [person(8, x), person(4, 1 - x)]
      body.frame = { players, people: [...players].sort((a, b) => a.landmarks[0].x - b.landmarks[0].x), maskIds: [4, 8], timestamp: time }
      body.revision++
      state.setPeople(players, 4 / 3, time)
    }
    const now = performance.now() + 3000
    pose(now - 2700, 0.25)
    if (replay) state.reset(1)
    else pose(now - 2600, 0.75)
    pose(now, 0.75)
    state.trackHands(now)
    renderer.render(state, now, false)
    assert.deepEqual(rings, [['#4FA3FF', 200], ['#4FA3FF', 200], ['#FF7EB6', 600], ['#FF7EB6', 600]])
    assert.deepEqual(rims, [['#4FA3FF', 0, 1], ['#FF7EB6', 1, 0]])
    assert.ok(clips.length === 2 && clips.every(([a, b], i) => b - a < 800 && a < 200 + 400 * i && b > 200 + 400 * i))
    // Short cross back: Blue still belongs to tracker 4, even on the right.
    rims.length = 0
    pose(now + 100, 0.25)
    renderer.render(state, now + 100, false)
    assert.deepEqual(rims.sort(), [['#4FA3FF', 0, 1], ['#FF7EB6', 1, 0]])
    // Lite still draws each side with the corresponding kid's floor shadow.
    body.maskAtlas = null
    rims.length = 0
    renderer.render(state, now + 120, false)
    assert.deepEqual(rims.sort(), [['#4FA3FF', undefined, 1], ['#FF7EB6', undefined, 0]])
  })
}

test('Race, Goalie and Bowling use numbered players, including a held picture after crossing', () => {
  const ctx = fakeCanvas().getContext()
  const calls = []
  Object.assign(ctx, {
    beginPath() {}, rect() {}, clip() {},
    player(layers, color, scene) { calls.push([color, layers.maskRow, scene.slot]) }
  })
  const players = [{ id: 8, centerX: 0.75 }, { id: 4, centerX: 0.25 }].map(p => ({
    ...p, homeX: p.centerX, landmarks: Array.from({ length: 33 }, () => ({ x: p.centerX, y: 0.5, visibility: 1 }))
  }))
  const body = new BodySegmenter()
  body.frame = { players, people: [...players].reverse(), maskIds: [4, 8] }
  body.update(fakeCanvas(), { width: 640, height: 480 }, 100, true)
  const renderer = Class => Object.assign(Object.create(Class.prototype), {
    ctx, body, width: 800, height: 600, cameraAspect: () => 4 / 3
  })
  const race = Object.assign(renderer(games.RaceRenderer), { laneH: 250, hudH: 100, racerX: 200 })
  const runners = players.map(p => ({ calibrated: true, baseFoot: 0.85, baseShoulder: 0.4, baseTorso: 0.2, drawX: p.centerX }))
  const goalie = renderer(games.GoalieRenderer)
  const bowling = Object.assign(renderer(games.BowlingRenderer), { rects: [{}, {}] })
  const expected = [['#4FA3FF', 1, 0], ['#FF7EB6', 0, 1]]
  for (let frame = 0; frame < 2; frame++) {
    for (const i of [0, 1]) race.drawRacer({ runners, jumpHeight: () => 0, isTripped: () => false }, i, 0)
    assert.deepEqual(calls.splice(0), expected)
    for (const i of [0, 1]) goalie.drawPlayers({
      goalie: i, joined: 3, presentMask: () => 3, keepers: [{ anchors: {} }, { anchors: {} }],
      view: { x: 0, y: 0, width: 800, height: 600 }, pitch: { cx: 400, goalWidth: 500, goalHeight: 200, line: 500 }
    }, 0)
    assert.deepEqual(calls.splice(0), expected)
    bowling.drawBodies({ players, phase: 'over' }, 0)
    assert.deepEqual(calls.splice(0), expected)
    body.frame = { people: [], maskIds: [] }
    body.update(null, {}, 130)
  }
})

test('Metro Dash in Arms mode still shows jump height on the track without ankles', () => {
  const ctx = fakeCanvas().getContext()
  const radii = []
  ctx.scale = x => radii.push(x)
  ctx.createRadialGradient = () => ({ addColorStop() {} })
  const renderer = Object.assign(Object.create(games.RunnerRenderer.prototype), {
    ctx, body: {}, ps: 100, project: (_, y) => y === 0.02, drawChaser() {}
  })
  for (const y of [0, 2]) renderer.drawRunner({ groundY: 0, y }, { seen: true, armsOnly: true }, 0)
  assert.deepEqual(radii, [65, 32.5])
})

test('scene light fades from above and cannot fill transparent background pixels', () => {
  const ctx = fakeCanvas().getContext()
  const stops = []
  ctx.createLinearGradient = (...args) => {
    assert.deepEqual(args, [0, 0, 0, 480])
    return { addColorStop: (at, color) => stops.push([at, color]) }
  }
  lightFromAbove(ctx, '#FFDD99', 640, 480)
  assert.equal(ctx.globalCompositeOperation, 'source-atop')
  assert.deepEqual(stops, [[0, '#FFDD994D'], [1, '#FFDD9900']])
  const bodyCanvas = fakeCanvas(), glowCanvas = fakeCanvas()
  glowCanvas.width = 64
  glowCanvas.height = 32
  drawBody(ctx, { bodyCanvas, glowCanvas, revision: 1 }, 320, 0, 480, '#4FA3FF', '#FFE0A1')
  const composite = draws.at(-1).source
  const halo = draws.findLast(d => d.into === composite && d.op === 'destination-over').source
  assert.equal(halo.width, 66)
  assert.equal(halo.getContext().globalCompositeOperation, 'source-atop', 'light the small halo, not skin or hair')
})

test('main-thread masks share one reusable picture and a new single-player frame drops the atlas', () => {
  const picture = new MaskPicture()
  const layers = new BodySegmenter()
  const mask = { width: 3, height: 2, getAsFloat32Array: () => new Float32Array(6).fill(1) }
  const pair = picture.draw([mask, mask])
  assert.equal(pair.height, 4)
  layers.update(pair, mask, 100, true)
  assert.equal(layers.maskAtlas, pair)
  const single = picture.draw([mask])
  assert.equal(single, pair)
  assert.equal(single.height, 2)
  layers.update(single, mask, 130)
  assert.equal(layers.maskAtlas, null)
  assert.equal(picture.draw([]), null)
})

test('the worker bitmap is released and the mask follows the player id, not screen or model order', () => {
  const blue = { id: 8 }, pink = { id: 4 }
  const layers = new BodySegmenter()
  layers.frame = { people: [pink, blue], players: [blue, pink], maskIds: [4, 8] }
  let closed = 0
  const bitmap = { width: 320, height: 480, close() { closed++ } }
  layers.updateFromWorker(bitmap, { width: 640, height: 480 }, 100)
  assert.equal(closed, 1)
  const screen = fakeCanvas().getContext()
  const draw = (slot, light = '#FFDD99') => {
    draws.length = 0
    drawBody(screen, playerLayers(layers, slot), 400, 0, 720, 'white', light)
    return draws.filter(d => d.source === layers.maskAtlas).map(d => d.args[1])
  }
  assert.deepEqual(draw(0), [240, 240], 'blue: lower half for both glow and body')
  assert.deepEqual(draw(1), [0, 0], 'pink: upper half, even with the same rim')
  assert.ok(draws.some(d => d.source === layers.bodyCanvas && d.op === 'source-in'))
  assert.deepEqual(draw(0), [], 'reuse on the next screen frame')
  assert.deepEqual(draw(0, '#88AAFF'), [240], 'new scene light reuses the same silhouette')
  drawBody(screen, playerLayers(layers, 0), 100, 0, 170, 'white', '#88AAFF')
  assert.equal(draws.at(-1).source.width, 330, 'small lanes use half resolution plus five pixels of padding per side')
  // New mask order, missed twice before the next render. The shell reuses the slots array.
  const slots = [blue, pink]
  layers.frame = { people: slots, players: slots, maskIds: [8, 4] }
  layers.updateFromWorker(bitmap, { width: 640, height: 480 }, 120)
  layers.frame = { people: [], maskIds: [], timestamp: 130 }
  slots.fill(null)
  layers.updateFromWorker(null, {}, 130)
  layers.frame = { people: [], maskIds: [], timestamp: 140 }
  layers.updateFromWorker(null, {}, 140)
  assert.equal(playerLayers(layers, 0)?.maskRow, 0, 'keep the matching mask while holding the picture')
  assert.equal(playerLayers(layers, 1)?.maskRow, 1)
  layers.updateFromWorker(null, {}, 321)
  assert.equal(layers.heldMasks, undefined)
  assert.equal(layers.maskAtlas, null)
  assert.equal(playerLayers({ frame: { people: [blue, pink] } }, 0), null, 'Lite and Party have no atlas')
})

let shadows
function shadowRenderer() {
  return shadows ??= bundle('shadows', `export { floorShadows } from './src/renderer/grounded.ts'`, [playerSpy])
}

test('shadows stay on the floor and shrink in the air; no shadow for lost or cropped ankles', async () => {
  const { floorShadows } = await shadowRenderer()
  const ctx = fakeCanvas().getContext()
  const positions = [], radii = [], strengths = []
  ctx.translate = (x, y) => positions.push([x, y])
  ctx.scale = r => radii.push(r)
  ctx.createRadialGradient = () => ({ addColorStop() {} })
  ctx.fillRect = () => strengths.push(ctx.globalAlpha)
  const landmarks = []
  const a = landmarks[LM.leftAnkle] = { x: 0.2, y: 0.95, visibility: 1 }
  const b = landmarks[LM.rightAnkle] = { x: 0.4, y: 0.95, visibility: 1 }
  const frame = { people: [{ landmarks, id: 7 }], maskIds: [7] }
  const layers = { frame, bodyCanvas: ctx.canvas }
  const draw = (top = 0) => floorShadows(ctx, layers, 150, top, 100, { floor: 97 })
  draw()
  a.y = b.y = 0.8
  draw()
  assert.ok(radii[1] < radii[0] && strengths[1] < strengths[0])
  a.visibility = 0.3
  draw()
  a.visibility = 1
  b.y = 1.01
  draw()
  b.y = 0.95
  draw(60)
  frame.maskIds = []
  draw()
  assert.deepEqual(positions, [[110, 97], [110, 97]])
})

test('standing floors follow each tracker, not a screen line, slot order, jitter or jumps', async () => {
  const { floorShadows } = await shadowRenderer()
  const ctx = fakeCanvas().getContext()
  const floors = []
  ctx.translate = (_, y) => floors.push(Math.round(y))
  ctx.createRadialGradient = () => ({ addColorStop() {} })
  const person = (id, y) => ({ id, landmarks: Array.from({ length: 33 }, () => ({ x: 0.5, y, visibility: 1 })) })
  function draw(timestamp, ...people) {
    floorShadows(ctx, { frame: { people, timestamp }, bodyCanvas: ctx.canvas }, 150, 0, 100, { floor: 'standing' })
  }
  draw(0, person(8, 0.85), person(4, 0.73))
  draw(30, person(4, 0.55), person(8, 0.84))
  draw(500, person(4, 0.60), person(8, 0.65))
  draw(550, person(4, 0.73), person(8, 0.85))
  assert.deepEqual(floors, [87, 75, 75, 87, 75, 87, 75, 87])
})

test('the object model runs every 100 to 200 ms: a quarter of the time, never starved', () => {
  assert.equal(objectInterval(0), MIN_OBJECT_MS)
  assert.equal(objectInterval(10), MIN_OBJECT_MS)
  assert.equal(objectInterval(40), 160)
  assert.equal(objectInterval(120), MAX_OBJECT_MS)
  // Two runs fit in the gap a hold survives (OBJECT_GAP_MS in modes/showfind/ShowFindState)
  assert.ok(MAX_OBJECT_MS * 2 < 450)
})

/** fetch of the model file: counts the downloads. */
let downloads = 0
globalThis.fetch = async () => {
  downloads++
  return new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'content-length': '4' } })
}

test('the pose model is built once, with the options of the first game', async () => {
  const calls = globalThis.mpCalls
  calls.create.length = calls.setOptions.length = 0
  downloads = 0
  const pose = new PoseDetector('lite')
  // Avatar mode chose no masks before any game: the first build takes it
  await pose.setMasks(false)
  assert.equal(calls.create.length, 0)
  await pose.configure(1, true, false)
  assert.deepEqual(calls.create, [{ numPoses: 2, masks: false }])
  assert.deepEqual(calls.setOptions, [])
  assert.equal(downloads, 1)
  // The same game again: nothing to rebuild
  await pose.configure(1, true, false)
  assert.deepEqual(calls.setOptions, [])
  // A game for 4 in Camera mode: one rebuild for both changes
  await pose.configure(4, true, true)
  assert.deepEqual(calls.setOptions, [{ numPoses: 4, outputSegmentationMasks: true }])
  assert.equal(pose.numPoses, 4)
})

test('the pose model file downloads once: a preload while the cards show, none after the build', async () => {
  const calls = globalThis.mpCalls
  calls.create.length = calls.setOptions.length = 0
  downloads = 0
  const pose = new PoseDetector('lite')
  pose.preload()
  pose.preload()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(downloads, 1)
  // Two opens at once (a turn of the phone): one build, with the options of the last one
  await Promise.all([pose.configure(1, true, true), pose.configure(3, false, false)])
  assert.deepEqual(calls.create, [{ numPoses: 3, masks: false }])
  assert.deepEqual(calls.setOptions, [])
  assert.equal(downloads, 1)
  assert.equal(pose.numPoses, 3)
  pose.preload()
  assert.equal(downloads, 1)
})
