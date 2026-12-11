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
import { edgeHint, forEachOutside, HintTimer } from '../src/game/edgeHints.ts'
import { HINT_GAP_MS, HINT_HOLD_MS, HINT_SHOW_MS } from '../src/game/edgeTuning.ts'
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

test('step left or right comes from the screen edge, not the view edge', () => {
  // In the view, but in the part that the upright phone cuts off on the left
  const atLeft = kid({ x: 0.22, armX: 0.03 })
  assert.equal(edgeHint(scene([atLeft])), null, 'the whole view shows the kid')
  assert.equal(edgeHint(scene([atLeft], { part: PORTRAIT })), 'stepRight', 'mirror on: the kid steps to the own right')
  assert.equal(edgeHint(scene([atLeft], { part: PORTRAIT, mirror: false })), 'stepLeft', 'mirror off: the sides swap')
  assert.equal(edgeHint(scene([kid({ x: 0.78, armX: 0.03 })], { part: PORTRAIT })), 'stepLeft')
})

test('too close or the head above the screen: step back; too far: come closer', () => {
  assert.equal(edgeHint(scene([kid({ torso: 0.45 })])), 'stepBack')
  // An arms game is played closer: the same size is fine there
  assert.equal(edgeHint(scene([kid({ torso: 0.45, top: 0.05 })], { body: 'arms' })), null)
  // The nose above the top of what the screen shows (the landscape phone cuts 9 % at the top)
  assert.equal(edgeHint(scene([kid({ top: 0.07 })], { part: LANDSCAPE })), 'stepBack')
  assert.equal(edgeHint(scene([kid({ top: 0.07 })])), null)
  assert.equal(edgeHint(scene([kid({ torso: 0.06, top: 0.4 })])), 'comeCloser')
  // Step back goes first, also when the kid stands at the edge too
  assert.equal(edgeHint(scene([kid({ x: 0.05, torso: 0.45 })])), 'stepBack')
})

test('a hand out of the screen asks for the hands in the picture', () => {
  // The wrist is in the view, but the upright phone does not show it
  assert.equal(edgeHint(scene([kid({ x: 0.36, armX: 0.2 })], { part: PORTRAIT })), 'handsIn')
  assert.equal(edgeHint(scene([kid({ x: 0.36, armX: 0.2 })])), null)
  // A wrist past the view edge with almost no visibility is too rough a guess
  const lost = kid({ x: 0.36, armX: 0.2 })
  lost[15] = { ...lost[15], visibility: 0.01 }
  assert.equal(edgeHint(scene([lost], { part: PORTRAIT })), null)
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

test('a hint shows after its hold time, for its show time, at most once per gap', () => {
  const timer = new HintTimer()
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
  const timer = new HintTimer()
  timer.update('stepBack', 0)
  timer.update('stepBack', HINT_HOLD_MS)
  timer.reset()
  timer.update('comeCloser', HINT_HOLD_MS + 10)
  assert.equal(timer.update('comeCloser', 2 * HINT_HOLD_MS + 10), 'comeCloser')
})

const modes = join(dirname(fileURLToPath(import.meta.url)), '../src/modes')
const GAMES = await Promise.all(readdirSync(modes)
  .filter((folder) => existsSync(join(modes, folder, 'meta.ts')))
  .map(async (folder) => (await import(join(modes, folder, 'meta.ts'))).meta))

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
