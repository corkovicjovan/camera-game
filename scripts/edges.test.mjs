// Unit tests for the screen part of the view (src/vision/screenRect.ts), the edge and distance
// hints (src/game/edgeHints.ts) and the "Turn your phone sideways" rule (src/game/rotate.ts).
// Runs in a second, no browser:
//
//   node --test scripts/edges.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { edgeHint as fullHint, forEachOutside, HintTimer } from '../src/game/edgeHints.ts'
import { HINT_GAP_MS, HINT_HOLD_MS, HINT_SHOW_MS } from '../src/game/edgeTuning.ts'
import { FRIEND_WAIT_MS, START_MAX_MS, StartWait, matchSpots, outlineCount } from '../src/game/friends.ts'
import { rotateReason } from '../src/game/rotate.ts'
import { screenPart, screenX, WHOLE_VIEW } from '../src/vision/screenRect.ts'

/** A phone held upright with a 3:4 camera, and held sideways with a 16:9 camera (sizes from the vision research). */
const PORTRAIT = screenPart(3 / 4, 390 / 844)
const LANDSCAPE = screenPart(16 / 9, 844 / 390)

/**
 * A kid standing straight, in view coordinates: body middle at `x`, nose at `top`, torso
 * (shoulders to hips) `torso` view heights tall, wrists at the hips, `armX` out from the body middle.
 */
function kid({ x = 0.5, top = 0.2, torso = 0.25, armX = 0.12, visibility = 1 } = {}) {
  const lm = Array.from({ length: 33 }, () => ({ x, y: top + torso, z: 0, visibility }))
  const set = (i, px, py) => { lm[i] = { x: px, y: py, z: 0, visibility } }
  const shoulderY = top + torso * 0.4
  const hipY = shoulderY + torso
  const half = torso * 0.3
  set(0, x, top)
  set(11, x - half, shoulderY)
  set(12, x + half, shoulderY)
  set(23, x - half * 0.7, hipY)
  set(24, x + half * 0.7, hipY)
  set(15, x - armX, hipY)
  set(16, x + armX, hipY)
  set(27, x - half * 0.6, Math.min(0.97, hipY + torso * 1.6))
  set(28, x + half * 0.6, Math.min(0.97, hipY + torso * 1.6))
  return lm
}

/** The hint without the players it is for. */
const edgeHint = (s) => fullHint(s)?.what ?? null

const scene = (players, extra = {}) => ({ players, part: WHOLE_VIEW, body: 'body', mirror: true, ...extra })

test('the screen part is the middle of the view that a cover fit shows', () => {
  // A phone held upright shows about 62 % of the view width, all of its height
  assert.ok(Math.abs(PORTRAIT.w - 0.616) < 0.01, `width ${PORTRAIT.w}`)
  assert.equal(PORTRAIT.h, 1)
  assert.ok(Math.abs(PORTRAIT.x - (1 - PORTRAIT.w) / 2) < 1e-9)
  // Held sideways it shows about 82 % of the height, all of the width
  assert.equal(LANDSCAPE.w, 1)
  assert.ok(Math.abs(LANDSCAPE.h - 0.821) < 0.01, `height ${LANDSCAPE.h}`)
  // A screen of the same shape shows all of it, and an unknown size gives the whole view
  assert.deepEqual(screenPart(4 / 3, 4 / 3), WHOLE_VIEW)
  assert.deepEqual(screenPart(4 / 3, 0), WHOLE_VIEW)
  // The left edge of the screen part is 0 on the screen, its right edge 1
  assert.ok(Math.abs(screenX(PORTRAIT, PORTRAIT.x)) < 1e-9)
  assert.ok(Math.abs(screenX(PORTRAIT, PORTRAIT.x + PORTRAIT.w) - 1) < 1e-9)
})

test('a kid in the middle at a good distance gets no hint', () => {
  assert.equal(edgeHint(scene([kid()])), null)
  assert.equal(edgeHint(scene([kid()], { part: PORTRAIT })), null)
})

test('step left or right: the body is partly out of the camera picture', () => {
  // The upright phone cuts off this kid, but the camera sees all of the body
  assert.equal(edgeHint(scene([kid({ x: 0.22, armX: 0.03 })], { part: PORTRAIT })), null)
  assert.equal(edgeHint(scene([kid({ x: 0.1, armX: 0.03 })])), null)
  const atLeft = kid({ x: 0.05, armX: 0.03 })
  assert.equal(edgeHint(scene([atLeft])), 'stepRight', 'mirror on: the kid steps to the own right')
  assert.equal(edgeHint(scene([atLeft], { mirror: false })), 'stepLeft', 'mirror off: the sides swap')
  assert.equal(edgeHint(scene([kid({ x: 0.95, armX: 0.03 })])), 'stepLeft')
})

test('the head out of the top: step back; a big body alone: no hint; too far: come closer', () => {
  for (const body of ['arms', 'body', 'jump']) {
    assert.equal(edgeHint(scene([kid({ torso: 0.6, top: 0.02 })], { body })), null, `${body}: the head shows, so the kid may stay`)
  }
  assert.equal(edgeHint(scene([kid({ torso: 0.6, top: -0.02 })])), 'stepBack')
  // The landscape phone cuts 9 % at the top, but the camera sees the head
  assert.equal(edgeHint(scene([kid({ top: 0.07 })], { part: LANDSCAPE })), null)
  assert.equal(edgeHint(scene([kid({ torso: 0.06, top: 0.4 })])), 'comeCloser')
  // Step back goes first, also when the kid stands at the edge too
  assert.equal(edgeHint(scene([kid({ x: 0.03, torso: 0.45, top: -0.02 })])), 'stepBack')
})

test('a head or hips that the model only guesses send nobody back', () => {
  const guess = kid({ torso: 0.75, top: -0.02 })
  guess[0] = { ...guess[0], visibility: 0.3 }
  for (const i of [15, 16, 23, 24]) guess[i] = { ...guess[i], visibility: 0 }
  assert.equal(edgeHint(scene([guess], { body: 'arms' })), null, 'the shoulders are not at the edge')
  // The same guess with the shoulders just below the top edge
  const near = kid({ torso: 0.5, top: -0.05 })
  near[0] = { ...near[0], visibility: 0.1 }
  assert.equal(edgeHint(scene([near])), 'stepBack')
  for (const i of [11, 12]) near[i] = { ...near[i], visibility: 0.2 }
  assert.equal(edgeHint(scene([near])), null, 'nothing is sure')
})

/** The points of a kid in the camera picture as the zoomed view `crop` gives them. */
const zoomed = (lm, crop) => lm.map((p) => ({ ...p, x: (p.x - crop.x) / crop.w, y: (p.y - crop.y) / crop.h }))

test('a kid out of the zoomed view but in the camera picture gets no hint', () => {
  const crop = { x: 0.2, y: 0.3, w: 0.6, h: 0.6 }
  for (const [name, lm] of [['came closer', kid({ top: 0.24, torso: 0.25 })], ['went left', kid({ x: 0.2, top: 0.4 })], ['went right', kid({ x: 0.8, top: 0.4 })]]) {
    for (const body of ['arms', 'body', 'jump']) assert.equal(edgeHint(scene([zoomed(lm, crop)], { crop, body })), null, `${name}, ${body}`)
  }
  // Only a head that the screen of the zoomed view does not show counts
  assert.equal(edgeHint(scene([zoomed(kid({ top: 0.24, torso: 0.25 }), crop)], { crop, zoomed: true })), 'stepBack')
  assert.equal(edgeHint(scene([zoomed(kid({ top: 0.33, torso: 0.2, armX: 0.05 }), crop)], { crop, zoomed: true })), null)
  // The head is out of the camera picture as well: that kid is really too close
  assert.equal(edgeHint(scene([zoomed(kid({ top: -0.03, torso: 0.5 }), crop)], { crop })), 'stepBack')
  // Come closer goes by the zoomed view: the zoom makes a far kid big enough
  const far = kid({ top: 0.45, torso: 0.07, armX: 0.05 })
  assert.equal(edgeHint(scene([far])), 'comeCloser')
  assert.equal(edgeHint(scene([zoomed(far, crop)], { crop })), null)
})

test('a hint says which kid it is for', () => {
  const fine = kid({ x: 0.3 })
  assert.deepEqual(fullHint(scene([fine, kid({ x: 0.7, top: -0.02 })])), { what: 'stepBack', players: [1] })
  assert.deepEqual(fullHint(scene([null, fine, kid({ x: 0.97 })])), { what: 'stepLeft', players: [2] })
  assert.deepEqual(fullHint(scene([fine, kid({ x: 0.6 }), kid({ x: 0.66 })])), { what: 'moveApart', players: [1, 2] })
})

test('a hand out of the camera picture asks for the hands in the picture', () => {
  assert.equal(edgeHint(scene([kid({ x: 0.2, armX: 0.25 })])), 'handsIn')
  // The upright phone does not show this wrist, but the camera sees it
  assert.equal(edgeHint(scene([kid({ x: 0.36, armX: 0.2 })], { part: PORTRAIT })), null)
  // A wrist past the edge with almost no visibility is too rough a guess
  const lost = kid({ x: 0.2, armX: 0.25 })
  lost[15] = { ...lost[15], visibility: 0.01 }
  assert.equal(edgeHint(scene([lost])), null)
})

test('two players who stand too near each other: move apart', () => {
  assert.equal(edgeHint(scene([kid({ x: 0.45 }), kid({ x: 0.53 })])), 'moveApart')
  assert.equal(edgeHint(scene([kid({ x: 0.3 }), kid({ x: 0.7 })])), null)
  // A missing player does not count
  assert.equal(edgeHint(scene([kid({ x: 0.45 }), null])), null)
})

test('a hands-only game gets no edge hint', () => {
  assert.equal(edgeHint(scene([kid({ torso: 0.6 })], { body: 'hands' })), null)
})

test('the edge markers find the head, hands and feet out of the screen', () => {
  const found = []
  forEachOutside(kid({ x: 0.36, armX: 0.2 }), PORTRAIT, 'body', (what, x) => found.push([what, x < 0 ? 'left' : x > 1 ? 'right' : 'in']))
  assert.deepEqual(found, [['hand', 'left']])
  // Feet only count in games that use the whole body
  const low = kid({ top: 0.35, torso: 0.3 })
  low[27] = { ...low[27], y: 1.15 }
  const feet = []
  forEachOutside(low, WHOLE_VIEW, 'body', (what) => feet.push(what))
  assert.deepEqual(feet, ['foot'])
  const arms = []
  forEachOutside(low, WHOLE_VIEW, 'arms', (what) => arms.push(what))
  assert.deepEqual(arms, [])
})

/** A timer that takes and gives the name of a hint of player 0. */
function hintTimer() {
  const timer = new HintTimer()
  const hint = (what, player = 0) => what && { what, players: [player] }
  return {
    timer,
    update: (what, now, { quiet = false, player = 0 } = {}) => timer.update(hint(what, player), now, quiet)?.what ?? null
  }
}

test('a hint shows after its hold time, for its show time, at most once per gap', () => {
  const timer = hintTimer()
  assert.equal(timer.update('stepLeft', 0), null)
  assert.equal(timer.update('stepLeft', HINT_HOLD_MS - 1), null, 'a quick move does not set it off')
  assert.equal(timer.update('stepLeft', HINT_HOLD_MS), 'stepLeft')
  assert.equal(timer.update('stepLeft', HINT_HOLD_MS + HINT_SHOW_MS - 1), 'stepLeft')
  assert.equal(timer.update('stepLeft', HINT_HOLD_MS + HINT_SHOW_MS), null, 'it ends after its show time')
  // Still at the edge: the next hint waits for the gap
  assert.equal(timer.update('stepLeft', HINT_HOLD_MS + HINT_GAP_MS - 1), null)
  assert.equal(timer.update('stepLeft', HINT_HOLD_MS + HINT_GAP_MS), 'stepLeft')
  // The kid fixed it: the hint goes away at once
  assert.equal(timer.update(null, HINT_HOLD_MS + HINT_GAP_MS + 100), null)
  // Another condition right after also waits for the gap
  const later = HINT_HOLD_MS + HINT_GAP_MS + 200
  timer.update('stepBack', later)
  assert.equal(timer.update('stepBack', later + HINT_HOLD_MS), null)
  assert.equal(timer.update('stepBack', HINT_HOLD_MS + 2 * HINT_GAP_MS), 'stepBack')
})

test('a new round forgets the last hint', () => {
  const timer = hintTimer()
  timer.update('stepBack', 0)
  timer.update('stepBack', HINT_HOLD_MS)
  timer.timer.reset()
  timer.update('comeCloser', HINT_HOLD_MS + 10)
  assert.equal(timer.update('comeCloser', 2 * HINT_HOLD_MS + 10), 'comeCloser')
})

test('only the first hint of a round has words, also after a pause', () => {
  const timer = new HintTimer()
  const hint = { what: 'stepLeft', players: [0] }
  const words = []
  let last = null
  const play = (from, to) => {
    for (let now = from; now < to; now += 33) {
      const shown = timer.update(hint, now)
      if (shown && shown !== last) words.push(shown.first)
      last = shown
    }
  }
  play(0, 30_000)
  assert.equal(words.length, 5)
  assert.deepEqual(words, [true, false, false, false, false])
  // 3-2-1 after a pause is no new round
  timer.reset()
  play(40_000, 42_000)
  assert.equal(words.at(-1), false)
  timer.newRound()
  play(50_000, 52_000)
  assert.equal(words.at(-1), true)
})

test('no hint in a quiet moment, and the hold time is for one kid', () => {
  const timer = hintTimer()
  for (let now = 0; now <= 10_000; now += 100) assert.equal(timer.update('stepRight', now, { quiet: true }), null)
  assert.equal(timer.update('stepRight', 10_100), 'stepRight')
  // A freeze starts: the hint goes away at once
  assert.equal(timer.update('stepRight', 10_200, { quiet: true }), null)
  // Two kids with a short stretch each do not make a long one
  const two = hintTimer()
  assert.equal(two.update('stepBack', 0), null)
  assert.equal(two.update('stepBack', 700, { player: 1 }), null)
  assert.equal(two.update('stepBack', HINT_HOLD_MS + 100, { player: 1 }), null)
})

test('a round waits until no new kid came for a while, and never long', () => {
  const start = (arrivals, { places = 4, readyAt = 0, settled = true } = {}) => {
    const wait = new StartWait()
    for (let now = 0; now < 20_000; now += 50) {
      const found = arrivals.filter((at) => at <= now).length
      if (wait.update({ found, players: 1, places, free: now >= readyAt, settled }, now)) return now
    }
    return Infinity
  }
  assert.equal(start([0]), FRIEND_WAIT_MS, 'a kid alone starts')
  assert.equal(start([0], { readyAt: 4000 }), 4000, 'the how-to line took longer than the wait')
  assert.equal(start([0, 1500]), 1500 + FRIEND_WAIT_MS, 'a friend who comes later is in')
  assert.equal(start([0, 1500], { places: 2 }), 1500, 'every place is taken')
  assert.equal(start([0, 1900, 3800, 5700], { places: 6 }), START_MAX_MS, 'kids keep coming')
  assert.equal(start([0], { settled: false }), START_MAX_MS, 'auto fit does not settle')
  assert.equal(start([]), Infinity)
  // The tracker loses a kid for a moment: no new wait
  const wait = new StartWait()
  const frame = { players: 1, places: 4, free: true, settled: true }
  wait.update({ ...frame, found: 2 }, 0)
  wait.update({ ...frame, found: 1 }, 1000)
  assert.equal(wait.update({ ...frame, found: 2 }, FRIEND_WAIT_MS), true)
})

test('each kid gets one outline, and a friend sees an empty one', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((found) => outlineCount(found, 1, 4)), [1, 2, 3, 4, 4])
  assert.deepEqual([0, 1, 2].map((found) => outlineCount(found, 2, 2)), [2, 2, 2])
  assert.equal(outlineCount(1, 1, 1), 1)
  // One kid in a game for two lights the outline on the own side only
  assert.deepEqual(matchSpots([0.7], [1 / 3, 2 / 3]), [1])
  assert.deepEqual(matchSpots([0.2], [1 / 3, 2 / 3]), [0])
  assert.deepEqual(matchSpots([0.6, 0.7], [1 / 3, 2 / 3]), [0, 1])
  assert.deepEqual(matchSpots([0.1, 0.9], [0.25, 0.5, 0.75]), [0, 2])
  assert.deepEqual(matchSpots([0.7, 0.8, 0.9], [0.2, 0.4, 0.6, 0.8]), [1, 2, 3])
  assert.deepEqual(matchSpots([], [0.5]), [])
})

const modes = join(dirname(fileURLToPath(import.meta.url)), '../src/modes')
const GAMES = await Promise.all(readdirSync(modes)
  .filter((folder) => existsSync(join(modes, folder, 'meta.ts')))
  .map(async (folder) => (await import(join(modes, folder, 'meta.ts'))).meta))

test('feet get a mark only in games that judge them, and Goalie draws the kid in the goal', () => {
  const marked = GAMES.filter((game) => game.feet).map((game) => game.id).sort()
  assert.deepEqual(marked, ['bodybop', 'mirror', 'mirror-solo', 'shapewall', 'simon'])
  for (const game of GAMES.filter((g) => g.feet)) assert.ok(!game.customView && game.body !== 'arms', game.id)
  assert.equal(GAMES.find((game) => game.id === 'goalie').customView, true)
})

test('no game asks to step back before the round', () => {
  for (const game of GAMES) assert.doesNotMatch(game.findHint ?? '', /step back/i, game.id)
})

test('every game with more than one person or wide arm moves asks to turn the phone', () => {
  for (const game of GAMES) {
    const reason = rotateReason(game)
    const people = game.maxPeople ?? game.players
    if (game.needs === 'hands') assert.equal(reason, null, game.id)
    else if (game.players === 2) assert.equal(reason, 'two', game.id)
    else if (people > 1) assert.equal(reason, 'friends', game.id)
    else assert.equal(reason, game.wideArms ? 'arms' : null, game.id)
  }
  const byId = Object.fromEntries(GAMES.map((game) => [game.id, rotateReason(game)]))
  assert.equal(byId.freeze, 'friends', 'a 1-player game that friends can join')
  assert.equal(byId.archery, 'arms')
  assert.equal(byId.stars, null)
  assert.equal(byId.puppets, null)
})
