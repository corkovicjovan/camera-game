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

test('Avatar mode fills no layer and shows no camera pixel', () => {
  for (const game of GAMES) {
    assert.deepEqual(layerPlan({ ...game, ...MODES.avatar }), { source: 'none', camera: false }, game.name)
  }
})
