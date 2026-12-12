// Unit tests of the player tracking (src/pose/tracking.ts, appearance.ts, players.ts) with
// synthetic camera frames: kids in colored shirts in a small RGBA picture, with or without pose
// masks, through the real tracker (PoseFrameBuilder, smoothing, 200 ms hold like the camera) and
// the shell's player places (PlayerSlots). 30 frames per second; the detections come in a new
// order each frame, like the model's. Runs in seconds, no browser, no camera:
//
//   node --test scripts/tracking.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'tracking-test-'))
const outfile = join(dir, 'tracking.mjs')
buildSync({
  stdin: {
    contents: `export { LM, PoseFrameBuilder } from './src/pose/PoseDetector.ts'
      export { PlayerSlots } from './src/pose/players.ts'
      export { colorFrame, torsoColor } from './src/pose/appearance.ts'`,
    resolveDir: root,
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  logLevel: 'error'
})
const { LM, PoseFrameBuilder, PlayerSlots, colorFrame, torsoColor } = await import(outfile)
rmSync(dir, { recursive: true, force: true })

// ---- The world: a 64 x 48 camera picture (4:3), 30 frames per second

const W = 64
const H = 48
const STEP = 1000 / 30
const NOISE = 0.002

const RED = [200, 40, 40]
const BLUE = [40, 60, 190]
const GREEN = [40, 170, 60]
const SKIN = [220, 180, 150]
const PANTS = [50, 50, 70]

function random(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

/**
 * A kid: body middle `x` (camera widths, mirrored like the points), torso length `torso`
 * (frame heights), shirt color, and `depth` (larger is farther: drawn first, covered by the nearer).
 */
function kid(name, shirt, torso = 0.25, depth = 1) {
  return { name, shirt, torso, depth, x: 0.5, seen: true, visibility: 1 }
}

const TOP = 0.3
const half = (k) => 0.22 * k.torso

/** The 33 points of a kid; the torso points get the kid's visibility (how sure the model is). */
function points(k, rand) {
  const t = k.torso
  const cx = k.x
  const at = (x, y, visibility = k.visibility) => ({
    x: x + (rand() * 2 - 1) * NOISE, y: y + (rand() * 2 - 1) * NOISE, z: 0, visibility
  })
  const lm = Array.from({ length: 33 }, () => at(cx, TOP - 0.4 * t))
  lm[LM.nose] = at(cx, TOP - 0.4 * t)
  lm[LM.leftShoulder] = at(cx - half(k), TOP)
  lm[LM.rightShoulder] = at(cx + half(k), TOP)
  lm[LM.leftHip] = at(cx - half(k) * 0.8, TOP + t)
  lm[LM.rightHip] = at(cx + half(k) * 0.8, TOP + t)
  lm[LM.leftElbow] = at(cx - half(k) - 0.01, TOP + 0.6 * t)
  lm[LM.rightElbow] = at(cx + half(k) + 0.01, TOP + 0.6 * t)
  lm[LM.leftWrist] = at(cx - half(k) - 0.02, TOP + 1.1 * t)
  lm[LM.rightWrist] = at(cx + half(k) + 0.02, TOP + 1.1 * t)
  lm[LM.leftKnee] = at(cx - half(k) * 0.8, TOP + 1.9 * t)
  lm[LM.rightKnee] = at(cx + half(k) * 0.8, TOP + 1.9 * t)
  lm[LM.leftAnkle] = at(cx - half(k) * 0.8, TOP + 2.7 * t)
  lm[LM.rightAnkle] = at(cx + half(k) * 0.8, TOP + 2.7 * t)
  return lm
}

/**
 * The camera picture of the kids (not mirrored, like the camera) in a gray room whose light
 * changes, and each kid's pose mask: the pixels where that kid is in view.
 */
function paint(kids, light, rand) {
  const pixels = new Uint8ClampedArray(W * H * 4)
  const owner = new Int8Array(W * H).fill(-1)
  for (let i = 0; i < W * H; i++) {
    const v = 120 + rand() * 20
    pixels[i * 4] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = v * light
    pixels[i * 4 + 3] = 255
  }
  const order = kids.map((k, i) => i).sort((a, b) => kids[b].depth - kids[a].depth)
  for (const i of order) {
    const k = kids[i]
    const t = k.torso
    const left = Math.floor((1 - k.x - half(k) * 1.15) * W)
    const right = Math.ceil((1 - k.x + half(k) * 1.15) * W)
    for (let y = Math.floor((TOP - 0.6 * t) * H); y < Math.min(H, (TOP + 2.7 * t) * H); y++) {
      const ny = y / H
      const color = ny < TOP - 0.05 * t ? SKIN : ny < TOP + t ? k.shirt : PANTS
      for (let x = Math.max(0, left); x < Math.min(W, right); x++) {
        const at = y * W + x
        const shade = light * (0.9 + rand() * 0.2)
        pixels[at * 4] = color[0] * shade
        pixels[at * 4 + 1] = color[1] * shade
        pixels[at * 4 + 2] = color[2] * shade
        owner[at] = i
      }
    }
  }
  const masks = kids.map((k, i) => {
    const data = new Float32Array(W * H)
    for (let at = 0; at < W * H; at++) data[at] = owner[at] === i ? 0.9 : 0.05
    return { data, width: W, height: H }
  })
  return { frame: colorFrame(pixels, W, H), masks }
}

/**
 * Runs a scene: `move(t)` places the kids for time t (ms). Kids with `seen` false are not
 * detected (hidden). `places` kids are the players, numbered left to right before the round.
 * Returns per frame the kid in each player place, and each kid's tracker ids.
 */
function run(kids, ms, move, { masks = true, colors = true, places = kids.length, seed = 1 } = {}) {
  const rand = random(seed)
  const frames = new PoseFrameBuilder({ smooth: true, holdMs: 200 })
  frames.maxPeople = Math.max(2, places)
  const slots = new PlayerSlots()
  slots.reset(places)
  const owner = new Map()
  const ids = new Map(kids.map((k) => [k.name, new Set()]))
  const log = []
  let wrong = 0
  let missing = 0
  for (let t = 0; t <= ms; t += STEP) {
    move(t)
    const light = 1 + 0.25 * Math.sin(t / 1500)
    const { frame, masks: kidMasks } = paint(kids, light, rand)
    // The model gives the people in no fixed order
    const shown = kids.map((k, i) => i).filter((i) => kids[i].seen).sort(() => rand() - 0.5)
    const people = shown.map((i) => {
      const lm = points(kids[i], rand)
      owner.set(lm, kids[i])
      return lm
    })
    const read = colors ? (lm, i, out) => torsoColor(lm, frame, masks ? kidMasks[shown[i]] : null, out) : null
    const result = frames.build(people, t, read)
    for (const person of result.people) ids.get(owner.get(person.rawLandmarks).name).add(person.id)
    const players = slots.update(result.people, t)
    if (t === 0) slots.lock()
    const row = players.map((p) => (p ? owner.get(p.rawLandmarks).name : null))
    for (let i = 0; i < places; i++) {
      if (row[i] === null) missing++
      else if (row[i] !== kids[i].name) wrong++
    }
    log.push({ t, row })
  }
  return { wrong, missing, ids, log }
}

const lerp = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k))

// ---- The scenes

/**
 * Red and Blue walk toward each other, Blue behind Red (unsure while Red covers her), stand on
 * the same spot for 0.8 s, then walk on past each other. Same torso size: only the colors tell
 * them apart on the spot.
 */
function hug(red, blue) {
  return (t) => {
    red.x = t < 1500 ? lerp(0.25, 0.5, t / 1500) : lerp(0.5, 0.75, (t - 2300) / 1500)
    blue.x = t < 1500 ? lerp(0.75, 0.5, t / 1500) : lerp(0.5, 0.25, (t - 2300) / 1500)
    blue.visibility = Math.abs(red.x - blue.x) < 0.1 ? 0.35 : 1
  }
}

for (const masks of [true, false]) {
  const how = masks ? 'with masks' : 'Lite, no masks'

  test(`two kids who cross and stand on one spot keep their colors (${how})`, () => {
    for (let seed = 1; seed <= 5; seed++) {
      const red = kid('red', RED)
      const blue = kid('blue', BLUE, 0.25, 2)
      const { wrong, missing, ids } = run([red, blue], 5000, hug(red, blue), { masks, seed })
      assert.equal(wrong, 0, `seed ${seed}: frames with a player on the wrong kid`)
      assert.equal(missing, 0, `seed ${seed}: frames with a player missing`)
      assert.equal(ids.get('red').size, 1, `seed ${seed}: Red kept one tracker id`)
      assert.equal(ids.get('blue').size, 1, `seed ${seed}: Blue kept one tracker id`)
    }
  })

  test(`a kid hidden for 1 s comes back with the same color (${how})`, () => {
    // Blue walks behind Red, is hidden for 1 s, and comes out on the other side
    const red = kid('red', RED)
    const blue = kid('blue', BLUE, 0.24, 2)
    const { wrong, ids, log } = run([red, blue], 4000, (t) => {
      red.x = 0.4
      blue.x = t < 1000 ? lerp(0.7, 0.45, t / 1000) : t < 2000 ? 0.4 : lerp(0.35, 0.15, (t - 2000) / 1000)
      blue.seen = t < 1000 || t >= 2000
    }, { masks })
    assert.equal(wrong, 0, 'frames with a player on the wrong kid')
    assert.equal(ids.get('blue').size, 1, 'Blue came back with her own tracker id')
    assert.equal(log.at(-1).row[1], 'blue', 'Blue has her place at the end')
  })

  test(`two kids hidden for 1 s who swap places come back with their own colors (${how})`, () => {
    // Somebody walks in front of the camera; meanwhile the kids swap places
    const red = kid('red', RED)
    const blue = kid('blue', BLUE)
    const { wrong, ids, log } = run([red, blue], 3000, (t) => {
      const swapped = t >= 1500
      red.x = swapped ? 0.62 : 0.38
      blue.x = swapped ? 0.38 : 0.62
      red.seen = blue.seen = t < 1000 || t >= 2000
    }, { masks })
    assert.equal(wrong, 0, 'frames with a player on the wrong kid')
    assert.deepEqual(log.at(-1).row, ['red', 'blue'], 'each kid has their place at the end')
    assert.equal(ids.get('red').size, 1, 'Red kept one tracker id')
    assert.equal(ids.get('blue').size, 1, 'Blue kept one tracker id')
  })

  test(`a low-presence kid next to a sure one is kept (${how})`, () => {
    // Blue stands close to Red (shoulder to shoulder) and the model is unsure of her all along
    const red = kid('red', RED)
    const blue = kid('blue', BLUE)
    blue.visibility = 0.3
    const { wrong, missing, ids } = run([red, blue], 3000, (t) => {
      red.x = 0.45 + 0.02 * Math.sin(t / 300)
      blue.x = 0.55 + 0.02 * Math.sin(t / 400)
    }, { masks })
    assert.equal(missing, 0, 'frames without Blue')
    assert.equal(wrong, 0, 'frames with a player on the wrong kid')
    assert.equal(ids.get('blue').size, 1, 'Blue kept one tracker id')
  })

  test(`a new kid who walks in gets a new track, not the one of a kid who just left (${how})`, () => {
    // Blue walks out on the right; right after, Green walks in where Blue went out
    const red = kid('red', RED)
    const blue = kid('blue', BLUE)
    const green = kid('green', GREEN)
    const { ids } = run([red, blue, green], 3000, (t) => {
      red.x = 0.3
      blue.x = t < 800 ? lerp(0.7, 0.92, t / 800) : 1.2
      blue.seen = t < 800
      green.x = t < 1200 ? 1.2 : lerp(0.95, 0.75, (t - 1200) / 1000)
      green.seen = t >= 1200
    }, { masks, places: 2 })
    const [greenId] = ids.get('green')
    assert.equal(ids.get('green').size, 1)
    assert.ok(!ids.get('blue').has(greenId) && !ids.get('red').has(greenId), 'Green has a tracker id of her own')
  })
}

test('two kids in the same shirt color keep their colors by position', () => {
  for (let seed = 1; seed <= 5; seed++) {
    // They walk past each other without a stop; the one behind is unsure while covered
    const a = kid('a', RED)
    const b = kid('b', RED, 0.24, 2)
    const { wrong, missing } = run([a, b], 3500, (t) => {
      a.x = lerp(0.2, 0.8, t / 3000)
      b.x = lerp(0.8, 0.2, t / 3000)
      b.visibility = Math.abs(a.x - b.x) < 0.1 ? 0.35 : 1
    }, { seed })
    assert.equal(wrong, 0, `seed ${seed}: frames with a player on the wrong kid`)
    assert.equal(missing, 0, `seed ${seed}: frames with a player missing`)
  }
})

test('an unsure copy of a kid, on top of that kid, makes no new track', () => {
  const rand = random(3)
  const frames = new PoseFrameBuilder({ smooth: true, holdMs: 200 })
  const red = kid('red', RED)
  const copy = kid('copy', RED)
  red.x = 0.5
  copy.x = 0.505
  copy.visibility = 0.3
  for (let t = 0; t < 1000; t += STEP) {
    const result = frames.build([points(red, rand), points(copy, rand)], t)
    assert.equal(result.people.length, 1, `at ${Math.round(t)} ms`)
  }
})

test('the tracking costs well under 1 ms per frame for 4 kids', () => {
  const kids = [kid('red', RED), kid('blue', BLUE, 0.24, 2), kid('green', GREEN, 0.23, 3), kid('pink', [220, 90, 160], 0.26)]
  const rand = random(5)
  const frames = new PoseFrameBuilder({ smooth: true, holdMs: 200 })
  frames.maxPeople = 4
  // The pictures are made before the clock runs; the reads of every frame count
  const scene = []
  for (let t = 0; t < 20_000; t += STEP) {
    kids.forEach((k, i) => {
      // Walking back and forth across each other
      k.x = 0.5 + 0.35 * Math.sin(t / (900 + 250 * i) + i)
      k.visibility = 1
    })
    const { frame, masks } = paint(kids, 1, rand)
    scene.push({ t, frame, masks, people: kids.map((k) => points(k, rand)) })
  }
  let reads = 0
  const times = []
  for (const { t, frame, masks, people } of scene) {
    const start = performance.now()
    frames.build(people, t, (lm, i, out) => (reads++, torsoColor(lm, frame, masks[i], out)))
    times.push(performance.now() - start)
  }
  // Worst case of the color reads: all 4 kids on every frame, with the brightness of the picture
  const out = new Float32Array(3)
  const start = performance.now()
  for (const { frame, masks, people } of scene) {
    const again = colorFrame(frame.pixels, W, H)
    for (let i = 0; i < 4; i++) torsoColor(people[i], again, masks[i], out)
  }
  const readMs = (performance.now() - start) / scene.length
  times.sort((a, b) => a - b)
  const mean = times.reduce((s, x) => s + x, 0) / times.length
  const p95 = times[Math.floor(times.length * 0.95)]
  console.log(`  tracking ${mean.toFixed(3)} ms per frame (p95 ${p95.toFixed(3)}), ${reads} color reads in ${times.length} frames; ` +
    `4 color reads every frame ${readMs.toFixed(3)} ms`)
  assert.ok(mean < 0.3, `tracking takes ${mean.toFixed(3)} ms per frame`)
  assert.ok(readMs < 0.2, `4 color reads take ${readMs.toFixed(3)} ms per frame`)
})
