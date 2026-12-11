// Unit tests of the tour logic (src/game/tour.ts): the steps, the spotlight, the place of the
// card and the first-visit flag. Runs in a second, no browser:
//
//   node --test scripts/tour.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { firstVisit, markSeen, placeCard, spotlight, tourKey, TourProgress } from '../src/game/tour.ts'

const view = { width: 800, height: 600 }
const box = (left, top, right, bottom) => ({ left, top, right, bottom })

test('Next goes through the steps and ends the tour after the last; Back stops at the first', () => {
  const progress = new TourProgress(3)
  assert.equal(progress.first, true)
  progress.back()
  assert.equal(progress.index, 0)
  assert.equal(progress.next(), true)
  assert.equal(progress.next(), true)
  assert.equal(progress.last, true)
  assert.equal(progress.next(), false)
  assert.equal(progress.index, 2)
  progress.back()
  assert.equal(progress.index, 1)
})

test('a one-step tour is first and last at once; a tour without steps is an error', () => {
  const progress = new TourProgress(1)
  assert.equal(progress.first && progress.last, true)
  assert.equal(progress.next(), false)
  assert.throws(() => new TourProgress(0))
})

test('the spotlight goes around all shown parts, with room, and stays in the view', () => {
  // The player and the sticker buttons in the bar: one spotlight around both
  assert.deepEqual(spotlight([box(500, 540, 620, 592), box(632, 540, 684, 592)], view, 8), box(492, 532, 692, 600))
  // A part at the edge: the room is cut at the edge of the view
  assert.deepEqual(spotlight([box(0, 0, 100, 50)], view, 8), box(0, 0, 108, 58))
})

test('no spotlight for parts that do not show: no size (display: none) or outside the view', () => {
  assert.equal(spotlight([], view, 8), null)
  assert.equal(spotlight([box(0, 0, 0, 0)], view, 8), null)
  assert.equal(spotlight([box(900, 10, 1000, 60), box(10, 700, 60, 760)], view, 8), null)
  // A part that is partly in view counts
  assert.deepEqual(spotlight([box(-50, 10, 50, 60)], view, 0), box(0, 10, 50, 60))
})

test('the card goes below the spotlight, else above it, else to the side with more room', () => {
  const card = { width: 400, height: 200 }
  // Below a poster near the top, centered on it
  assert.deepEqual(placeCard(box(100, 50, 300, 250), card, view, 12), { left: 12, top: 262 })
  // Above a button in the bottom bar
  assert.deepEqual(placeCard(box(500, 532, 700, 600), card, view, 12), { left: 388, top: 320 })
  // A tall part with no room on either side: over it, at the edge with more room
  assert.deepEqual(placeCard(box(200, 100, 600, 450), card, view, 12), { left: 200, top: 388 })
  assert.deepEqual(placeCard(box(200, 200, 600, 560), card, view, 12), { left: 200, top: 12 })
})

test('without a spotlight the card is in the middle; a card taller than the view keeps its top in view', () => {
  assert.deepEqual(placeCard(null, { width: 400, height: 200 }, view, 12), { left: 200, top: 200 })
  assert.deepEqual(placeCard(null, { width: 400, height: 700 }, view, 12), { left: 200, top: 12 })
})

/** A storage that keeps the values in a Map; `broken` throws like a blocked localStorage. */
function memory(broken = false) {
  const values = new Map()
  return {
    values,
    getItem: (key) => {
      if (broken) throw new Error('blocked')
      return values.get(key) ?? null
    },
    setItem: (key, value) => {
      if (broken) throw new Error('blocked')
      values.set(key, value)
    }
  }
}

test('the tour opens by itself once: the first visit, not after it showed', () => {
  const storage = memory()
  assert.equal(firstVisit('app', storage), true)
  markSeen('app', storage)
  assert.equal(firstVisit('app', storage), false)
  assert.equal(storage.values.get(tourKey('app')), 'seen')
  // Each tour has its own flag: a game tour still opens the first time
  assert.equal(firstVisit('dance', storage), true)
})

test('without storage the tour opens on each visit, and saving does not throw', () => {
  for (const storage of [memory(true), null]) {
    assert.equal(firstVisit('app', storage), true)
    markSeen('app', storage)
    assert.equal(firstVisit('app', storage), true)
  }
})
