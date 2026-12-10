#!/usr/bin/env node
// Player identity in the real game shell, with simulated players (`?sim`) in headless Chrome
// (scripts/shot.mjs: muted, speech stubbed). Each check throws in the page when it fails.
//
//   npm run build && npx vite preview --port 5231 &
//   node scripts/players-sim/shell.mjs http://localhost:5231 [screenshot folder]
//
// 1. Bowling Party: Pink walks out during Blue's turn. Blue still aims (the game gets Blue's
//    poses) and no "come back" hint shows. On Pink's turn the hint says "Waiting for player 2";
//    it goes when she comes back. Then the kids swap places: Blue stays player 0.
// 2. Copy Cat: Pink walks out while Blue leads. Blue's pose turn goes on; the round waits for
//    Pink only when her copy turn comes.
// 3. Solo Bowling: a second person walks in and passes the player; the game keeps following
//    the player.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const base = process.argv[2] ?? 'http://localhost:5231'
const shots = process.argv[3]
const shot = (name) => (shots ? [`shot:${join(shots, name)}`] : [])

/** A check in the page: `cond` is a JavaScript expression; `what` is printed when it fails. */
const check = (cond, what) => `eval:(() => { if (!(${cond})) throw new Error(${JSON.stringify(what)}) })()`
const hint = `document.querySelector('.hint')`
const hintText = `(${hint}.classList.contains('visible') ? ${hint}.textContent : '')`
const newPerson = (x) => `{ x: ${x}, squat: 0, lift: 0, leftArm: 0.25, rightArm: 0.25, leftHand: null, rightHand: null, size: 1 }`
/** Moves sim person i to x in small steps, like walking (about 0.3 camera widths per second). */
const walk = (i, x) => `eval:new Promise((done) => { const p = sim.people[${i}]; const iv = setInterval(() => {
  const d = ${x} - p.x; p.x += Math.sign(d) * Math.min(Math.abs(d), 0.01); if (Math.abs(d) < 1e-6) { clearInterval(iv); done() } }, 33) })`
/** Starts a game from the menu, skips the calibration, and waits until the round runs. */
const start = (id) => [
  `click:[data-mode=${id}]`,
  `until:30000:document.querySelector('.calib-skip') || ${hint}.textContent === '3'`,
  `eval:document.querySelector('.calib-skip')?.click()`,
  `until:10000:${hint}.textContent === '1'`,
  'wait:1200'
]

const scenarios = {
  'Bowling Party: Pink away during Blue\'s turn, waiting on her turn, then a swap': [
    ...start('bowling'),
    check('window.bowling.active === 0', 'Blue starts'),
    // Pink walks out of the picture
    'eval:sim.people.splice(1, 1)',
    'wait:2500',
    check(`${hintText} === ''`, 'no hint while Pink is away on Blue\'s turn'),
    // Blue steps left to aim: the game still reads Blue's poses
    walk(0, 0.2),
    'wait:600',
    check('window.bowling.aimX < -0.1', 'Blue aims by stepping while Pink is away'),
    ...shot('bowling-pink-away.png'),
    // Blue's rolls: the test hook makes the ball roll by itself now instead of after 20 s
    `eval:new Promise((done) => { const iv = setInterval(() => { const b = window.bowling
      if (b.active === 0 && b.phase === 'aim') b.phaseStart = b.clock - 19800
      if (b.active === 1 && b.phase === 'aim') { clearInterval(iv); done() } }, 200) })`,
    'wait:2500',
    check(`${hintText} === 'Waiting for player 2'`, 'on Pink\'s turn the hint says "Waiting for player 2"'),
    ...shot('bowling-waiting.png'),
    // Pink comes back
    `eval:sim.people.push(${newPerson(0.7)})`,
    'wait:1200',
    check(`${hintText} === '' && window.bowling.players[1].landmarks !== null`, 'Pink is back: no hint, her poses reach the game'),
    // The kids swap places: Blue walks right, Pink walks left, at the same time
    `eval:Promise.all([${[walk(0, 0.75), walk(1, 0.25)].map((s) => s.slice(5)).join(', ')}])`,
    'wait:600',
    check('window.bowling.players[0].centerX > 0.6 && window.bowling.players[1].centerX < 0.4',
      'after the swap Blue (player 0) stands on the right and Pink (player 1) on the left'),
    ...shot('bowling-swapped.png')
  ],
  'Copy Cat: Pink away while Blue leads': [
    ...start('mirror'),
    'eval:sim.people.splice(1, 1)',
    // Blue's turn: show and pose (3.5 s) need only Blue
    'wait:3000',
    check(`${hintText} === ''`, 'no hint while Blue leads and Pink is away'),
    ...shot('mirror-blue-leads.png'),
    // The copy turn is Pink's: the round waits for her
    `until:8000:${hintText} === 'Waiting for player 2'`,
    ...shot('mirror-waiting.png'),
    `eval:sim.people.push(${newPerson(0.7)})`,
    'wait:1200',
    check(`${hintText} === ''`, 'Pink is back: no hint')
  ],
  'Solo Bowling: someone walks in and passes the player': [
    ...start('bowling-solo'),
    check('Math.abs(window.bowling.players[0].centerX - 0.5) < 0.05', 'the player stands in the middle'),
    `eval:sim.people.push(${newPerson(0.95)})`,
    walk(1, 0.2),
    check('Math.abs(window.bowling.players[0].centerX - 0.5) < 0.05', 'the game still follows the player, not the newcomer on the left'),
    check(`${hintText} === ''`, 'no hint'),
    ...shot('solo-guest.png')
  ]
}

let failed = 0
for (const [name, steps] of Object.entries(scenarios)) {
  const run = spawnSync('node', [join(import.meta.dirname, '..', 'shot.mjs'), `${base}/?sim`, ...steps], { encoding: 'utf8' })
  const ok = run.status === 0
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`)
  if (!ok) console.log((run.stdout + run.stderr).split('\n').filter((l) => !l.startsWith('[voice]')).slice(-12).join('\n'))
}
process.exit(failed === 0 ? 0 : 1)
