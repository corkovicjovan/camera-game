// In-memory bundle for the same extensionless imports as the games use in Vite.
import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSync } from 'esbuild'

const { outputFiles } = buildSync({
  stdin: {
    contents: `export { BowlingGame } from './src/modes/bowling/BowlingGame'
      export { BoxingState, ZONE_X, ZONE_Y } from './src/modes/boxing/BoxingState'
      export { RaceState } from './src/modes/race/RaceState'
      export { DuelState } from './src/modes/duel/DuelState'
      export { VolleyState } from './src/modes/volley/VolleyState'
      export { GameState, RUSH_MS } from './src/modes/stars/StarsState'
      export { LM, LANDMARK_COUNT } from './src/pose/PoseDetector'`,
    resolveDir: import.meta.dirname + '/..'
  },
  bundle: true, format: 'esm', platform: 'node', write: false, external: ['@mediapipe/tasks-vision']
})
const { BowlingGame, BoxingState, ZONE_X, ZONE_Y, RaceState, DuelState, VolleyState, GameState, RUSH_MS, LM, LANDMARK_COUNT } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

function kid() {
  const landmarks = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.65, visibility: 0 }))
  for (const side of ['left', 'right']) {
    const dx = side === 'left' ? -1 : 1
    landmarks[LM[side + 'Shoulder']] = { x: 0.5 + dx * 0.08, y: 0.4, visibility: 1 }
    landmarks[LM[side + 'Wrist']] = { x: 0.5 + dx * 0.3, y: 0.15, visibility: 1 }
  }
  landmarks[LM.nose] = { x: 0.62, y: 0.3, visibility: 1 }
  return { landmarks, bounds: { centerX: 0.5, rawCenterX: 0.5, leftEdge: 0.44, rightEdge: 0.56, headY: 0.25 } }
}

function bowling() {
  const releases = []
  const game = new BowlingGame({ turn() {}, bumpersUp() {}, release(...args) { releases.push(args) } }, 2)
  game.reset(1)
  return { game, releases }
}

test('Bowling: the waiting kid cannot run the aim clock, nor can a silent camera', () => {
  const { game, releases } = bowling()
  const person = kid()
  let now = 0
  function step(dt, active) {
    now += dt
    if (active !== undefined) game.setPeople([active, person], 1, now, dt)
    game.update(dt)
  }
  for (let i = 0; i < 199; i++) step(100, person)
  step(99, person)
  assert.equal(game.phaseTime, 19999)
  step(50, null)
  assert.deepEqual(releases, [])
  step(50, person)
  assert.equal(game.phaseTime, 19999)
  for (let i = 0; i < 500; i++) step(50, i < 200 ? null : undefined)
  assert.equal(game.phaseTime, 19999)
  assert.equal(game.canSkip, true)
  step(16, person)
  assert.equal(game.canSkip, false)
  step(1, person)
  assert.equal(game.phaseTime, 20000)
  assert.deepEqual(releases, [])
  step(1, person)
  assert.equal(releases.length, 1)
  assert.equal(releases[0][2], true)
})

test('Bowling: the returning bowler has a new neutral spot, standing or seated', () => {
  for (const seated of [false, true]) {
    const { game } = bowling()
    game.reset(1, seated)
    const bowler = kid()
    function pose(x, t) {
      bowler.bounds.rawCenterX = x
      bowler.landmarks[LM.leftShoulder].x = x - 0.08
      bowler.landmarks[LM.rightShoulder].x = x + 0.08
      game.setPeople([bowler, null], 1, t, 33)
      game.update(33)
    }
    pose(0.5, 0)
    pose(0.6, 33)
    assert.ok(game.aimX > 0)
    game.update(2000) // no poses at all
    pose(0.2, 2066)
    assert.equal(game.aimX, 0)
    assert.equal(game.phaseTime, 66)
    pose(0.25, 2099)
    assert.ok(game.aimX > 0)
    game.setPeople([null, kid()], 1, 2132, 33)
    game.update(33)
    pose(0.65, 2165)
    assert.equal(game.aimX, 0)
  }
})

test('Bowling: only an explicit skip advances an absent turn and keeps pins already earned', () => {
  const { game, releases } = bowling()
  game.skipTurn()
  assert.equal(game.active, 0)
  game.players[0].rolls.push(6)
  game.update(21000)
  assert.equal(game.phase, 'aim')
  game.skipTurn()
  assert.deepEqual(game.players[0].rolls, [6, 0])
  assert.equal(game.active, 1)
  assert.equal(game.canSkip, false)
  assert.deepEqual(releases, [])
})

test('Balloon Battle: more ice scores but cannot extend a freeze, and Easy never freezes', () => {
  for (const level of [1, 2, 0]) {
    const freezes = []
    const game = new DuelState({ pop() {}, freeze(i) { freezes.push(i) } })
    game.reset(level)
    for (const ms of [0, 1000, 2999]) {
      game.clock = 6000 + ms
      game.hit(0, { kind: 'ice' })
      assert.equal(game.isFrozen(1), level !== 0)
    }
    assert.equal(game.players[0].score, 3)
    game.clock = 9000
    assert.equal(game.isFrozen(1), false)
    assert.deepEqual(freezes, level === 0 ? [] : [1])
  }
})

test('Beach Volley: untouched serves alternate without a point; keep-up stays solo', () => {
  for (const solo of [false, true]) {
    const serves = []
    const game = new VolleyState({ serve(i) { serves.push(i) }, missedServe() {} }, solo)
    game.resize(1280, 720)
    game.reset(1)
    for (let t = 16; t < 15000 && serves.length < 3; t += 16) {
      for (const player of game.players) player.seenAt = t
      game.update(16, t)
    }
    assert.deepEqual(serves, solo ? [0, 0, 0] : [0, 1, 0])
    assert.deepEqual(game.players.map((p) => p.score), [0, 0])
  }
})

function item(x, y, isGood = true) {
  return { active: true, caught: false, type: isGood ? 'star' : 'cloud', x, y, speed: 0, size: 30, rotation: 0, isGood }
}

for (const round of [null, RUSH_MS]) {
  test(`${round ? 'Star Rush' : 'Catch the Stars'}: hands catch and flash; only head and torso hit hazards`, () => {
    const state = new GameState(1000, 1000, round)
    state.setPose(kid(), 0.5, 1, 0)
    for (const [x, y] of [[220, 150], [780, 150], [620, 300], [500, 550]]) {
      state.objects.push(item(x, y), item(x, y, false))
    }
    const { caught, missed } = state.update(16, 16)
    assert.deepEqual(caught.map((obj) => obj.x), [200, 800, 620, 500])
    assert.deepEqual(missed.map((obj) => obj.x), [620, 500])
    assert.equal(state.score, 4)
    state.objects.push(item(500, 550), item(200, 150))
    assert.equal(state.update(16, 1000).caught.length, 0)
  })
}

test('Stars: a catch on the drawn robot fingers counts at every size, without extending camera hands', () => {
  for (const [w, h] of [[1280, 800], [640, 360], [1920, 1080], [390, 844]]) {
    for (const look of ['camera', 'shadow', 'avatar']) {
      const state = new GameState(w, h)
      const p = kid()
      // Vertical arm, torso 0.25 screens. Open fingers reach 0.19 screens above the wrist.
      p.landmarks[LM.leftWrist] = { x: 0.4, y: 0.32, visibility: 1 }
      p.landmarks[LM.leftElbow] = { x: 0.4, y: 0.46, visibility: 1 }
      p.landmarks[LM.leftHip].visibility = p.landmarks[LM.rightHip].visibility = 1
      state.setPose(p, 0.5, 1, 0, look)
      const x = w / 2 - h * 0.1
      const star = item(x, h * 0.14)
      star.size = h * 0.07
      state.objects.push(star, item(x, h * 0.14, false))
      const result = state.update(16, 16)
      assert.equal(result.caught.length, look === 'avatar' ? 1 : 0, `${look} at ${w}`)
      assert.equal(result.missed.length, 0)
      state.objects.push(item(x, h * 0.32))
      assert.equal(state.update(16, 32).caught.length, 1)
    }
  }
})

test('Stars: popup and sparks scale with height, not time', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const effects = [600, 1200].map((height) => {
    const state = new GameState(height, height)
    state.setPlayerPosition(0.5, 0.4, 0.6, 0.3, 0.25)
    state.objects.push(item(height / 2, height / 2))
    state.update(16, 16)
    return [state.scorePopups[0], state.particles[0]]
  })
  const [[small, spark], [big, largeSpark]] = effects
  assert.equal(big.scale, 2 * small.scale)
  assert.equal(big.y, 2 * small.y)
  assert.equal(largeSpark.size, 2 * spark.size)
  assert.equal(largeSpark.x, 2 * spark.x)
  assert.equal(largeSpark.life, spark.life)
})

test('Stars: a seated lean shifts a visible hand, not a hidden one; only a body hit spends a shield', () => {
  const state = new GameState(1200, 1000)
  const person = kid()
  person.landmarks[LM.leftWrist].visibility = 0
  state.setPose(person, 0.375, 1, 0)
  state.powerUpObjects.push({ ...item(750, 150), powerUpType: 'shield' })
  state.objects.push(item(150, 150))
  assert.equal(state.update(16, 16).powerUpCollected.x, 750)
  assert.equal(state.score, 0)
  state.objects.push(item(750, 150, false))
  assert.equal(state.update(16, 32).shieldBlocked, false)
  state.objects.push(item(450, 550, false))
  assert.equal(state.update(16, 48).shieldBlocked, true)
})

test('Stars: a hand sweep catches once, with less extra reach on the harder levels', () => {
  const radii = []
  for (const level of [0, 1, 2]) {
    const state = new GameState(1000, 1000)
    state.reset(level)
    const person = kid()
    state.setPose(person, 0.5, 1, 0)
    state.update(16, 16)
    radii.push(state.points[0].radius)
    person.landmarks[LM.leftWrist].x = 0.7
    state.setPose(person, 0.5, 1, 100)
    state.objects.push(item(350, 150))
    assert.equal(state.update(100, 116).caught.length, 1)
    assert.equal(state.update(16, 132).caught.length, 0)
  }
  assert.ok(radii[0] > radii[1] && radii[1] > radii[2])
})

test('Stars: equal relative size and travel on TV and phone, including an in-flight resize', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const level of [0, 1, 2]) {
    const heights = [360, 1080]
    const states = heights.map((height) => {
      const state = new GameState(height * 16 / 9, height)
      state.reset(level)
      for (let i = 0; i < 100; i++) state.update(20, i * 20)
      return state
    })
    const star = states[0].objects[0]
    const tv = states[1].objects[0]
    assert.ok(Math.abs(star.size / 360 - 0.11) < 1e-6)
    assert.ok(Math.abs(star.y / 360 - tv.y / 1080) < 1e-6)
    states[0].updateDimensions(1920, 1080)
    for (const key of ['x', 'y', 'size']) assert.ok(Math.abs(star[key] - tv[key]) < 1e-6, key)
  }
})

test('Stars: no guaranteed bonus from menu time or replay, only after 30 seconds playing', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const state = new GameState(1280, 720)
  for (const start of [60000, 180000]) {
    state.reset(1)
    for (let ms = 20; ms < 30000; ms += 20) state.update(20, start + ms)
    assert.equal(state.powerUpObjects.length, 0)
    state.update(20, start + 30000)
    assert.equal(state.powerUpObjects.length, 1)
  }
})

function race() {
  const finishes = []
  const state = new RaceState({ finish: (i, place) => finishes.push([i, place]), photo() {} })
  state.reset(1)
  state.hurdles.length = 0
  for (const runner of state.runners) {
    runner.seenAt = 0
    runner.speed = 4
  }
  return { state, finishes }
}

test('Sprint: Pink crossing earlier in the same frame is announced first; both share a close finish', () => {
  const { state, finishes } = race()
  state.runners[0].distance = 99.96
  state.runners[1].distance = 99.99
  state.update(16, 16)
  assert.deepEqual(finishes, [[1, 1], [0, 1]])
  assert.ok(state.runners[1].finishTime < state.runners[0].finishTime)
  assert.equal(state.photoFinish, true)
  assert.deepEqual(state.activePlayers, [])
})

test('Sprint: across frames the tie boundary is strict and a winner is announced once', () => {
  for (const gap of [49, 50]) {
    const { state, finishes } = race()
    state.clock = 10000
    state.runners[1].finishTime = 10
    state.update(10, 10)
    assert.deepEqual(finishes, [])
    state.runners[0].finishTime = 10 + gap / 1000
    state.update(50, 60)
    state.update(50, 110)
    assert.deepEqual(finishes, [[1, 1], [0, gap === 49 ? 1 : 2]])
  }
})

test('Sprint: the finisher may leave and a pause does not use up the second runner’s time', () => {
  const { state, finishes } = race()
  state.runners[0].distance = 99.99
  state.update(100, 100)
  assert.deepEqual(state.activePlayers, [1])
  const before = state.clock
  for (let now = 200; now <= 3200; now += 100) {
    state.runners[1].seenAt = now
    state.update(100, now)
  }
  assert.equal(state.clock - before, 3100)
  assert.equal(state.isDone(40000), false)
  state.runners[1].seenAt = 40000
  state.runners[1].distance = 99.99
  state.runners[1].speed = 4
  state.update(50, 40000)
  assert.deepEqual(finishes, [[0, 1], [1, 2]])
})

test('Dance: the knee prompt needs sustained loss and a leg move and then stays quiet', async () => {
  const { KneeHint } = await import('../src/modes/dance/KneeHint.ts')
  const hint = new KneeHint()
  for (let t = 0; t <= 14000; t += 100) {
    hint.observe(t, false)
    const legs = t >= 1500
    assert.equal(hint.show(t, legs), t >= 1500 && t < 3300, `at ${t} ms`)
  }
  hint.observe(14100, true)
  for (let t = 14200; t <= 15500; t += 100) hint.observe(t, false)
  assert.equal(hint.show(15500, true), true)
  hint.observe(15600, true)
  assert.equal(hint.show(15600, true), false)
})

// Punch the four zone centres in order, without dodging. The robot still moves its guard.
// Count active fight seconds, excluding entrances and knockout animations. No device timings.
function fight(level, hz, seed) {
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const input = { shownLean: 0, punches: [], step() {}, take() { return this.punches.length } }
  const game = new BoxingState(input, { shake() {}, sounds: new Proxy({}, { get: () => () => {} }) })
  game.resize(1280, 800)
  game.reset(level)
  game.layout()
  let n = 0
  for (let t = 10; t < 105000; t += 10) {
    input.punches.length = 0
    if (t * hz >= (n + 1) * 1000) {
      const z = n++ % 4
      input.punches.push({ x: game.ox + game.size * ZONE_X[z], y: game.oy + game.size * ZONE_Y[z] })
    }
    if (game.update(10, t)) return game.elapsed / 1000
  }
  assert.fail('fight did not finish')
}

test('Boxing: a regular puncher gets a fight, and a slow Easy player still has time', (t) => {
  const random = Math.random
  t.after(() => { Math.random = random })
  const times = [0, 1, 2].map((level) => [1, 2, 4].map((hz) => {
    const rounds = Array.from({ length: 11 }, (_, i) => fight(level, hz, i + 1))
    return rounds.sort((a, b) => a - b)[5]
  }))
  t.diagnostic(`median active seconds (1, 2, 4 punches/s): ${JSON.stringify(times)}`)
  assert.ok(times[0][0] < 75 && times[0][1] >= 20)
  assert.ok(times[1][1] >= 40 && times[1][1] < 75)
  assert.ok(times[2][2] >= 30)
})

test('Stars: pause time does not eat a timed power-up', () => {
  const state = new GameState(1000, 1000)
  state.setPlayerPosition(0.5, 0.45, 0.55, 0.25, 0.25)
  state.powerUpObjects.push({ ...item(500, 500), powerUpType: 'slowmo' })
  state.update(16, 10000)
  assert.equal(state.activePowerUp.type, 'slowmo')
  state.update(16, 90000)
  assert.equal(state.activePowerUp.type, 'slowmo')
  state.update(4984, 94984)
  assert.equal(state.activePowerUp.type, null)
})
