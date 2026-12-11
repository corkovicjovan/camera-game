#!/usr/bin/env node
// Plays every game from the menu to the game-over panel with simulated players (`?sim=auto`)
// in headless Chrome (scripts/shot.mjs: muted, speech stubbed), and saves a screenshot of each
// game-over panel. Catch the Stars has no end: it plays 20 s, then the screenshot, then Back.
// Magic Playroom has no end either: it plays each of its 3 scenes (window.playroom moves on to
// the next one), with a screenshot of each, then Back.
// Star Rush (the timed Catch the Stars) plays its 90 s to the panel. Dance Party plays twice
// (Play again) and fails when the second routine is the same as the first (window.dance).
// The calibration is skipped. Bowling rolls by itself after 1 s instead of 20 s (window.bowling).
// A game id with ":<n>" plays with only n simulated people, for games that friends can join
// (the simulator brings `maxPeople` people): "shapewall:1" is Shape Wall solo, "shapewall" with two.
// In Space Flap the stick figure flaps toward the next star and steps toward it (window.spaceflap),
// because the random arm swings of ?sim=auto do not flap both arms together.
//
//   npm run build && npx vite preview --port 5231 &
//   node scripts/games-sim.mjs http://localhost:5231 <screenshot folder> [game ids...]
//
// Set DISPLAY_MODE to play in another display mode (camera, shadow or avatar; default: Camera, as each run starts with a
// fresh browser profile), and COSTUME to dress the robot of Avatar mode (cape, cat-ears, crown or helmet).
// Set LEVEL to play at another age preset (0 Little, 1 Big kid, 2 Grown-up; default: Big kid).
// The screenshots of LEVEL 0 and 2 get "-L0" or "-L2" at the end of the name.
import { spawn } from 'node:child_process'
import { join } from 'node:path'

const [base = 'http://localhost:5231', folder = '.', ...only] = process.argv.slice(2)
const GAMES = ['stars', 'stars-rush', 'windowwipe', 'playroom', 'runner', 'boxing', 'archery', 'puppets', 'slice', 'beatblocks', 'bodybop', 'goalie:1',
  'goalie', 'spaceflap', 'bowling-solo', 'sportsday', 'dance', 'freeze', 'shapewall:1', 'shapewall', 'duel-solo', 'volley-solo', 'mirror-solo',
  'race-solo', 'duel', 'volley', 'mirror', 'race', 'bowling']
/** Games played at the same time. */
const PARALLEL = 4
const MAX_MS = 8 * 60_000

/** Replaces the ?sim=auto moves of player 1 in Space Flap: flap while below the next star, step toward it. */
const SPACEFLAP_PILOT = `sim.animate = (p, i, now) => {
  const s = window.spaceflap
  const b = s.bird
  const star = s.things.filter((t) => t.active && t.kind !== 'rock' && t.x > b.x - b.r).sort((a, c) => a.x - c.x)[0]
  const goalY = star ? star.y : s.height / 2
  p.x = Math.max(0.15, Math.min(0.85, p.x + Math.sign((star ? star.x : s.width / 2) - b.x) * 0.006))
  p.flap = (p.flap ?? 0) + (b.y > goalY ? 0.25 : 0.02)
  p.leftArm = p.rightArm = 1.5 + Math.sin(p.flap) * 1.1
  p.squat = 0
}`
const display = (process.env.DISPLAY_MODE ? `&display=${process.env.DISPLAY_MODE}` : '') +
  (process.env.COSTUME ? `&costume=${process.env.COSTUME}` : '')
const level = process.env.LEVEL ?? '1'
if (!['0', '1', '2'].includes(level)) throw new Error(`LEVEL must be 0, 1 or 2, not ${level}`)
const levelParam = `&level=${level}`
const shotSuffix = level === '1' ? '' : `-L${level}`

function steps(entry) {
  const [id, people] = entry.split(':')
  const name = `${people ? `${id}-${people}p` : id}${shotSuffix}`
  const start = [
    `click:[data-mode=${id}]`,
    // Fewer people: remove the others before the round starts, so they never get a player number
    ...(people ? [`until:30000:window.sim?.people.length > 0`, `eval:void window.sim.people.splice(${people})`] : []),
    `until:60000:document.querySelector('.calib-skip') || document.querySelector('.hint').textContent === '3'`,
    `eval:document.querySelector('.calib-skip')?.click()`
  ]
  if (id === 'stars') return [...start, 'wait:24000', `shot:${join(folder, `${name}.png`)}`, 'click:.back-button', 'waitfor:.mode-card']
  if (id === 'playroom') {
    const scene = (n) => [`until:20000:playroom.scene === ${n}`, 'wait:10000', `shot:${join(folder, `${name}-${n + 1}.png`)}`,
      'eval:playroom.sceneAt = playroom.clock - 60000']
    return [...start, 'wait:4000', ...scene(0), ...scene(1), ...scene(2), 'until:20000:playroom.scene === 0',
      'click:.back-button', 'waitfor:.mode-card']
  }
  const fast = id.startsWith('bowling')
    ? [`eval:setInterval(() => { const b = window.bowling; if (b && b.phase === 'aim' && b.phaseTime < 19000) b.phaseStart = b.clock - 19000 }, 200)`]
    : id === 'spaceflap' ? [`eval:${SPACEFLAP_PILOT}`] : []
  // Play again only hides the panel, so wait for a visible button
  const end = [`until:${MAX_MS}:document.querySelector('.play-again-button')?.checkVisibility()`, 'wait:2500']
  if (id === 'dance') {
    // Second round: a new routine (the first one is kept in window.firstRoutine)
    return [...start, ...end, `shot:${join(folder, `dance-1${shotSuffix}.png`)}`,
      `eval:window.firstRoutine = dance.routine; console.log('[routine 1] ' + dance.routine.name + ': ' + dance.routine.key)`,
      'click:.play-again-button', `until:30000:dance.routine !== window.firstRoutine`,
      `eval:console.log('[routine 2] ' + dance.routine.name + ': ' + dance.routine.key); if (dance.routine.key === window.firstRoutine.key) throw new Error('Dance Party played the same routine twice')`,
      ...end, `shot:${join(folder, `dance-2${shotSuffix}.png`)}`]
  }
  return [...start, ...fast, ...end, `shot:${join(folder, `${name}.png`)}`]
}

function play(id) {
  return new Promise((resolve) => {
    const startAt = Date.now()
    const child = spawn('node', [join(import.meta.dirname, 'shot.mjs'), `${base}/?sim=auto${display}${levelParam}`, ...steps(id)], { stdio: ['ignore', 'pipe', 'pipe'] })
    let log = ''
    child.stdout.on('data', (d) => { log += d })
    child.stderr.on('data', (d) => { log += d })
    child.on('exit', (code) => {
      const errors = log.split('\n').filter((l) => /exception|Error/.test(l) && !l.startsWith('[voice]'))
      console.log(`${code === 0 && errors.length === 0 ? 'ok  ' : 'FAIL'} ${id} (${Math.round((Date.now() - startAt) / 1000)} s)`)
      for (const line of log.split('\n')) if (line.includes('[routine')) console.log(`     ${line}`)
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
