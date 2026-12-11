// Catch the Stars check: drives GameState with stars placed on the player and checks that
//   - the popup number is the number the score grows by (with and without 2x, at any combo),
//   - the milestone and level up at 10 fire when a 2x catch jumps from 9 to 11,
//   - the catch zone is the same share of the body on a phone and on a TV,
//   - the fall speed stops at its top speed,
//   - a Star Rush round ends at 90 s, and the endless game never ends.
//
//   npx esbuild --bundle --platform=node scripts/stars-sim/score.ts --outfile=/tmp/stars.mjs && node /tmp/stars.mjs
import { GameState, RUSH_MS } from '../../src/modes/stars/StarsState'
import { LEVELS } from '../../src/modes/stars/levels'

/** Top fall speed of Big kid, the level these checks play. */
const MAX_FALL_SPEED = LEVELS.maxFallSpeed[1]
import type { FallingObject } from '../../src/modes/stars/types'

const FRAME = 1000 / 60
let failures = 0
function check(ok: boolean, what: string): void {
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
}

/** A still star at `bodyY` torso lengths below the top of the head, on the player's center. */
function dropStar(state: GameState, bodyY: number): FallingObject {
  const { headY, torso, x } = state.player
  const star: FallingObject = {
    id: state.objects.length, type: 'star', x: x * state.config.canvasWidth,
    y: (headY + torso * bodyY) * state.config.canvasHeight, speed: 0, size: 40, rotation: 0,
    isGood: true, caught: false, active: true
  }
  state.objects.push(star)
  return star
}

function newState(width: number, height: number, headY = 0.3, torso = 0.25, roundMs: number | null = null): GameState {
  const state = new GameState(width, height, roundMs)
  state.updateDimensions(width, height)
  state.setPlayerPosition(0.5, 0.42, 0.58, headY, torso)
  return state
}

// 1. Popup number = score change, for 30 catches in a row, without and with 2x
for (const double of [false, true]) {
  const state = newState(1280, 800)
  if (double) state.activePowerUp = { type: 'double', endTime: Infinity, active: true }
  let ok = true
  let rainbow = false
  for (let i = 0; i < 30; i++) {
    const before = state.score
    dropStar(state, 0.6)
    state.update(FRAME, 0)
    const popup = state.scorePopups[state.scorePopups.length - 1]
    if (popup.value !== state.score - before) {
      ok = false
      console.log(`  combo ${state.combo}: popup +${popup.value}, score +${state.score - before}`)
    }
    rainbow ||= popup.rainbow
  }
  check(ok, `popup number equals the score change for 30 catches${double ? ' with 2x' : ''} (combo up to ${state.combo})`)
  check(rainbow, `a combo of 5 or more still shows a rainbow popup${double ? ' with 2x' : ''}`)
}

// 2. Milestone at 10 with 2x: 9 -> 11
{
  const state = newState(1280, 800)
  for (let i = 0; i < 9; i++) {
    dropStar(state, 0.6)
    state.update(FRAME, 0)
  }
  state.activePowerUp = { type: 'double', endTime: Infinity, active: true }
  dropStar(state, 0.6)
  const result = state.update(FRAME, 0)
  check(state.score === 11 && result.milestone === 10 && state.level === 2,
    `2x catch from 9: score ${state.score}, milestone ${result.milestone}, level ${state.level} (want 11, 10, 2)`)
  dropStar(state, 0.6)
  check(state.update(FRAME, 0).milestone === 0, 'no second milestone at 13')
}

// 3. Every multiple of 10 fires exactly once, with 2x on and off at random
{
  const state = newState(1280, 800)
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const fired: number[] = []
  for (let i = 0; i < 400; i++) {
    state.activePowerUp = rand() < 0.5
      ? { type: 'double', endTime: Infinity, active: true }
      : { type: null, endTime: 0, active: false }
    dropStar(state, 0.6)
    const { milestone } = state.update(FRAME, 0)
    if (milestone) fired.push(milestone)
  }
  const want = Array.from({ length: Math.floor(state.score / 10) }, (_, i) => (i + 1) * 10)
  check(fired.join() === want.join() && state.level === 1 + Math.floor(state.score / 10),
    `400 random catches to ${state.score}: ${fired.length} milestones, one per 10, level ${state.level}`)
  check(state.config.fallSpeed === MAX_FALL_SPEED, `fall speed stops at ${MAX_FALL_SPEED} (now ${state.config.fallSpeed.toFixed(2)})`)
}

// 4. Catch zone in body sizes: the same body on a phone and a TV, and a small far-away player
for (const [name, w, h, headY, torso] of [
  ['phone 390x844', 390, 844, 0.3, 0.25], ['TV 1920x1080', 1920, 1080, 0.3, 0.25],
  ['far player on a TV', 1920, 1080, 0.45, 0.12]
] as const) {
  const caught = (bodyY: number) => {
    const state = newState(w, h, headY, torso)
    const star = dropStar(state, bodyY)
    state.update(FRAME, 0)
    return star.caught === true
  }
  const want = [[0.2, true], [0.7, true], [1.4, true], [1.7, false], [2.5, false], [-0.2, false]] as const
  const ok = want.every(([y, hit]) => caught(y) === hit)
  check(ok, `${name}: catches from the forehead to the hips only (${want.map(([y]) => `${y}:${caught(y) ? 'catch' : 'miss'}`).join(' ')})`)
}

// 5. Star Rush ends at 90 s; the endless game does not end
{
  const rush = newState(1280, 800, 0.3, 0.25, RUSH_MS)
  let endedAt = -1
  for (let t = 0; t < RUSH_MS + 1000 && endedAt < 0; t += FRAME) {
    if (rush.update(FRAME, t).ended) endedAt = rush.elapsed
  }
  check(endedAt >= RUSH_MS && endedAt < RUSH_MS + FRAME && rush.timeLeft === 0, `Star Rush ends at ${Math.round(endedAt)} ms, time left ${rush.timeLeft}`)
  rush.reset(1)
  check(rush.timeLeft === RUSH_MS && rush.score === 0, 'reset starts a full new round')

  const endless = newState(1280, 800)
  let ended = false
  for (let t = 0; t < 10 * 60_000; t += FRAME) ended ||= endless.update(FRAME, t).ended
  check(!ended && endless.timeLeft === Infinity, 'the endless game does not end in 10 minutes')
}

console.log(failures ? `${failures} failed` : 'all passed')
process.exit(failures ? 1 : 0)
