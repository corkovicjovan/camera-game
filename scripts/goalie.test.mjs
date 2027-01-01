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
      export { LEVELS } from './src/modes/goalie/levels.ts'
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
const { ALL_ZONES, GoalieState, KID_TORSO, LANDMARK_COUNT, LEVELS, LM, NEAR_ZONES } = await import(outfile)
rmSync(dir, { recursive: true, force: true })

const ASPECT = 4 / 3
const FRAME_MS = 33
const events = { aim() {}, kick() {}, save() {}, goal() {}, faster() {}, curve() {}, wide() {}, tick() {} }

/**
 * A standing kid seen from head to feet, in mirrored 0-1 camera coordinates, hands down.
 * `hand`: the right hand (wrist and finger tips) at this camera spot instead. `size`: the kid in
 * the picture, 1 from head (0.3) to feet (0.95); smaller is a small kid or a kid far away.
 * `arm`: shoulder to wrist in torsos (shoulders to hips).
 */
function kid(x = 0.5, { hand = null, size = 1, arm = 1 } = {}) {
  const lm = Array.from({ length: LANDMARK_COUNT }, () => ({ x, y: 0.6, z: 0, visibility: 1 }))
  // The body around x, standing on y = 0.95
  const set = (k, dx, y) => Object.assign(lm[k], { x: x + dx * size, y: 0.95 - (0.95 - y) * size })
  // Hands down: the base arm is 0.2 picture heights, one torso
  const a = arm
  set(LM.nose, 0, 0.3)
  set(LM.leftShoulder, -0.06, 0.42)
  set(LM.rightShoulder, 0.06, 0.42)
  set(LM.leftElbow, -0.06, 0.42 + 0.1 * a)
  set(LM.rightElbow, 0.06, 0.42 + 0.1 * a)
  set(LM.leftWrist, -0.06, 0.42 + 0.2 * a)
  set(LM.rightWrist, 0.06, 0.42 + 0.2 * a)
  set(LM.leftIndex, -0.06, 0.45 + 0.2 * a)
  set(LM.rightIndex, 0.06, 0.45 + 0.2 * a)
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
  playUntil(game, () => [kid(0.5, { hand })], () => b.phase !== 'fly')
  assert.equal(b.phase, 'saved')
  assert.equal(b.part, 'hand')
  assert.equal(state.score, 1)
  assert.equal(state.keepers[0].saves, 1)
})

test('a perfect Easy minute earns three stars even with fewer than 20 points', () => {
  const game = round(0)
  const { state } = game
  const b = state.ball
  playUntil(game, () => [kid(0.5, { hand: b.phase === 'fly' ? cameraSpot(state, b.tx, b.ty) : null })],
    () => state.finished, 65_000)
  assert.equal(state.saves, state.shots)
  assert.ok(state.shots >= 5 && state.score < 20)
  assert.equal(state.rating, 3)
})

test('Easy: one, two and three stars are reachable without a streak in an 11-shot round', () => {
  const { state } = round(0)
  state.shots = 11
  for (const [saves, stars] of [[6, 1], [7, 2], [8, 2], [9, 3]]) {
    state.keepers[0].saves = state.score = saves
    assert.equal(state.rating, stars, `${saves} saves`)
  }
})

test('the four-in-five gold rule needs five attempts and applies only on Easy', () => {
  for (const level of [0, 1, 2]) {
    const { state } = round(level)
    state.shots = state.keepers[0].saves = state.score = 4
    assert.equal(state.rating, 0)
    state.shots = 5
    assert.equal(state.rating, level === 0 ? 3 : 0)
    state.shots = 6
    assert.equal(state.rating, 0)
    state.score = 20
    assert.equal(state.rating, 3)
  }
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

/**
 * Where this kid can reach on the goal, worked out here from the landmarks and the screen place of
 * the picture (not from the game's own numbers): a shoulder moves by the step, jump and bend of the
 * level, and the hand reaches one arm (shoulder to elbow to wrist) from it. The legs reach low in
 * front of the body.
 */
function canReach(state, person, level, x, y) {
  const v = state.view
  const lm = person.landmarks
  const px = (k) => v.x + lm[k].x * v.width
  const py = (k) => v.y + lm[k].y * v.height
  const len = (a, b) => Math.hypot(px(a) - px(b), py(a) - py(b))
  const shoulderY = (py(LM.leftShoulder) + py(LM.rightShoulder)) / 2
  const hipX = (px(LM.leftHip) + px(LM.rightHip)) / 2
  const hipY = (py(LM.leftHip) + py(LM.rightHip)) / 2
  const torso = Math.hypot((px(LM.leftShoulder) + px(LM.rightShoulder)) / 2 - hipX, shoulderY - hipY)
  const arm = Math.max(len(LM.leftShoulder, LM.leftElbow) + len(LM.leftElbow, LM.leftWrist),
    len(LM.rightShoulder, LM.rightElbow) + len(LM.rightElbow, LM.rightWrist))
  const step = LEVELS.stepT[level] * torso
  const left = Math.min(px(LM.leftShoulder), px(LM.rightShoulder)) - step
  const right = Math.max(px(LM.leftShoulder), px(LM.rightShoulder)) + step
  const top = shoulderY - LEVELS.jumpT[level] * torso
  const bottom = shoulderY + LEVELS.bendT[level] * torso
  const dx = Math.max(left - x, 0, x - right)
  const dy = Math.max(top - y, 0, y - bottom)
  const hands = Math.hypot(dx, dy) <= arm + 1e-6
  const legs = y >= hipY && y <= state.pitch.line && Math.abs(x - hipX) <= torso * 0.5
  return hands || legs
}

for (const level of [0, 1, 2]) {
  test(`level ${level}: over 200 shots every zone comes, none too often, never 3 in a row, all within reach`, () => {
    const zones = level === 0 ? NEAR_ZONES : ALL_ZONES
    const counts = new Map(zones.map((z) => [z, 0]))
    let total = 0
    for (const body of [{ size: 0.6, arm: 0.9 }, { size: 1.15, arm: 1.45 }]) {
      const person = kid(0.5, body)
      const game = round(level)
      const { state } = game
      const b = state.ball
      let row = []
      for (let shots = 0; shots < 200;) {
        // The ring is fixed at the kick: check the shot then
        playUntil(game, () => [person], () => b.phase === 'fly' || state.finished, 70_000)
        if (state.finished) {
          state.reset(level)
          row = []
          continue
        }
        shots++
        total++
        assert.ok(counts.has(b.zone), `zone ${b.zone} is not a zone of level ${level}`)
        counts.set(b.zone, counts.get(b.zone) + 1)
        row.push(b.zone)
        assert.ok(row.length < 3 || row.at(-1) !== row.at(-2) || row.at(-2) !== row.at(-3), `3 times ${b.zone} in a row`)
        assert.ok(canReach(state, person, level, b.tx, b.ty),
          `${b.zone} at (${b.tx.toFixed(0)}, ${b.ty.toFixed(0)}) is out of reach of a kid of size ${body.size}`)
        playUntil(game, () => [person], () => b.phase !== 'fly')
      }
    }
    for (const [zone, n] of counts) {
      assert.ok(n > 0, `no shot to ${zone}`)
      assert.ok(n / total <= 0.25, `${zone} got ${n} of ${total} shots`)
    }
  })
}

test('the corners of the hard level are farther out than the sides of the easy level', () => {
  const spots = (level) => {
    const game = round(level)
    const b = game.state.ball
    const out = new Map()
    while (out.size < (level === 0 ? 5 : 9)) {
      playUntil(game, () => [kid()], () => b.phase === 'fly', 70_000)
      const a = game.state.keepers[0].anchors
      out.set(b.zone, [(b.tx - a.shoulderX) / a.torso, (a.shoulderY - b.ty) / a.torso])
      playUntil(game, () => [kid()], () => b.phase !== 'fly')
      if (game.state.finished) game.state.reset(level)
    }
    return out
  }
  const easy = spots(0)
  const hard = spots(2)
  assert.ok(hard.get('topRight')[0] > easy.get('right')[0], 'a top corner is farther to the side')
  assert.ok(hard.get('topRight')[1] > easy.get('highMid')[1] - 0.6, 'a top corner is high')
  assert.ok(hard.get('bottomLeft')[0] < -easy.get('right')[0], 'a bottom corner is farther to the side')
})
