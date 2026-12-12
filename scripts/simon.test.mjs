// Unit tests of Simon Says (src/modes/simon): each move check with a pose that does the move
// and one that does not, the jump over the standing baseline, and the rules: "Simon did not
// say", hearts, Easy without tricks, seated moves and the last player in. Runs in a second,
// no browser, no camera:
//
//   node --test scripts/simon.test.mjs
//
// The game code imports without .ts endings (as Vite allows), so esbuild bundles it first.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSync } from 'esbuild'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'simon-test-'))
const outfile = join(dir, 'simon.mjs')
buildSync({
  stdin: {
    contents: `export * from './src/modes/simon/moves.ts'
      export { SimonState, LIVES } from './src/modes/simon/SimonState.ts'
      export { LM } from './src/pose/PoseDetector.ts'`,
    resolveDir: root,
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  logLevel: 'error'
})
const { Baseline, BodyFrame, doesMove, LM, LIVES, MOVE_IDS, SEATED_MOVE_IDS, SimonState } = await import(outfile)
rmSync(dir, { recursive: true, force: true })

// ---- Poses: view coordinates with aspect 1. A standing kid: shoulders at y 0.30, hips at
// 0.55 (torso 0.25), knees at 0.77, ankles at 0.97, the nose at 0.21.

const UPPER = 0.15
const FORE = 0.14
const DEG = Math.PI / 180

/** Landmarks of a standing kid with its arms down, then the points in `over` ({ index: [x, y] }). */
function pose(over = {}, shiftX = 0, shiftY = 0) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }))
  const points = {
    [LM.nose]: [0.5, 0.21],
    [LM.leftShoulder]: [0.44, 0.3], [LM.rightShoulder]: [0.56, 0.3],
    [LM.leftElbow]: [0.43, 0.45], [LM.rightElbow]: [0.57, 0.45],
    [LM.leftWrist]: [0.43, 0.59], [LM.rightWrist]: [0.57, 0.59],
    [LM.leftHip]: [0.46, 0.55], [LM.rightHip]: [0.54, 0.55],
    [LM.leftKnee]: [0.46, 0.77], [LM.rightKnee]: [0.54, 0.77],
    [LM.leftAnkle]: [0.46, 0.97], [LM.rightAnkle]: [0.54, 0.97],
    ...over
  }
  for (const [i, [x, y]] of Object.entries(points)) lm[i] = { x: x + shiftX, y: y + shiftY, z: 0, visibility: 1 }
  return lm
}

/** Elbows and wrists for arm angles in the degrees of FIGURES (away from hanging down, positive outward). */
function arms([lu, lf, ru, rf]) {
  const out = {}
  const side = (shoulder, elbow, wrist, upper, fore, sign) => {
    const [sx, sy] = [shoulder === LM.leftShoulder ? 0.44 : 0.56, 0.3]
    const ex = sx + Math.sin(sign * upper * DEG) * UPPER
    const ey = sy + Math.cos(sign * upper * DEG) * UPPER
    out[elbow] = [ex, ey]
    out[wrist] = [ex + Math.sin(sign * fore * DEG) * FORE, ey + Math.cos(sign * fore * DEG) * FORE]
  }
  side(LM.leftShoulder, LM.leftElbow, LM.leftWrist, lu, lf, -1)
  side(LM.rightShoulder, LM.rightElbow, LM.rightWrist, ru, rf, 1)
  return out
}

const STAND = pose()
const SQUAT = pose({
  [LM.nose]: [0.5, 0.36], [LM.leftShoulder]: [0.44, 0.45], [LM.rightShoulder]: [0.56, 0.45],
  [LM.leftElbow]: [0.42, 0.58], [LM.rightElbow]: [0.58, 0.58], [LM.leftWrist]: [0.44, 0.68], [LM.rightWrist]: [0.56, 0.68],
  [LM.leftHip]: [0.46, 0.7], [LM.rightHip]: [0.54, 0.7], [LM.leftKnee]: [0.42, 0.74], [LM.rightKnee]: [0.58, 0.74]
})
const TREE_ARMS = { [LM.leftElbow]: [0.4, 0.14], [LM.rightElbow]: [0.6, 0.14], [LM.leftWrist]: [0.49, 0.02], [LM.rightWrist]: [0.51, 0.02] }

/** For each move: a pose that does it and a pose that does not. Steps and the jump compare with where the kid stood. */
const CASES = {
  'hands-up': { yes: pose(arms([170, 175, 170, 175])), no: pose(arms([140, 145, 140, 145])) },
  head: {
    yes: pose({ [LM.leftElbow]: [0.36, 0.17], [LM.rightElbow]: [0.64, 0.17], [LM.leftWrist]: [0.47, 0.1], [LM.rightWrist]: [0.53, 0.1] }),
    no: pose(arms([170, 175, 170, 175]))
  },
  plane: { yes: pose(arms([90, 90, 90, 90])), no: pose(arms([140, 145, 140, 145])) },
  victory: { yes: pose(arms([140, 145, 140, 145])), no: pose(arms([170, 175, 170, 175])) },
  knees: {
    yes: pose({ [LM.leftElbow]: [0.44, 0.62], [LM.rightElbow]: [0.56, 0.62], [LM.leftWrist]: [0.46, 0.75], [LM.rightWrist]: [0.54, 0.75] }),
    no: STAND
  },
  squat: { yes: SQUAT, no: STAND },
  'step-left': { yes: pose({}, -0.15), no: pose({}, 0.15) },
  'step-right': { yes: pose({}, 0.15), no: pose({}, -0.15) },
  jump: { yes: pose({}, 0, -0.07), no: pose({}, 0, -0.02) },
  tree: {
    yes: pose({ ...TREE_ARMS, [LM.leftKnee]: [0.38, 0.68], [LM.leftAnkle]: [0.5, 0.78] }),
    no: pose(TREE_ARMS)
  }
}

/** A baseline from one second of standing still, 30 frames a second. */
function standingBaseline(body = new BodyFrame()) {
  const base = new Baseline()
  for (let t = 1000; t <= 2000; t += 33) base.update(body.measure(STAND, 1), t)
  return base
}

function check(move, lm, base = standingBaseline()) {
  const anchorX = new BodyFrame().measure(STAND, 1).centerX
  return doesMove(move, new BodyFrame().measure(lm, 1), base, anchorX)
}

test('every move has a check case', () => {
  assert.deepEqual(Object.keys(CASES).sort(), [...MOVE_IDS].sort())
})

for (const [move, { yes, no }] of Object.entries(CASES)) {
  test(`${move}: the move passes, the other pose does not`, () => {
    assert.equal(check(move, yes), true, `${move} not seen`)
    assert.equal(check(move, no), false, `${move} seen in the wrong pose`)
    assert.equal(check(move, STAND), false, `${move} seen in a kid who just stands`)
  })
}

test('a move is not seen when the camera does not see the body points it needs', () => {
  const hidden = CASES['hands-up'].yes.map((p, i) => (i === LM.leftWrist ? { ...p, visibility: 0.1 } : p))
  assert.equal(check('hands-up', hidden), false)
  const noKnees = CASES.knees.yes.map((p, i) => (i === LM.leftKnee || i === LM.rightKnee ? { ...p, visibility: 0.1 } : p))
  assert.equal(check('knees', noKnees), false)
})

test('jump: a quick rise of the hips over the standing baseline; standing up after a squat is no jump', () => {
  const body = new BodyFrame()
  const base = new Baseline()
  // No baseline yet: no jump
  assert.equal(doesMove('jump', body.measure(CASES.jump.yes, 1), base, 0.5), false)
  for (let t = 1000; t <= 2000; t += 33) base.update(body.measure(STAND, 1), t)
  assert.ok(base.valid)
  assert.ok(Math.abs(base.hipY - 0.55) < 1e-6)
  // Up in the air: the hips rise 0.07, about a quarter of the torso
  base.update(body.measure(CASES.jump.yes, 1), 2033)
  assert.equal(doesMove('jump', body, base, 0.5), true)
  // A long squat does not move the baseline, so standing up again is no jump
  for (let t = 2066; t <= 4000; t += 33) base.update(body.measure(SQUAT, 1), t)
  assert.ok(Math.abs(base.hipY - 0.55) < 0.01, `baseline moved to ${base.hipY}`)
  base.update(body.measure(STAND, 1), 4033)
  assert.equal(doesMove('jump', body, base, 0.5), false)
  // The squat counts by the dropped hips too
  assert.equal(doesMove('squat', body.measure(SQUAT, 1), base, 0.5), true)
})

// ---- Rules

/** Records the events of the rules. */
function recorder() {
  const log = { calls: [], right: [], caught: [], out: [], ends: [] }
  return {
    log,
    events: {
      call: (move, simon, round) => log.calls.push({ move, simon, round }),
      right: (p) => log.right.push(p.slot),
      caught: (p) => log.caught.push(p.slot),
      out: (p) => log.out.push(p.slot),
      roundEnd: (right, wrong, simon, round) => log.ends.push({ right: right.map((p) => p.slot), wrong: wrong.map((p) => p.slot), simon, round })
    }
  }
}

/**
 * Runs the game at 30 frames a second until `until(state)` or `limitMs`. `act(slot, state)`
 * says whether that player does the current move; a player who does it stands still for the
 * first 200 ms of the move, then does it, so the steps have a place to start from.
 */
function run(state, slots, act, until, limitMs = 120000) {
  let now = 1000
  const frame = (people) => ({ people, players: people, timestamp: now })
  for (; now < limitMs; now += 33) {
    const people = slots.map((slot) => {
      const doing = state.phase === 'move' && now - state.phaseStart > 200 && act(slot, state)
      return { id: slot + 1, landmarks: doing ? CASES[state.move].yes : STAND }
    })
    state.onPose(frame(people), now, 1)
    state.update(33, now)
    if (until(state)) return now
  }
  throw new Error('the game did not get there in time')
}

test('Simon did not say: a player who does the move loses a heart, a player who stays still gets a tick', () => {
  const { log, events } = recorder()
  // random 0: the first move of the pool and, from the third move on, a trick when allowed
  const state = new SimonState(events, () => 0)
  state.reset(1, false)
  // Both players do every Simon move; on a trick only Blue (0) does it
  run(state, [0, 1], (slot, s) => s.simon || slot === 0, (s) => s.round === 3)
  assert.deepEqual(log.calls.map((c) => c.simon), [true, true, false])
  assert.deepEqual(log.caught, [0])
  const [blue, pink] = state.players
  assert.equal(blue.lives, LIVES - 1)
  assert.equal(blue.mark, 'wrong')
  assert.equal(blue.streak, 0)
  assert.equal(pink.lives, LIVES)
  assert.equal(pink.mark, 'right')
  assert.equal(pink.score, 3)
  assert.deepEqual(log.ends[2], { right: [1], wrong: [0], simon: false, round: 3 })
})

test('never two tricks in a row, and no trick in the first two moves', () => {
  const { log, events } = recorder()
  const state = new SimonState(events, () => 0)
  state.reset(2, false)
  run(state, [0], (_, s) => s.simon, (s) => s.round === 8)
  const tricks = log.calls.map((c) => !c.simon)
  assert.deepEqual(tricks.slice(0, 2), [false, false])
  for (let i = 1; i < tricks.length; i++) assert.ok(!(tricks[i] && tricks[i - 1]), `tricks in a row at move ${i}`)
  assert.ok(tricks.includes(true))
})

test('Easy: every move is a Simon move, and a missed move costs no heart', () => {
  const { log, events } = recorder()
  const state = new SimonState(events, () => 0)
  state.reset(0, false)
  run(state, [0, 1], () => false, (s) => s.round === 8)
  assert.ok(log.calls.every((c) => c.simon))
  assert.deepEqual(log.out, [])
  for (const p of state.players) {
    assert.equal(p.lives, LIVES)
    assert.equal(p.mark, 'wrong')
  }
  assert.notEqual(state.phase, 'over')
})

test('seated: only moves of the upper body', () => {
  const { log, events } = recorder()
  let seed = 7
  const state = new SimonState(events, () => (seed = (seed * 16807) % 2147483647) / 2147483647)
  state.reset(1, true)
  run(state, [0], (_, s) => s.simon, (s) => s.round === 12)
  for (const { move } of log.calls) assert.ok(SEATED_MOVE_IDS.includes(move), `${move} needs the legs`)
  // No move comes back within two moves
  const moves = log.calls.map((c) => c.move)
  for (let i = 1; i < moves.length; i++) assert.ok(moves[i] !== moves[i - 1] && moves[i] !== moves[i - 2])
})

test('with friends, the last player in wins; players out on the same move tie', () => {
  {
    const { log, events } = recorder()
    const state = new SimonState(events, () => 0)
    state.reset(1, false)
    // Pink (1) never moves: she misses moves 1, 2 and 4 and is out
    const end = run(state, [0, 1], (slot, s) => slot === 0 && s.simon, (s) => s.phase === 'over')
    assert.deepEqual(log.out, [1])
    assert.deepEqual(state.winners(end).map((p) => p.slot), [0])
  }
  {
    const { events } = recorder()
    const state = new SimonState(events, () => 0)
    state.reset(1, false)
    const end = run(state, [0, 1], () => false, (s) => s.phase === 'over')
    assert.deepEqual(state.winners(end).map((p) => p.slot), [0, 1])
  }
})

test('alone: the game ends when the hearts are gone, and the best streak stays', () => {
  const { events } = recorder()
  const state = new SimonState(events, () => 0)
  state.reset(1, false)
  // Does the first three Simon moves, then stops: hearts go on the following misses
  run(state, [0], (_, s) => s.simon && s.round < 3, (s) => s.phase === 'over')
  const [p] = state.players
  assert.equal(p.lives, 0)
  assert.equal(p.bestStreak, 3)
})
