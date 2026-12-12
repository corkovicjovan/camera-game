// Unit tests for the wait before the hands can press a button on the game-over panel
// (src/game/readyGate.ts), so a child who still flaps or cheers does not start the next round
// at once. Runs in a second, no browser:
//
//   node --test scripts/ready.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { DOWN_MS, HANDS_UP_MS, HandsUpHold, HOLD_DRIFT, LOCK_MS, overHead, ReadyGate } from '../src/game/readyGate.ts'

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

// The restart gesture: both hands straight up over the head, held still for HANDS_UP_MS.
// The arms below follow the stick figures of src/vision/SimVision.ts, in shoulder widths
// (upper arm 0.13, forearm 0.12, nose 0.11 above the shoulders, shoulders 0.17 apart, in frame
// heights). An arm angle of 0 points down, PI straight up.
const UPPER = 0.13 / 0.17
const FOREARM = 0.12 / 0.17
const NOSE_Y = -0.11 / 0.17
/** HandsFree.ts RAISE: a wrist this far above its shoulder is raised (the hands are not down). */
const RAISED = -0.03 / 0.17

function wrist(side, angle) {
  return {
    x: side * (0.5 + Math.sin(angle) * UPPER + Math.sin(angle + 0.2) * FOREARM),
    y: Math.cos(angle) * UPPER + Math.cos(angle + 0.2) * FOREARM
  }
}

/**
 * The time of the first restart, or null: the game-over panel opens at 0, `arms(t)` gives the
 * angles of the left and right arm at each pose frame. This is the order of HandsFree.update.
 */
function restartAt(arms, until = 30_000) {
  const gate = new ReadyGate()
  const hold = new HandsUpHold()
  gate.close(0)
  for (let t = 0; t <= until; t += FRAME_MS) {
    const [a, b] = arms(t)
    const left = wrist(-1, a)
    const right = wrist(1, b)
    const down = left.y > RAISED && right.y > RAISED
    if (gate.update(down, t) !== 'ready') {
      hold.reset()
      continue
    }
    if (hold.update(overHead(left, right, NOSE_Y) ? [left, right] : null, t) >= HANDS_UP_MS) return t
  }
  return null
}

test('arms that flap slowly at the sides (the final QA run) never start a new round', () => {
  // The QA pilot of Space Flap: both arms at 1.5 + 1.1 sin(f), f up 0.02 a frame. The arms
  // rest below the shoulders for seconds, then pass over the nose for about 4 s
  for (const from of [0, 1, 2, 3, 4, 5]) {
    let f = from
    assert.equal(restartAt(() => { f += 0.02; const a = 1.5 + Math.sin(f) * 1.1; return [a, a] }, 60_000), null, `phase ${from}`)
  }
})

test('fast flapping never starts a new round', () => {
  let f = 0
  assert.equal(restartAt(() => { f += 0.25; const a = 1.5 + Math.sin(f) * 1.3; return [a, a] }), null)
})

test('hands at the face, or out wide as a cheer, are not hands up', () => {
  assert.equal(restartAt((t) => t < 3000 ? [0.2, 0.2] : [2, 2]), null)
  assert.equal(restartAt((t) => t < 3000 ? [0.2, 0.2] : [2.5, 2.5]), null)
})

test('both hands straight up and held: a new round after HANDS_UP_MS', () => {
  const at = restartAt((t) => t < 3000 ? [0.2, 0.2] : [Math.PI - 0.15, Math.PI - 0.15])
  assert.ok(at >= 3000 + HANDS_UP_MS && at < 3000 + HANDS_UP_MS + 2 * FRAME_MS, `restart at ${at}`)
})

test('a small tremor of the held hands does not start the hold again', () => {
  const at = restartAt((t) => {
    if (t < 3000) return [0.2, 0.2]
    const shake = Math.sin(t / 40) * 0.08
    return [Math.PI - 0.15 + shake, Math.PI - 0.15 - shake]
  })
  assert.ok(at !== null && at < 3000 + HANDS_UP_MS + 2 * FRAME_MS, `restart at ${at}`)
})

test('hands up that wave from side to side never start a new round', () => {
  assert.equal(restartAt((t) => {
    if (t < 3000) return [0.2, 0.2]
    const wave = Math.sin((t / 1000) * 2 * Math.PI) * 0.5
    return [Math.PI - 0.15 + wave, Math.PI - 0.15 - wave]
  }), null)
})

test('HandsUpHold: a move over HOLD_DRIFT starts the hold again; hands down ends it', () => {
  const hold = new HandsUpHold()
  const at = (x) => [{ x: x - 0.5, y: -2 }, { x: x + 0.5, y: -2 }]
  assert.equal(hold.update(at(0), 1000), 0)
  assert.equal(hold.update(at(HOLD_DRIFT * 0.9), 1500), 500)
  assert.equal(hold.update(at(HOLD_DRIFT * 1.1), 1600), 0)
  assert.equal(hold.update(at(HOLD_DRIFT * 1.1), 2000), 400)
  assert.equal(hold.update(null, 2100), -1)
  assert.equal(hold.update(at(0), 2200), 0)
})
