// Unit tests of "Paint my shirt" and "Team shirts" (src/segmentation/clothes.ts and
// clothesSplit.ts, the choices in src/game/settings.ts). Sample masks stand in for the Selfie
// Multiclass model and the pose model: only the clothes get paint, never skin, face or hair;
// two pose masks split the clothes per kid, and each kid gets their player color; the clothes
// model runs at most on every 4th model run and at most a third of the time; and with both
// switches off the model is not requested. Runs in a second, no browser, no camera, no model:
//
//   node --test scripts/shirts.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'
import { MODELS } from './models.mjs'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'shirts-test-'))
const outfile = join(dir, 'shirts.mjs')
buildSync({
  stdin: {
    contents: `export * from './src/segmentation/clothes.ts'
      export * from './src/segmentation/clothesSplit.ts'
      export { DEFAULT_SETTINGS, parseSettings, shirtPaint, SHIRT_COLORS } from './src/game/settings.ts'
      export { meta as duelMeta } from './src/modes/duel/meta.ts'
      export { meta as volleyMeta } from './src/modes/volley/meta.ts'
      export { LM, LANDMARK_COUNT } from './src/pose/PoseDetector.ts'
      export { PLAYER_COLORS } from './src/renderer/playerMarks.ts'`,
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
const shirts = await import(outfile)
rmSync(dir, { recursive: true, force: true })
const {
  CLOTHES, CLOTHES_EVERY, CLOTHES_GAP, ClothesRate, DEFAULT_SETTINGS, FILL, LANDMARK_COUNT, LM, PLAYER_COLORS, SELFIE_CLASSES,
  SHIRT_COLORS, duelMeta, ownerIds, ownerPaint, packColor, parseSettings, shirtPaint, splitClothes, volleyMeta, wantsClothes,
  writePaint
} = shirts

const [BG, HAIR, SKIN, FACE, CLOTH, OTHER] = [0, 1, 2, 3, 4, 5]
const WHITE = 0xffffffff

/** A category mask from rows of class letters: . background, h hair, s body skin, f face skin, c clothes, o others. */
function classes(rows) {
  const code = { '.': BG, h: HAIR, s: SKIN, f: FACE, c: CLOTH, o: OTHER }
  const width = rows[0].length
  const values = new Uint8Array(width * rows.length)
  rows.forEach((row, y) => [...row].forEach((letter, x) => { values[y * width + x] = code[letter] }))
  return { width, height: rows.length, values }
}

/** A pose mask from rows of digits: the confidence of the person, 0-9 as 0 to 0.9. */
function person(rows) {
  const mask = new Float32Array(rows[0].length * rows.length)
  rows.forEach((row, y) => [...row].forEach((digit, x) => { mask[y * row.length + x] = Number(digit) / 10 }))
  return mask
}

/** The owner map as rows of digits, to compare with the picture. */
function owners(map) {
  const rows = []
  for (let y = 0; y < map.height; y++) rows.push([...map.owner.subarray(y * map.width, (y + 1) * map.width)].join(''))
  return rows
}

/** A tracked person with the torso at (x, y) of the picture (not mirrored), as the pose frame gives it (mirrored). */
function tracked(id, x, y) {
  const landmarks = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 1 - x, y, z: 0, visibility: 0.9 }))
  for (const i of [LM.leftShoulder, LM.rightShoulder]) landmarks[i] = { x: 1 - x, y: y - 0.1, z: 0, visibility: 0.9 }
  for (const i of [LM.leftHip, LM.rightHip]) landmarks[i] = { x: 1 - x, y: y + 0.1, z: 0, visibility: 0.9 }
  return { id, landmarks }
}

// One kid in the middle of an 8 x 6 picture: hair on top, the face, the shirt with bare arms, the
// legs in body skin, and a toy ("others") in the hand
const KID = classes([
  '...hh...',
  '...ff...',
  '.scccso.',
  '.scccs..',
  '..cccc..',
  '..s..s..'
])
const KID_MASK = person([
  '00099000',
  '00099000',
  '09999990',
  '09999900',
  '00999900',
  '00900900'
])

test('the model classes are those of Selfie Multiclass, clothes is class 4', () => {
  assert.deepEqual([...SELFIE_CLASSES], ['background', 'hair', 'body-skin', 'face-skin', 'clothes', 'others'])
  assert.equal(CLOTHES, 4)
})

test('only the clothes get paint: skin, face, hair, a toy and the room stay as they are', () => {
  const map = splitClothes(KID, [KID_MASK], 8, 6)
  assert.deepEqual(owners(map), [
    '00000000',
    '00000000',
    '00111000',
    '00111000',
    '00111100',
    '00000000'
  ])
  const fill = new Uint32Array(map.owner.length)
  writePaint(map.owner, ownerPaint([7], { fill: { pattern: 'stars', color: '#B57BFF' }, team: null }), fill, null)
  for (let i = 0; i < fill.length; i++) {
    const kind = KID.values[i]
    if (kind === CLOTH) assert.equal(fill[i], WHITE, `pixel ${i} is clothes and gets the paint`)
    else assert.equal(fill[i], 0, `pixel ${i} is ${SELFIE_CLASSES[kind]} and keeps the camera picture`)
  }
})

test('clothes on nobody (a jacket on a chair) get no paint', () => {
  const chair = classes(['cc......', 'cc......'])
  const map = splitClothes(chair, [person(['00000099', '00000099'])], 8, 2)
  assert.ok(map.owner.every((owner) => owner === 0))
  assert.ok(Number.isNaN(map.centers[0]), 'no clothes, no middle')
})

test('a category mask of another size than the pose masks is read at the same places', () => {
  // The model mask is half the size: each of its pixels covers 2 x 2 pose pixels
  const small = classes(['.c..', '.c..'])
  const map = splitClothes(small, [person(['99999999', '99999999', '99999999', '99999999'])], 8, 4)
  assert.deepEqual(owners(map), ['00110000', '00110000', '00110000', '00110000'])
})

// Two kids side by side, Blue on the left of the screen, Pink on the right. The picture is not
// mirrored, so the kid on the left of the screen is on the right of the picture
const TWO = classes([
  '.hh..hh.',
  '.ff..ff.',
  'cccccccc',
  'cccccccc'
])
const RIGHT_KID = person(['00000990', '00000990', '00009999', '00009999'])
const LEFT_KID = person(['09900000', '09900000', '99990000', '99990000'])

test('two pose masks split the clothes per kid, the surer mask wins where they touch', () => {
  // Where the kids touch both masks are sure, one more than the other
  const right = person(['00000990', '00000990', '00009999', '00079999'])
  const left = person(['09900000', '09900000', '99990000', '99996000'])
  // The pose model lists the kid on the right of the picture first
  const map = splitClothes(TWO, [right, left], 8, 4)
  assert.deepEqual(owners(map), [
    '00000000',
    '00000000',
    '22221111',
    '22221111'
  ])
  // The middle of the clothes of each mask, in picture widths and heights
  assert.ok(map.centers[0] > 0.5 && map.centers[2] < 0.5, 'mask 0 is on the right of the picture, mask 1 on the left')
})

test('each kid gets their player color by tracker id, whatever the order of the masks and the people', () => {
  const map = splitClothes(TWO, [RIGHT_KID, LEFT_KID], 8, 4)
  // The pose frame sorts people left to right on screen: Blue (id 11) is on the right of the picture
  const blue = tracked(11, 0.75, 0.75)
  const pink = tracked(22, 0.25, 0.75)
  for (const people of [[blue, pink], [pink, blue]]) assert.deepEqual(ownerIds(map, people), [11, 22])

  const team = (id) => ({ 11: PLAYER_COLORS[0], 22: PLAYER_COLORS[1] })[id] ?? null
  const kinds = ownerPaint([11, 22], { fill: null, team })
  const pixels = new Uint32Array(map.owner.length)
  writePaint(map.owner, kinds, null, pixels)
  const BLUE = packColor(PLAYER_COLORS[0])
  const PINK = packColor(PLAYER_COLORS[1])
  for (let i = 0; i < pixels.length; i++) {
    const expected = map.owner[i] === 1 ? BLUE : map.owner[i] === 2 ? PINK : 0
    assert.equal(pixels[i], expected, `pixel ${i}`)
  }
  // The faces and the hair of both kids stay clear
  for (let i = 0; i < 16; i++) assert.equal(pixels[i], 0)
})

test('a person who is no player gets the fill of Paint my shirt, or nothing', () => {
  const team = (id) => (id === 11 ? PLAYER_COLORS[0] : null)
  assert.deepEqual(ownerPaint([11, 33, -1], { fill: { pattern: 'plain', color: '#FF4D5E' }, team }), [packColor(PLAYER_COLORS[0]), FILL, FILL])
  assert.deepEqual(ownerPaint([11, 33, -1], { fill: null, team }), [packColor(PLAYER_COLORS[0]), 0, 0])
})

test('packColor makes an opaque RGBA word of a little-endian device', () => {
  const word = packColor('#4FA3FF')
  assert.equal(word >>> 24, 0xff)
  assert.equal(word & 0xff, 0x4f)
  assert.equal((word >>> 8) & 0xff, 0xa3)
  assert.equal((word >>> 16) & 0xff, 0xff)
})

test('the clothes model runs at most on every 4th model run', () => {
  const rate = new ClothesRate()
  const runs = []
  for (let i = 0; i < 40; i++) {
    const now = i * 33
    if (rate.take(now)) {
      runs.push(i)
      rate.ran(1)
    }
  }
  assert.equal(CLOTHES_EVERY, 4)
  assert.deepEqual(runs, [3, 7, 11, 15, 19, 23, 27, 31, 35, 39])
})

test('a slow clothes model waits twice its time, so it takes at most a third of the time', () => {
  for (const ms of [70, 220]) {
    const rate = new ClothesRate()
    let busy = 0
    let first = -1
    let last = -Infinity
    for (let now = 0; now < 10000; now += 33) {
      if (!rate.take(now)) continue
      assert.ok(now - last >= ms * (1 + CLOTHES_GAP), `${ms} ms: a run at ${now} only ${now - last} ms after the last`)
      if (first < 0) first = now
      last = now
      rate.ran(ms)
      busy += ms
    }
    // From the first run to the earliest time of the next one
    const span = last + ms * (1 + CLOTHES_GAP) - first
    assert.ok(busy > ms)
    assert.ok(busy / span <= 1 / 3, `${ms} ms: busy ${(busy / span * 100).toFixed(0)} % of the time`)
  }
})

test('a new start of the vision loop counts again from the start', () => {
  const rate = new ClothesRate()
  for (let i = 0; i < 4; i++) rate.take(i)
  rate.ran(500)
  rate.reset()
  const runs = [0, 1, 2, 3].map((i) => rate.take(10 + i))
  assert.deepEqual(runs, [false, false, false, true])
})

const team = (id) => (id === 1 ? PLAYER_COLORS[0] : null)

test('both switches off (the default): no paint, so the clothes model is not requested', () => {
  assert.equal(DEFAULT_SETTINGS.shirt, false)
  assert.equal(DEFAULT_SETTINGS.teamShirts, false)
  for (const teamGame of [false, true]) {
    const paint = shirtPaint(DEFAULT_SETTINGS, teamGame, team)
    assert.equal(paint, null)
    assert.equal(wantsClothes(paint, false, true), false)
  }
})

test('Team shirts on: only the games with teams paint, and only the team colors', () => {
  const value = { ...DEFAULT_SETTINGS, teamShirts: true }
  assert.equal(shirtPaint(value, false, team), null, 'a game without teams does not load the model')
  const paint = shirtPaint(value, true, team)
  assert.equal(paint.fill, null)
  assert.equal(paint.team, team)
  assert.equal(wantsClothes(paint, false, true), true)
})

test('Paint my shirt on: every game paints, with the chosen color and pattern', () => {
  const value = { ...DEFAULT_SETTINGS, shirt: true, shirtColor: 'green', shirtPattern: 'stripes' }
  const paint = shirtPaint(value, false, team)
  assert.deepEqual(paint.fill, { pattern: 'stripes', color: SHIRT_COLORS.green })
  assert.equal(paint.team, null)
  assert.equal(wantsClothes(paint, false, true), true)
})

test('the model does not run in Lite, nor in Shadow or Avatar mode', () => {
  const paint = shirtPaint({ ...DEFAULT_SETTINGS, shirt: true, teamShirts: true }, true, team)
  assert.equal(wantsClothes(paint, true, true), false, 'Lite')
  assert.equal(wantsClothes(paint, false, false), false, 'no camera picture on screen')
  assert.equal(wantsClothes(undefined, false, true), false, 'a game that asks for nothing')
})

test('the saved shirt choices read back, and broken values give the defaults', () => {
  const back = parseSettings(JSON.stringify({ shirt: true, shirtColor: 'pink', shirtPattern: 'rainbow', teamShirts: true }))
  assert.deepEqual([back.shirt, back.shirtColor, back.shirtPattern, back.teamShirts], [true, 'pink', 'rainbow', true])
  const broken = parseSettings(JSON.stringify({ shirt: 'yes', shirtColor: 'toString', shirtPattern: 'dots', teamShirts: 1 }))
  assert.deepEqual(
    [broken.shirt, broken.shirtColor, broken.shirtPattern, broken.teamShirts],
    [false, DEFAULT_SETTINGS.shirtColor, DEFAULT_SETTINGS.shirtPattern, false]
  )
})

test('Balloon Battle and Beach Volley are the 2-player games with team shirts', () => {
  for (const meta of [duelMeta, volleyMeta]) {
    assert.equal(meta.teamShirts, true, meta.id)
    assert.equal(meta.players, 2, meta.id)
  }
})

test('the clothes model is self-hosted, Apache-2.0, at a path with its version', () => {
  const model = MODELS.find((entry) => entry.file.includes('selfie_multiclass_256x256'))
  assert.ok(model)
  assert.equal(model.license, 'Apache-2.0')
  assert.match(model.file, /^models\/image_segmenter\/selfie_multiclass_256x256\/float32\/1\//)
  assert.equal(model.source, `https://storage.googleapis.com/mediapipe-models/${model.file.slice('models/'.length)}`)
})
