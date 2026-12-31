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

async function bundle(name, contents) {
  const outfile = join(dir, `${name}.mjs`)
  await build({
    stdin: { contents, resolveDir: root, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    logLevel: 'error',
    define: { 'import.meta.env.BASE_URL': '"/"', __MEDIAPIPE_VERSION__: '"test"' },
    plugins: [mediapipeStub]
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
    createLinearGradient: () => ({ addColorStop() {} }),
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
  PoseDetector, BodySegmenter, MaskPicture, floorShadows, lightFromAbove, playerLayers, LM
} = await bundle('perf', `
  export { ResolutionGovernor, createLayer, releaseLayers } from './src/renderer/canvas.ts'
  export { splitAlpha, MadeCache } from './src/renderer/tint.ts'
  export { drawBody, floorShadows, lightFromAbove } from './src/renderer/body.ts'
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

test('scene light fades from above and cannot fill transparent background pixels', () => {
  const ctx = fakeCanvas().getContext()
  const stops = []
  ctx.createLinearGradient = (...args) => {
    assert.deepEqual(args, [0, 0, 0, 480])
    return { addColorStop: (at, color) => stops.push([at, color]) }
  }
  lightFromAbove(ctx, '#FFDD99', 640, 480)
  assert.equal(ctx.globalCompositeOperation, 'source-atop')
  assert.deepEqual(stops, [[0, '#FFDD9926'], [1, '#FFDD9900']])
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
  assert.deepEqual(draw(0, '#88AAFF'), [240], 'new scene light repaints the composite only')
  drawBody(screen, playerLayers(layers, 0), 100, 0, 170, 'white', '#88AAFF')
  assert.equal(draws.at(-1).source.width, 330, 'small lanes use half resolution plus five pixels of padding per side')
  layers.frame.maskIds = [8]
  assert.equal(playerLayers(layers, 0), null, 'no mixed pair on a missing mask')
  layers.updateFromWorker(null, {}, 301)
  assert.equal(layers.maskAtlas, null)
  assert.equal(playerLayers({ frame: { people: [blue, pink] } }, 0), null, 'Lite and Party have no atlas')
})

test('shadows stay on the floor and shrink in the air; no shadow for lost or cropped ankles', () => {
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
