#!/usr/bin/env node
// Plays every game from the menu to the game-over panel with simulated players (`?sim=auto`)
// in headless Chrome (scripts/shot.mjs: muted, speech stubbed), and saves a screenshot of each
// game-over panel. Catch the Stars has no end: it plays 20 s, then the screenshot, then Back.
// The calibration is skipped. Bowling rolls by itself after 1 s instead of 20 s (window.bowling).
//
//   npm run build && npx vite preview --port 5231 &
//   node scripts/games-sim.mjs http://localhost:5231 <screenshot folder> [game ids...]
import { spawn } from 'node:child_process'
import { join } from 'node:path'

const [base = 'http://localhost:5231', folder = '.', ...only] = process.argv.slice(2)
const GAMES = ['stars', 'runner', 'boxing', 'archery', 'puppets', 'slice', 'dance', 'freeze', 'bowling-solo',
  'duel', 'volley', 'mirror', 'race', 'bowling']
/** Games played at the same time. */
const PARALLEL = 4
const MAX_MS = 8 * 60_000

function steps(id) {
  const start = [
    `click:[data-mode=${id}]`,
    `until:60000:document.querySelector('.calib-skip') || document.querySelector('.hint').textContent === '3'`,
    `eval:document.querySelector('.calib-skip')?.click()`
  ]
  if (id === 'stars') return [...start, 'wait:24000', `shot:${join(folder, `${id}.png`)}`, 'click:.back-button', 'waitfor:.mode-card']
  const fast = id.startsWith('bowling')
    ? [`eval:setInterval(() => { const b = window.bowling; if (b && b.phase === 'aim' && b.phaseTime < 19000) b.phaseStart = b.clock - 19000 }, 200)`]
    : []
  return [...start, ...fast, `until:${MAX_MS}:document.querySelector('.play-again-button')`, 'wait:2500', `shot:${join(folder, `${id}.png`)}`]
}

function play(id) {
  return new Promise((resolve) => {
    const startAt = Date.now()
    const child = spawn('node', [join(import.meta.dirname, 'shot.mjs'), `${base}/?sim=auto`, ...steps(id)], { stdio: ['ignore', 'pipe', 'pipe'] })
    let log = ''
    child.stdout.on('data', (d) => { log += d })
    child.stderr.on('data', (d) => { log += d })
    child.on('exit', (code) => {
      const errors = log.split('\n').filter((l) => /exception|Error/.test(l) && !l.startsWith('[voice]'))
      console.log(`${code === 0 && errors.length === 0 ? 'ok  ' : 'FAIL'} ${id} (${Math.round((Date.now() - startAt) / 1000)} s)`)
      if (code !== 0 || errors.length) console.log(errors.slice(-8).join('\n') || log.split('\n').slice(-8).join('\n'))
      resolve(code === 0 && errors.length === 0)
    })
  })
}

const queue = [...(only.length ? only : GAMES)]
let failed = 0
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (let id = queue.shift(); id; id = queue.shift()) if (!(await play(id))) failed++
}))
process.exit(failed === 0 ? 0 : 1)
