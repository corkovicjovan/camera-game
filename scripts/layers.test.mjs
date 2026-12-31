// Unit tests for the plan that fills the players' layers (src/vision/layerPlan.ts). Runs in a
// second, no browser:
//
//   node --test scripts/layers.test.mjs
//
// The rule: during play, the camera picture reaches the screen only cut out with the shape of a
// person or a hand, in every profile and every game kind, so the game scene stays the background.
import assert from 'node:assert/strict'
import test from 'node:test'
import { layerPlan } from '../src/vision/layerPlan.ts'
import { maskSize, writeMasks } from '../src/segmentation/maskPixels.ts'

const MODES = {
  camera: { masks: true, camera: true },
  shadow: { masks: true, camera: false },
  avatar: { masks: false, camera: false }
}
const GAMES = [
  { name: 'full profile', runPose: true, lite: false, source: 'mask' },
  { name: 'Lite profile', runPose: true, lite: true, source: 'body-figure' },
  { name: 'hands-only game', runPose: false, lite: false, source: 'hand-figure' },
  { name: 'hands-only game in Lite', runPose: false, lite: true, source: 'hand-figure' }
]

test('Camera mode cuts the camera picture with a person or hand shape in every profile', () => {
  for (const game of GAMES) {
    assert.deepEqual(layerPlan({ ...game, ...MODES.camera }), { source: game.source, camera: true }, game.name)
  }
})

test('Shadow mode gets the same shapes, with no camera pixel in them', () => {
  for (const game of GAMES) {
    assert.deepEqual(layerPlan({ ...game, ...MODES.shadow }), { source: game.source, camera: false }, game.name)
  }
})

test('both arms can reach over the middle; even saturated overlap belongs to just the stronger mask', () => {
  const mask = (...scores) => ({ getAsFloat32Array: () => Float32Array.from(scores) })
  const blue = mask(1, 1, 1, 0.8, 0, 0, 0, 0)
  const pink = mask(0, 0, 0, 0.9, 0, 0.5, 1, 1)
  const { width, height, step } = maskSize(4, 2, 2)
  assert.deepEqual([width, height], [4, 4])
  const pixels = new Uint32Array(width * height)
  writeMasks(pixels, [blue, pink], 4, 2, step)
  const alpha = () => Array.from(pixels, p => p >>> 24)
  const first = [255, 255, 255, 0, 0, 0, 0, 0]
  const second = [0, 0, 0, 255, 0, 127, 255, 255]
  assert.deepEqual(alpha(), [...first, ...second])
  writeMasks(pixels, [pink, blue], 4, 2, step)
  assert.deepEqual(alpha(), [...second, ...first], 'a reused buffer has no old arms')
  assert.equal(maskSize(4, 2, 3).height, 2)
  writeMasks(pixels.subarray(0, 8), [blue, pink, blue], 4, 2, step)
  assert.deepEqual(alpha().slice(0, 8), first.map((v, i) => Math.max(v, second[i])), 'groups still use the union')
})

test('Avatar mode fills no layer and shows no camera pixel', () => {
  for (const game of GAMES) {
    assert.deepEqual(layerPlan({ ...game, ...MODES.avatar }), { source: 'none', camera: false }, game.name)
  }
})
