// Unit tests for the wait before the hands can press a button on the game-over panel
// (src/game/readyGate.ts), so a child who still flaps or cheers does not start the next round
// at once. Runs in a second, no browser:
//
//   node --test scripts/ready.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { DOWN_MS, LOCK_MS, ReadyGate } from '../src/game/readyGate.ts'

const FRAME_MS = 33

/** Runs the gate from 0 to `until` ms, one pose frame each FRAME_MS; `down(t)` says whether the hands are down. Returns the first ready time, or null. */
function readyAt(down, until = 10_000, gate = new ReadyGate()) {
  gate.close(0)
  for (let t = 0; t <= until; t += FRAME_MS) {
    if (gate.update(down(t), t) === 'ready') return t
  }
  return null
}

test('hands down the whole time: nothing works before LOCK_MS, then at once', () => {
  const at = readyAt(() => true)
  assert.ok(at >= LOCK_MS && at < LOCK_MS + FRAME_MS, `ready at ${at}`)
})

test('hands up the whole time (cheering): the gate stays closed', () => {
  assert.equal(readyAt(() => false), null)
})

test('a child who keeps flapping (arms down for 300 ms of each 600 ms) never restarts', () => {
  assert.equal(readyAt((t) => t % 600 < 300), null)
})

test('flapping, then arms down from 4 s: ready DOWN_MS later', () => {
  const at = readyAt((t) => t >= 4000 || t % 600 < 300)
  assert.ok(at >= 4000 + DOWN_MS && at < 4000 + DOWN_MS + 2 * FRAME_MS, `ready at ${at}`)
})

test('hands down during the wait, then up after it: the hands must go down again', () => {
  const at = readyAt((t) => t < 2000 || t >= 3500)
  assert.ok(at >= 3500 + DOWN_MS, `ready at ${at}`)
})

test('the states: locked, then lower while the hands are up, then ready', () => {
  const gate = new ReadyGate()
  gate.close(1000)
  assert.equal(gate.update(true, 1000), 'locked')
  assert.equal(gate.update(false, 1000 + LOCK_MS), 'lower')
  assert.equal(gate.update(true, 1000 + LOCK_MS + 100), 'lower')
  assert.equal(gate.update(true, 1000 + LOCK_MS + 100 + DOWN_MS), 'ready')
  // Once open, it stays open: the hands play the panel as before
  assert.equal(gate.update(false, 1000 + LOCK_MS + 200 + DOWN_MS), 'ready')
})

test('clear() opens the gate at once (another panel, the hands-free buttons off)', () => {
  const gate = new ReadyGate()
  gate.close(0)
  gate.clear()
  assert.equal(gate.update(false, 10), 'ready')
  assert.equal(gate.isOpen, true)
})
