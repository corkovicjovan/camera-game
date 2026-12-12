// Unit tests of Rock Paper Scissors (src/modes/rps) and the thumbs up of the hand-free buttons:
// the gesture of each throw, who wins, best of 5 and the win streak, the fair robot, the left and
// right halves of two players, and the hold time of a thumbs up (src/pose/gestures.ts). Runs in a
// second, no browser, no camera:
//
//   node --test scripts/rps.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'rps-test-'))
const outfile = join(dir, 'rps.mjs')
buildSync({
  stdin: {
    contents: `export * from './src/modes/rps/rules.ts'
      export { RpsState } from './src/modes/rps/RpsState.ts'
      export { LEVELS } from './src/modes/rps/levels.ts'
      export { GestureHold, GESTURES, GAP_MS, THUMB_UP_MS } from './src/pose/gestures.ts'`,
    resolveDir: root,
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  logLevel: 'error'
})
const {
  GAP_MS, GESTURES, GestureHold, LEVELS, outcome, RpsState, splitHands, THROWS, throwOf, THUMB_UP_MS, WINS_NEEDED
} = await import(outfile)
rmSync(dir, { recursive: true, force: true })

const FRAME_MS = 20
/** random() values that make the robot pick each throw (THROWS[floor(r * 3)]). */
const ROBOT = { rock: 0.1, paper: 0.5, scissors: 0.9 }
const GESTURE = { rock: 'Closed_Fist', paper: 'Open_Palm', scissors: 'Victory' }

/** A match with its events; the robot picks `robot` in turn. */
function match({ solo = true, robot = ['rock'] } = {}) {
  const log = []
  let calls = 0
  const random = () => ROBOT[robot[calls++ % robot.length]]
  const events = {
    beat: (beat) => log.push(`beat ${beat}`),
    showHand: (seats) => log.push(`showHand ${seats}`),
    noThrow: (seats) => log.push(`noThrow ${seats}`),
    locked: (seat, pick) => log.push(`locked ${seat} ${pick}`),
    result: (winner) => log.push(`result ${winner}`)
  }
  const state = new RpsState(solo, events, random)
  state.reset(1)
  return { state, log, randomCalls: () => calls }
}

/** Frames until `until()` or the time runs out; each frame shows `gestures()`. */
function run(state, gestures, until, maxMs = 20000) {
  for (let t = 0; t < maxMs && !until(); t += FRAME_MS) {
    state.onHands(gestures())
    state.update(FRAME_MS)
  }
}

/**
 * One throw: the hands show a fist (pumping) in the wait and the count, then each seat's throw
 * from "Shoot!". Ends when the next throw waits, or the match is over.
 */
function playThrow(state, blue, pink = null) {
  const pump = [GESTURE.rock, state.solo ? null : GESTURE.rock]
  const shown = [blue && GESTURE[blue], pink && GESTURE[pink]]
  run(state, () => (state.phase === 'throw' ? shown : pump), () => state.phase === 'reveal')
  assert.equal(state.phase, 'reveal', 'the throw got no result')
  run(state, () => pump, () => state.phase !== 'reveal')
}

test('a fist is rock, an open palm paper, a V scissors; other gestures are no throw', () => {
  assert.equal(throwOf('Closed_Fist'), 'rock')
  assert.equal(throwOf('Open_Palm'), 'paper')
  assert.equal(throwOf('Victory'), 'scissors')
  for (const gesture of GESTURES.filter((g) => !['Closed_Fist', 'Open_Palm', 'Victory'].includes(g))) {
    assert.equal(throwOf(gesture), null, gesture)
  }
  assert.equal(throwOf(null), null)
})

test('rock beats scissors, paper beats rock, scissors beat paper, the same is a tie', () => {
  const table = {
    rock: { rock: 0, paper: -1, scissors: 1 },
    paper: { rock: 1, paper: 0, scissors: -1 },
    scissors: { rock: -1, paper: 1, scissors: 0 }
  }
  for (const a of THROWS) for (const b of THROWS) assert.equal(outcome(a, b), table[a][b], `${a} against ${b}`)
})

test('best of 5: the first to win 3 throws wins, a tie does not count', () => {
  assert.equal(WINS_NEEDED, 3)
  const { state, log } = match({ robot: ['scissors', 'rock', 'paper', 'paper', 'rock', 'scissors', 'scissors'] })
  playThrow(state, 'rock') // rock breaks scissors
  playThrow(state, 'rock') // tie
  playThrow(state, 'scissors') // scissors cut paper
  playThrow(state, 'rock') // paper covers rock
  playThrow(state, 'paper') // paper covers rock
  assert.deepEqual([...state.wins], [3, 1])
  assert.equal(state.ties, 1)
  assert.equal(state.phase, 'over')
  assert.equal(state.winner, 0)
  assert.deepEqual(log.filter((e) => e.startsWith('result')), ['result 0', 'result -1', 'result 0', 'result 1', 'result 0'])
  // The count comes before every throw
  assert.equal(log.filter((e) => e === 'beat 3').length, 5)
})

test('the win streak grows with each match won and goes back to 0 after a lost match', () => {
  // Two matches against scissors, then one against paper; the player always shows rock
  const { state } = match({ robot: [...Array(6).fill('scissors'), ...Array(3).fill('paper')] })
  for (let i = 0; i < 3; i++) playThrow(state, 'rock')
  assert.equal(state.streak, 1)
  state.reset(1)
  assert.deepEqual([...state.wins], [0, 0])
  for (let i = 0; i < 3; i++) playThrow(state, 'rock')
  assert.equal(state.streak, 2)
  state.reset(1)
  for (let i = 0; i < 3; i++) playThrow(state, 'rock')
  assert.equal(state.winner, 1)
  assert.equal(state.streak, 0)
})

test('the robot picks once per throw, when the count starts, and never from the player\'s hand', () => {
  const robot = ['paper', 'rock', 'scissors', 'rock', 'paper', 'scissors', 'paper', 'rock', 'scissors']
  const picks = (player) => {
    const { state, randomCalls } = match({ robot })
    const seen = []
    for (const blue of player) {
      if (state.phase === 'over') break
      const before = randomCalls()
      run(state, () => [GESTURE.rock, null], () => state.phase === 'count')
      assert.equal(randomCalls(), before + 1, 'one pick, at the start of the count')
      assert.equal(state.picks[1], null, 'the pick does not show before the reveal')
      playThrow(state, blue)
      seen.push(state.picks[1])
    }
    return seen
  }
  const a = picks(['rock', 'rock', 'rock', 'rock', 'rock'])
  const b = picks(['paper', 'scissors', 'paper', 'scissors', 'paper'])
  const n = Math.min(a.length, b.length)
  assert.deepEqual(a.slice(0, n), robot.slice(0, n))
  assert.deepEqual(b.slice(0, n), robot.slice(0, n))
})

test('a throw counts only after it shows for the hold time of the level', () => {
  const { state, log } = match({ robot: ['rock'] })
  run(state, () => [GESTURE.rock, null], () => state.phase === 'throw')
  const hold = LEVELS.holdMs[1]
  // Scissors that turn into paper before the hold time: only paper counts
  run(state, () => ['Victory', null], () => false, hold - 2 * FRAME_MS)
  assert.equal(state.picks[0], null)
  run(state, () => ['Open_Palm', null], () => state.phase === 'reveal')
  assert.deepEqual(log.filter((e) => e.startsWith('locked')), ['locked 0 paper'])
})

test('no hand by the end of the throw time: no score, ask for the hand, count again', () => {
  const { state, log } = match({ robot: ['rock'] })
  run(state, () => [GESTURE.rock, null], () => state.phase === 'throw')
  run(state, () => [null, null], () => state.phase !== 'throw')
  assert.equal(state.phase, 'wait')
  assert.deepEqual([...state.wins], [0, 0])
  assert.ok(log.includes('showHand 0'))
  assert.deepEqual([...state.missing], [0])
  // A hand without a throw (a thumbs up) gets "Make a rock, paper or scissors!"
  run(state, () => [GESTURE.rock, null], () => state.phase === 'throw')
  run(state, () => ['Thumb_Up', null], () => state.phase !== 'throw')
  assert.ok(log.includes('noThrow 0'))
})

test('two players: the left half is Blue, the right half is Pink', () => {
  const hand = (x, gesture = 'None', score = 0.9) => ({
    id: x, handedness: 'Right', score, gesture,
    landmarks: Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0, visibility: 1 }))
  })
  const left = hand(0.3)
  const right = hand(0.7)
  assert.deepEqual(splitHands([right, left]), [left, right])
  assert.deepEqual(splitHands([right]), [null, right])
  assert.deepEqual(splitHands([]), [null, null])
  // Two hands on one half: the one that shows a throw, then the surer one
  const fist = hand(0.2, 'Closed_Fist', 0.6)
  assert.equal(splitHands([hand(0.35, 'None', 0.99), fist])[0], fist)
  const sure = hand(0.8, 'Victory', 0.95)
  assert.equal(splitHands([hand(0.6, 'Victory', 0.7), sure])[1], sure)

  // A match of two: each seat's own throw, Pink wins with paper over rock
  const { state, log } = match({ solo: false })
  playThrow(state, 'rock', 'paper')
  assert.deepEqual([...state.wins], [0, 1])
  assert.deepEqual(log.filter((e) => e.startsWith('result')), ['result 1'])
  // Only Blue shows a hand: Pink is asked for one
  run(state, () => [GESTURE.rock, null], () => log.some((e) => e.startsWith('showHand')))
  assert.ok(log.includes('showHand 1'))
  assert.equal(state.phase, 'wait')
})

test('a thumbs up presses after THUMB_UP_MS, and a short miss of the model does not restart it', () => {
  assert.equal(THUMB_UP_MS, 500)
  const hold = new GestureHold()
  const frames = (from, to, value) => {
    let held = -1
    for (let t = from; t <= to; t += 33) held = hold.update(value, t)
    return held
  }
  assert.equal(hold.update('Thumb_Up', 0), 0)
  assert.ok(frames(33, 462, 'Thumb_Up') < THUMB_UP_MS)
  // One missed frame (the model gives None) inside GAP_MS keeps the hold
  assert.ok(hold.update(null, 462 + GAP_MS - 10) >= 0)
  assert.ok(frames(462 + GAP_MS, 462 + GAP_MS + 33, 'Thumb_Up') >= THUMB_UP_MS)

  // A gap longer than GAP_MS starts again; another gesture starts again
  hold.reset()
  frames(0, 330, 'Thumb_Up')
  assert.equal(hold.update(null, 330 + GAP_MS + 1), -1)
  assert.equal(hold.update('Thumb_Up', 600), 0)
  assert.equal(hold.update('Open_Palm', 700), 0)
  assert.equal(hold.held, 'Open_Palm')
})
