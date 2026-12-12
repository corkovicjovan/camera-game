// Tests of the colors for color-blind players (src/game/colorVision.ts) and text contrast:
// the player colors stay apart with protanopia and deuteranopia, each player also has a
// shape of its own, and the shell colors fixed for contrast keep WCAG AA. Runs in a second:
//
//   node --test scripts/colors.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { colorDistance, contrast } from '../src/game/colorVision.ts'
import { PLAYER_COLORS, PLAYER_SHAPES, PLAYER_SYMBOLS } from '../src/renderer/playerMarks.ts'

/** CIEDE2000 above this: two colors look clearly different side by side. */
const APART = 12

test('the player colors look different with normal vision, protanopia and deuteranopia', () => {
  for (const vision of ['normal', 'protan', 'deutan']) {
    for (let i = 0; i < PLAYER_COLORS.length; i++) {
      for (let j = i + 1; j < PLAYER_COLORS.length; j++) {
        const d = colorDistance(PLAYER_COLORS[i], PLAYER_COLORS[j], vision)
        assert.ok(d >= APART, `${vision}: players ${i} and ${j} (${PLAYER_COLORS[i]}, ${PLAYER_COLORS[j]}) are only ${d.toFixed(1)} apart`)
      }
    }
  }
})

test('each player has a shape of its own, so the color is never the only sign', () => {
  assert.equal(PLAYER_SHAPES.length, PLAYER_COLORS.length)
  assert.equal(new Set(PLAYER_SHAPES).size, PLAYER_SHAPES.length)
  assert.equal(new Set(PLAYER_SYMBOLS).size, PLAYER_SYMBOLS.length)
})

test('the simulation knows red-green pairs that color-blind players confuse', () => {
  // Red and green: far apart for most, close with deuteranopia
  assert.ok(colorDistance('#FF0000', '#00A000', 'normal') > 50)
  assert.ok(colorDistance('#D84040', '#7A8C2A', 'deutan') < colorDistance('#D84040', '#7A8C2A', 'normal') / 2)
})

test('white text on the switch pills of Settings has WCAG AA contrast', () => {
  // styles.css .settings-toggle b: off and on (--mint-deep)
  for (const background of ['#5E6480', '#23874F']) assert.ok(contrast('#FFFFFF', background) >= 4.5, background)
  assert.ok(Math.abs(contrast('#FFFFFF', '#000000') - 21) < 0.01)
})
