#!/usr/bin/env node
// Draw check for one or more games: loads the built app (dist) in headless, muted Chrome with a
// fresh profile and simulated players (`?sim=auto`), starts each game from the menu, and fails
// when the play area (the lower middle of the game canvas) is one flat color, or when the page
// has an uncaught error. A flat play area means the game loop runs but the world is not drawn.
// It looks twice: after 3 s of play, and after 3 more seconds of slow frames (about 20 frames a
// second, as on a hot laptop or a cheap tablet; the screen is 2x, so the game also lowers its
// resolution). About 15 s for one game.
//
//   npm run build
//   npm run check:game -- runner                 (Metro Dash)
//   npm run check:game -- runner stars boxing     (one after the other, in one browser)
//
// The first start of each game opens its tutorial by itself: the check fails when it does not
// open, when the round starts under it, or when Skip does not close it.
//
// Then it waits for the main action of the game: arrows shot, punches landed, poses copied, a
// long jump of a fair length (`window.progress`, see src/modes/progress.ts). The check fails
// when the simulated players cannot do it within MAIN_MS of play, so a game whose main move
// the simulator (src/vision/SimVision.ts) cannot do is noticed.
//
// Set SHOT to a folder to save four screenshots of each game: <id>-tutorial.png of the
// tutorial, <id>.png after 3 s of play, <id>-slow.png after the slow frames, and <id>-main.png
// once the main action happened.
// Set LOOK to camera, shadow or avatar to play in that display mode (default: the first one).
// Set SEATED=1, CALM=1 or BIG=1 to play with "I play sitting down", "Calm effects" or "Bigger
// text" on (Settings, src/game/access.ts).
// Set CHROME to use another browser binary (default: Google Chrome in /Applications).
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PLAY_MS = 3000
/** Slow frames: each frame is held this long, for SLOW_PLAY_MS. */
const SLOW_FRAME_MS = 48
const SLOW_PLAY_MS = 3000
/** The countdown before play: 3, 2, 1. */
const COUNTDOWN_MS = 3000
/** The game tutorial shows this long before Skip; the simulated players are in view meanwhile. */
const TUTORIAL_WAIT_MS = 2500
const START_TIMEOUT_MS = 30000
/** The main action of the game must happen this soon after the start of play. */
const MAIN_MS = 45000
const MAIN_POLL_MS = 500
/** The check looks this many times, this far apart; one frame with a full picture passes. */
const LOOKS = 3
const LOOK_GAP_MS = 300
/** The play area is flat when its most common color covers this share of the samples. */
const FLAT_SHARE = 0.95

const games = process.argv.slice(2)
const root = join(import.meta.dirname, '..')
if (!games.length) {
  console.error('Usage: node scripts/game-check.mjs <game id> [game ids...]   (the data-mode of a menu card, e.g. runner)')
  process.exit(2)
}
if (!existsSync(join(root, 'dist', 'index.html'))) {
  console.error('game-check: dist/index.html is missing. Run `npm run build` first.')
  process.exit(2)
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const round = (value) => Math.round(value * 100) / 100
const freePort = () => new Promise((resolve, reject) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close(() => resolve(port))
  }).on('error', reject)
})

/**
 * Runs in the page: samples the lower middle of the game canvas (where the track, the field or
 * the players are) and returns the share of the most common color, in 5 bits per channel.
 */
const FLAT_SHARE_IN_PAGE = `(() => {
  const canvas = document.getElementById('game-canvas')
  const { width, height } = canvas
  const data = canvas.getContext('2d').getImageData(Math.round(width * 0.2), Math.round(height * 0.5), Math.round(width * 0.6), Math.round(height * 0.45)).data
  const counts = new Map()
  let samples = 0
  for (let i = 0; i < data.length; i += 4 * 31) {
    const color = (data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | data[i + 2] >> 3
    counts.set(color, (counts.get(color) ?? 0) + 1)
    samples++
  }
  return Math.max(...counts.values()) / samples
})()`

/** Runs in the page: holds every animation frame SLOW_FRAME_MS until window.slowFrames is false. */
const SLOW_FRAMES_IN_PAGE = `window.slowFrames = true
requestAnimationFrame(function hold() {
  if (!window.slowFrames) return
  const end = performance.now() + ${SLOW_FRAME_MS}
  while (performance.now() < end);
  requestAnimationFrame(hold)
})`

const port = await freePort()
const preview = spawn(join(root, 'node_modules', '.bin', 'vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe']
})
const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const profile = mkdtempSync(join(tmpdir(), 'game-check-'))
let chrome
let failed = 0

try {
  // The preview server prints its address once it listens
  await new Promise((resolve, reject) => {
    let log = ''
    const onData = (chunk) => {
      log += chunk
      if (log.includes(`:${port}`)) resolve()
    }
    preview.stdout.on('data', onData)
    preview.stderr.on('data', onData)
    preview.on('exit', () => reject(new Error(`vite preview exited:\n${log}`)))
  })

  chrome = spawn(chromePath, [
    '--headless=new',
    '--mute-audio',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--window-size=1280,800',
    '--autoplay-policy=no-user-gesture-required',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  // Chrome prints the DevTools address on stderr once it listens
  const browserUrl = await new Promise((resolve, reject) => {
    let log = ''
    chrome.stderr.on('data', (chunk) => {
      log += chunk
      const match = log.match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) resolve(match[1])
    })
    chrome.on('exit', () => reject(new Error(`Chrome exited (set CHROME to the browser binary):\n${log}`)))
  })
  const targets = await (await fetch(`http://127.0.0.1:${new URL(browserUrl).port}/json/list`)).json()
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }))

  let nextId = 1
  const pending = new Map()
  const errors = []
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      // Uncaught errors and unhandled promise rejections both arrive here
      const details = msg.params.exceptionDetails
      const error = details.exception?.description ?? `${details.text} ${details.exception?.value ?? ''}`.trim()
      errors.push(error)
      console.error('[page] uncaught:', error)
    }
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  /** Fails when the play area stays flat for LOOKS looks; returns the share of its most common color in percent. */
  const look = async (when) => {
    let share = 1
    for (let i = 0; i < LOOKS && share >= FLAT_SHARE; i++) {
      if (i > 0) await sleep(LOOK_GAP_MS)
      share = await evaluate(FLAT_SHARE_IN_PAGE)
    }
    if (errors.length) throw new Error('the page has an uncaught error')
    const percent = Math.round(share * 100)
    if (share >= FLAT_SHARE) throw new Error(`the play area is one flat color (${percent}% of it) ${when}: the world is not drawn`)
    return percent
  }
  const shot = async (name) => {
    if (!process.env.SHOT) return
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(process.env.SHOT, name), Buffer.from(data, 'base64'))
  }
  /** Waits until the main-action signal of the game reaches its goal; returns the signal. */
  const mainAction = async (playStart) => {
    for (;;) {
      const progress = await evaluate('window.progress?.() ?? null')
      if (errors.length) throw new Error('the page has an uncaught error')
      if (!progress) throw new Error('the game sets no main-action signal (window.progress, see src/modes/progress.ts)')
      if (progress.value >= progress.goal) return progress
      if (Date.now() - playStart > MAIN_MS) {
        throw new Error(`the main action never happened in ${MAIN_MS / 1000} s of play: ${progress.what} ${round(progress.value)}, needs ${progress.goal}`)
      }
      await sleep(MAIN_POLL_MS)
    }
  }
  const until = async (expression, ms, what) => {
    const end = Date.now() + ms
    while (!(await evaluate(`!!(${expression})`))) {
      if (errors.length) throw new Error('the page has an uncaught error')
      if (Date.now() > end) throw new Error(`${what} after ${ms / 1000} s`)
      await sleep(200)
    }
  }

  await send('Runtime.enable')
  await send('Page.enable')
  // A 2x screen, as on a Mac or a phone: the game lowers its resolution only above 1x
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false })
  // The page never speaks
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'speechSynthesis.speak = (u) => setTimeout(() => u.onend?.(new Event("end")), 10); speechSynthesis.cancel = () => {}'
  })
  // The "Play your way" switches of Settings, before the app reads them
  const access = { seated: !!process.env.SEATED, calm: !!process.env.CALM, bigText: !!process.env.BIG }
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { const key = 'camera-game-settings'; const saved = JSON.parse(localStorage.getItem(key) || '{}'); localStorage.setItem(key, JSON.stringify({ ...saved, ...${JSON.stringify(access)} })) })()`
  })

  for (const id of games) {
    const start = Date.now()
    errors.length = 0
    try {
      // A fresh menu for each game
      await send('Page.navigate', { url: `http://127.0.0.1:${port}/?sim=auto${process.env.LOOK ? `&display=${process.env.LOOK}` : ''}` })
      await until(`document.querySelector('[data-mode="${id}"]')`, START_TIMEOUT_MS, `no menu card [data-mode="${id}"]`)
      // The app tour opens by itself on the first visit
      await sleep(500)
      if (await evaluate(`!!document.querySelector('.tour-skip')`)) {
        await evaluate(`document.querySelector('.tour-skip').click()`)
        await until(`!document.querySelector('.tour')`, 5000, 'the app tour does not close')
      }
      await evaluate(`document.querySelector('[data-mode="${id}"]').click()`)
      // The first start of a game opens its tutorial by itself, and the round waits for it
      await until(`document.querySelector('.tour.auto')`, START_TIMEOUT_MS, 'the game tutorial does not open at the first start')
      await sleep(TUTORIAL_WAIT_MS)
      if (await evaluate(`!!document.querySelector('.calib-skip') || /^\\d$/.test(document.querySelector('.hint')?.textContent ?? '')`)) {
        throw new Error('the round started while the game tutorial showed')
      }
      await shot(`${id}-tutorial.png`)
      await evaluate(`document.querySelector('.tour-skip').click()`)
      await until(`!document.querySelector('.tour')`, 5000, 'Skip does not close the game tutorial')
      // The countdown starts once the simulated players are found; the calibration is skipped
      await until(`document.querySelector('.calib-skip') || document.querySelector('.hint')?.textContent === '3'`, START_TIMEOUT_MS, 'no countdown')
      await evaluate(`document.querySelector('.calib-skip')?.click()`)
      await until(`document.querySelector('.hint')?.textContent === '3'`, START_TIMEOUT_MS, 'no countdown')
      const playStart = Date.now() + COUNTDOWN_MS
      await sleep(COUNTDOWN_MS + PLAY_MS)
      const playing = await look(`after ${PLAY_MS / 1000} s of play`)
      await shot(`${id}.png`)
      await evaluate(SLOW_FRAMES_IN_PAGE)
      await sleep(SLOW_PLAY_MS)
      // The screenshot first: it shows what the failure looks like
      await shot(`${id}-slow.png`)
      const slowed = await look(`after ${SLOW_PLAY_MS / 1000} s of slow frames`)
      await evaluate('window.slowFrames = false')
      const main = await mainAction(playStart)
      await shot(`${id}-main.png`)
      console.log(`game-check: ok   ${id} (${((Date.now() - start) / 1000).toFixed(1)} s; most common color: ${playing}% of the play area, ${slowed}% with slow frames; ${main.what}: ${round(main.value)} after ${((Date.now() - playStart) / 1000).toFixed(0)} s of play)`)
    } catch (error) {
      failed++
      console.error(`game-check: FAIL ${id}: ${error.message}`)
    }
  }
  ws.close()
} catch (error) {
  failed++
  console.error(`game-check: FAIL: ${error.message}`)
} finally {
  chrome?.kill()
  preview.kill()
  await sleep(200)
  rmSync(profile, { recursive: true, force: true })
}
process.exitCode = failed ? 1 : 0
