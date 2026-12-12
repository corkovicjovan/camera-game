// Unit tests of the Goalie rules (src/modes/goalie/GoalieState.ts): the ball flies from the kick
// spot to the goal and ends there, the camera picture is placed in the goal as in a mirror, a
// hand on the ring saves the ball, a far hand lets it in, and two kids take turns in the goal.
// Runs in a second, no browser, no camera:
//
//   node --test scripts/goalie.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'goalie-test-'))
const outfile = join(dir, 'goalie.mjs')
buildSync({
  stdin: {
    contents: `export * from './src/modes/goalie/GoalieState.ts'
      export { LM, LANDMARK_COUNT } from './src/pose/PoseDetector.ts'`,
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
const { GoalieState, KID_TORSO, LANDMARK_COUNT, LM } = await import(outfile)
rmSync(dir, { recursive: true, force: true })

const ASPECT = 4 / 3
const FRAME_MS = 33
const events = { aim() {}, kick() {}, save() {}, goal() {}, faster() {}, curve() {}, wide() {}, tick() {} }

/**
 * A standing kid seen from head to feet, in mirrored 0-1 camera coordinates, hands down.
 * `hand`: the right hand (wrist and finger tips) at this camera spot instead.
 */
function kid(x = 0.5, hand = null) {
  const lm = Array.from({ length: LANDMARK_COUNT }, () => ({ x, y: 0.6, z: 0, visibility: 1 }))
  const set = (k, dx, y) => Object.assign(lm[k], { x: x + dx, y })
  set(LM.nose, 0, 0.3)
  set(LM.leftShoulder, -0.06, 0.42)
  set(LM.rightShoulder, 0.06, 0.42)
  set(LM.leftElbow, -0.08, 0.52)
  set(LM.rightElbow, 0.08, 0.52)
  set(LM.leftWrist, -0.09, 0.62)
  set(LM.rightWrist, 0.09, 0.62)
  set(LM.leftIndex, -0.09, 0.65)
  set(LM.rightIndex, 0.09, 0.65)
  set(LM.leftHip, -0.04, 0.62)
  set(LM.rightHip, 0.04, 0.62)
  set(LM.leftKnee, -0.04, 0.78)
  set(LM.rightKnee, 0.04, 0.78)
  set(LM.leftAnkle, -0.04, 0.92)
  set(LM.rightAnkle, 0.04, 0.92)
  set(LM.leftFootIndex, -0.04, 0.95)
  set(LM.rightFootIndex, 0.04, 0.95)
  if (hand) for (const k of [LM.rightWrist, LM.rightIndex]) Object.assign(lm[k], hand)
  return { id: 1, landmarks: lm }
}

/** A Goalie round on a 1280 x 800 screen, with a clock of its own. */
function round(level = 1) {
  const state = new GoalieState(events)
  state.resize(1280, 800)
  state.reset(level)
  return { state, now: 0 }
}

/** Plays frames with `people()` in view until `done()` is true; fails after `ms` of game time. */
function playUntil(game, people, done, ms = 20_000) {
  for (let t = 0; t < ms; t += FRAME_MS) {
    game.now += FRAME_MS
    game.state.setPlayers(people(), ASPECT, game.now)
    game.state.trackPoints(game.now)
    game.state.update(FRAME_MS, game.now)
    if (done()) return
  }
  assert.fail(`still not done after ${ms} ms`)
}

/** The camera spot that is drawn at screen (x, y) in the goal. */
function cameraSpot(state, x, y) {
  const v = state.view
  return { x: (x - v.x) / v.width, y: (y - v.y) / v.height }
}

/** Moves the ball of this flight to a spot beside the kid, far from the body, at shoulder height. */
function aimBeside(state) {
  const b = state.ball
  const a = state.keepers[b.target].anchors
  b.tx = a.shoulderX + a.torso * 1.6
  b.ty = a.shoulderY
}

test('the ball flies from big at the kick spot to small on the goal and ends on the ring', () => {
  const game = round()
  const { state } = game
  const b = state.ball
  playUntil(game, () => [kid()], () => b.phase === 'fly')
  const start = b.r
  assert.ok(Math.abs(start - b.radius * state.pitch.near) < 0.01, 'the ball at the kick spot is near us')
  let last = start
  playUntil(game, () => [kid()], () => {
    if (b.phase !== 'fly') return true
    assert.ok(b.r <= last + 1e-9, 'the ball only gets smaller while it flies')
    last = b.r
    return false
  })
  assert.ok(Math.abs(b.x - b.tx) < 1e-6 && Math.abs(b.y - b.ty) < 1e-6, 'the flight ends on the arrival spot')
  assert.ok(Math.abs(b.r - b.radius) < 1e-6, 'at the goal the ball has the ring size')
  assert.ok(Math.abs(b.ground - state.pitch.line) < 1e-6, 'the shadow ends on the goal line')
  assert.ok(start > b.radius * 2, 'the ball shrinks to less than half on its way')
  // The arrival spot is inside the goal mouth
  const p = state.pitch
  assert.ok(b.tx > p.cx - p.goalWidth / 2 && b.tx < p.cx + p.goalWidth / 2)
  assert.ok(b.ty > p.line - p.goalHeight && b.ty < p.line)
})

test('the kid stands in the middle of the goal, and moves right in the goal when they move right', () => {
  const game = round()
  const { state } = game
  const a = state.keepers[0].anchors
  // A kid at the side of the camera picture still stands in the middle of the goal
  playUntil(game, () => [kid(0.3)], () => game.now > 1000)
  const p = state.pitch
  assert.ok(Math.abs((a.shoulderX + a.hipX) / 2 - p.cx) < 2, 'the body is in the middle of the goal')
  assert.ok(Math.abs(a.torso / p.goalHeight - KID_TORSO) < 0.01, 'the body is scaled to the goal')
  assert.ok(Math.abs(state.view.width - state.view.height * ASPECT) < 1e-6, 'the picture keeps its shape')
  // During a shot the picture holds still: a step right is a step right in the goal
  playUntil(game, () => [kid(0.3)], () => state.ball.phase === 'aim')
  const before = a.shoulderX
  playUntil(game, () => [kid(0.4)], () => true)
  assert.ok(a.shoulderX - before > 0.09 * state.view.width, 'the kid moves right in the goal')
  playUntil(game, () => [kid(0.2)], () => true)
  assert.ok(a.shoulderX - before < -0.09 * state.view.width, 'the kid moves left in the goal')
})

test('a hand on the ring when the ball arrives saves it', () => {
  const game = round()
  const { state } = game
  const b = state.ball
  playUntil(game, () => [kid()], () => b.phase === 'fly')
  aimBeside(state)
  const hand = cameraSpot(state, b.tx, b.ty)
  playUntil(game, () => [kid(0.5, hand)], () => b.phase !== 'fly')
  assert.equal(b.phase, 'saved')
  assert.equal(b.part, 'hand')
  assert.equal(state.score, 1)
  assert.equal(state.keepers[0].saves, 1)
})

test('a hand far from the ring lets the ball in', () => {
  const game = round()
  const { state } = game
  const b = state.ball
  playUntil(game, () => [kid()], () => b.phase === 'fly')
  aimBeside(state)
  playUntil(game, () => [kid()], () => b.phase !== 'fly')
  assert.equal(b.phase, 'goal')
  assert.equal(state.score, 0)
  assert.equal(state.combo, 0)
})

test('two kids take turns in the goal, and the kid in turn stands in the middle', () => {
  const game = round()
  const { state } = game
  const b = state.ball
  const targets = []
  for (let shot = 0; shot < 4; shot++) {
    playUntil(game, () => [kid(0.3), kid(0.7)], () => b.phase === 'aim')
    targets.push(b.target)
    assert.equal(state.goalie, b.target)
    const a = state.keepers[b.target].anchors
    assert.ok(Math.abs((a.shoulderX + a.hipX) / 2 - state.pitch.cx) < 5, `kid ${b.target} stands in the middle of the goal`)
    playUntil(game, () => [kid(0.3), kid(0.7)], () => b.phase === 'idle')
  }
  assert.deepEqual(targets, [0, 1, 0, 1])
  // A kid who leaves gives the goal to the other one
  playUntil(game, () => [null, kid(0.7)], () => b.phase === 'aim')
  assert.equal(b.target, 1)
})
