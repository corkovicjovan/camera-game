// Unit tests for where the camera models run (src/vision/visionPath.ts): in the worker, on the
// CPU in the worker, or on the main thread, and the rule that drops a camera frame while the
// worker is busy. Runs in a second, no browser:
//
//   node --test scripts/vision.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { chooseVisionPath, FrameGate, workerDelegate } from '../src/vision/visionPath.ts'

const ALL = { worker: true, offscreenCanvas: true, imageBitmap: true }

test('a browser with Worker, OffscreenCanvas and createImageBitmap runs the models in the worker', () => {
  assert.deepEqual(chooseVisionPath(null, ALL), { path: 'worker', reason: '' })
})

test('?vision=main forces the main thread, also where the worker would run', () => {
  assert.deepEqual(chooseVisionPath('main', ALL), { path: 'main', reason: '?vision=main' })
})

test('other ?vision= values do not change the choice', () => {
  assert.equal(chooseVisionPath('worker', ALL).path, 'worker')
  assert.equal(chooseVisionPath('', ALL).path, 'worker')
})

test('a browser without one of the three APIs (old Safari, iOS 15) keeps the main thread', () => {
  for (const missing of ['worker', 'offscreenCanvas', 'imageBitmap']) {
    const choice = chooseVisionPath(null, { ...ALL, [missing]: false })
    assert.equal(choice.path, 'main', missing)
    assert.ok(choice.reason.length > 0, `${missing}: the stats name the reason`)
  }
})

test('the worker runs the models on the GPU with WebGL2, on its CPU without', () => {
  assert.equal(workerDelegate(true), 'GPU')
  assert.equal(workerDelegate(false), 'CPU')
})

test('a camera frame that comes while the worker is busy is dropped, not queued', () => {
  const gate = new FrameGate()
  assert.equal(gate.tryStart(), true)
  assert.equal(gate.tryStart(), false)
  assert.equal(gate.tryStart(), false)
  assert.equal(gate.sent, 1)
  assert.equal(gate.dropped, 2)
  gate.done()
  assert.equal(gate.tryStart(), true, 'the next frame after the result goes')
  assert.equal(gate.sent, 2)
})

test('a frame that never reached the worker frees the gate', () => {
  const gate = new FrameGate()
  gate.tryStart()
  gate.done()
  assert.equal(gate.isBusy, false)
  assert.equal(gate.tryStart(), true)
})

test('a slow worker (one result per three camera frames) gets every third frame', () => {
  const gate = new FrameGate()
  const sentAt = []
  for (let frame = 0; frame < 9; frame++) {
    if (gate.tryStart()) sentAt.push(frame)
    if (frame % 3 === 2) gate.done()
  }
  assert.deepEqual(sentAt, [0, 3, 6])
  assert.equal(gate.dropped, 6)
})
