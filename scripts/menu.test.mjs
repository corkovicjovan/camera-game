// Unit tests for the menu filter (src/game/menuGroups.ts) and the badge data of every game
// (src/modes/*/meta.ts). Runs in a second, no browser:
//
//   node --test scripts/menu.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { gameFits, menuRows } from '../src/game/menuGroups.ts'
import { parseSettings, menuFilter, DEFAULT_SETTINGS } from '../src/game/settings.ts'

const modes = join(import.meta.dirname, '..', 'src', 'modes')
const GAMES = await Promise.all(readdirSync(modes)
  .filter((folder) => existsSync(join(modes, folder, 'meta.ts')))
  .map(async (folder) => (await import(join(modes, folder, 'meta.ts'))).meta))
GAMES.sort((a, b) => a.order - b.order)

const ids = (rows) => rows.flatMap((row) => row.games.map((game) => game.id))

test('every game has an age, a player count and a body need that match its other fields', () => {
  for (const game of GAMES) {
    assert.ok([3, 5, 7].includes(game.age), `${game.id}: age`)
    assert.ok(['hands', 'arms', 'body', 'jump'].includes(game.body), `${game.id}: body`)
    const joinable = (game.maxPeople ?? game.players) > 1 || (game.hands ?? 0) > 1
    const count = game.players === 2 ? 2 : joinable ? '1-2' : 1
    assert.equal(game.playerCount, count, `${game.id}: playerCount`)
  }
})

test('without a filter the menu shows every game once, whatever the difficulty', () => {
  const shown = ids(menuRows(GAMES))
  assert.deepEqual([...shown].sort(), GAMES.map((game) => game.id).sort())
  assert.deepEqual(ids(menuRows(GAMES, null)), shown)
})

test('a game fits when the kids are old enough and it takes that many players', () => {
  const game = (age, playerCount) => ({ id: 'x', age, playerCount })
  assert.equal(gameFits(game(5, 1), { age: 5, players: 1 }), true)
  assert.equal(gameFits(game(3, 1), { age: 7, players: 1 }), true)
  assert.equal(gameFits(game(7, 1), { age: 5, players: 1 }), false)
  assert.equal(gameFits(game(3, 2), { age: 3, players: 1 }), false)
  assert.equal(gameFits(game(3, 1), { age: 3, players: 2 }), false)
  assert.equal(gameFits(game(3, '1-2'), { age: 3, players: 1 }), true)
  assert.equal(gameFits(game(3, '1-2'), { age: 3, players: 2 }), true)
})

test('each filter shows only fitting games, at least one, and drops empty rows', () => {
  for (const age of [3, 5, 7]) {
    for (const players of [1, 2]) {
      const filter = { age, players }
      const rows = menuRows(GAMES, filter)
      const shown = ids(rows)
      assert.ok(shown.length > 0, `${age}+ ${players}: no game`)
      assert.deepEqual(shown.sort(), GAMES.filter((game) => gameFits(game, filter)).map((game) => game.id).sort())
      for (const row of rows) assert.ok(row.games.length > 0)
    }
  }
  // 2 players hides the 1-player-only games
  assert.ok(!ids(menuRows(GAMES, { age: 7, players: 2 })).includes('archery'))
})

test('the filter is off by default and keeps its choices when it turns off', () => {
  assert.equal(DEFAULT_SETTINGS.filter, false)
  assert.equal(menuFilter(parseSettings(null)), null)
  const on = parseSettings('{"filter":true,"filterAge":3,"filterPlayers":2}')
  assert.deepEqual(menuFilter(on), { age: 3, players: 2 })
  const off = parseSettings(JSON.stringify({ ...on, filter: false }))
  assert.equal(menuFilter(off), null)
  assert.equal(off.filterAge, 3)
  assert.deepEqual(menuFilter(parseSettings('{"filter":"yes","filterAge":4,"filterPlayers":3}')), null)
  assert.deepEqual(menuFilter(parseSettings('{"filter":true,"filterAge":4,"filterPlayers":3}')), { age: 5, players: 1 })
})
