#!/usr/bin/env node
// Measures how smoothly each game renders, in headless Chrome with the simulated players.
//
//   node scripts/bench/render.mjs <url> [--games stars,runner] [--seconds 60] [--runs gpu:1,gpu:4,cpu:4] [--json out.json]
//
// The url should end in `?sim=auto` so the stick figures play on their own, for example
// http://localhost:5173/?sim=auto. Each game runs for the given time at 1280x800 with a
// device pixel ratio of 2, once per run. A run is `<canvas>:<cpu throttle>`: `gpu` keeps the
// normal GPU canvas, `cpu` turns the GPU off so Chrome paints the canvas in software, as on
// many cheap tablets and phones. Throttle 4 makes the CPU 4x slower. When a round ends, the
// script presses "Play again".
//
// For each run it prints:
//   frame p50/p95/max   time between animation frames, in ms
//   work p50/p95        time spent inside the animation frame callbacks, in ms
//   long                tasks over 50 ms
//   gc                  garbage collection: count, total ms and longest pause, from a trace
//   heap                JS heap growth over the run, in MB
//   dpr                 canvas pixels per CSS pixel at the end (the game lowers it when frames are slow)
//
// Set CHROME to use another browser binary. Audio is muted.

import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const args = process.argv.slice(2)
const url = args.find(a => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--'))
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
if (!url) {
  console.error('Usage: node scripts/bench/render.mjs <url> [--games a,b] [--seconds 60] [--runs gpu:1,gpu:4,cpu:4] [--json out.json]')
  process.exit(2)
}
const seconds = Number(option('seconds', '60'))
const runs = option('runs', 'gpu:1,gpu:4,cpu:4').split(',').map(r => {
  const [canvas, throttle] = r.split(':')
  return { gpu: canvas !== 'cpu', throttle: Number(throttle ?? 1) }
})
const jsonPath = option('json', null)

const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

// Runs in the page: times every animation frame and every long task
const RECORDER = `(() => {
  const rec = window.__bench = { deltas: [], work: [], longTasks: [], last: 0 }
  const raf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => raf((t) => {
    const start = performance.now()
    cb(t)
    rec.work.push(performance.now() - start)
  })
  const tick = (t) => {
    if (rec.last) rec.deltas.push(t - rec.last)
    rec.last = t
    raf(tick)
  }
  raf(tick)
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) rec.longTasks.push(e.duration)
  }).observe({ type: 'longtask' })
  // Keep the game going: start the next round whenever one ends
  setInterval(() => document.querySelector('.play-again-button')?.click(), 500)
})()`

async function openChrome(gpu = true) {
  const profile = mkdtempSync(join(tmpdir(), 'bench-'))
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--mute-audio',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--window-size=1280,800',
    '--enable-precise-memory-info',
    '--js-flags=--expose-gc',
    '--autoplay-policy=no-user-gesture-required',
    ...(gpu ? [] : ['--disable-gpu', '--disable-accelerated-2d-canvas']),
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] })

  const browserUrl = await new Promise((resolve, reject) => {
    let log = ''
    chrome.stderr.on('data', (chunk) => {
      log += chunk
      const match = log.match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) resolve(match[1])
    })
    chrome.on('exit', () => reject(new Error(`Chrome exited:\n${log}`)))
  })
  const { port } = new URL(browserUrl)
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const page = targets.find(t => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }))

  let nextId = 1
  const pending = new Map()
  const listeners = new Map()
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      console.log('[page] exception:', msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text)
    } else if (listeners.has(msg.method)) {
      listeners.get(msg.method)(msg.params)
    }
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
  const on = (method, fn) => listeners.set(method, fn)
  const close = async () => {
    ws.close()
    chrome.kill()
    await sleep(300)
    rmSync(profile, { recursive: true, force: true })
  }
  return { send, on, close }
}

async function evaluate(send, expression) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
  return result.value
}

/** Collects a trace and sums the garbage collection events in it. */
async function readGc(send, on) {
  const events = []
  on('Tracing.dataCollected', ({ value }) => events.push(...value))
  const done = new Promise(resolve => on('Tracing.tracingComplete', resolve))
  await send('Tracing.end')
  await done
  const gc = events.filter(e => e.ph === 'X' && (e.name === 'MinorGC' || e.name === 'MajorGC'))
  const durations = gc.map(e => e.dur / 1000)
  return {
    count: gc.length,
    major: gc.filter(e => e.name === 'MajorGC').length,
    totalMs: durations.reduce((a, b) => a + b, 0),
    maxMs: durations.length ? Math.max(...durations) : 0
  }
}

const quantile = (values, q) => {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
}

async function benchGame(game, { gpu, throttle }) {
  const { send, on, close } = await openChrome(gpu)
  try {
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false })
    await send('Page.navigate', { url })
    await evaluate(send, `new Promise(r => { const t = () => document.querySelector('[data-mode="${game}"]') ? r() : setTimeout(t, 100); t() })`)
    await evaluate(send, RECORDER)
    await evaluate(send, `document.querySelector('[data-mode="${game}"]').click()`)
    // Let the countdown run and the round get busy before measuring
    await sleep(5000)
    await send('Emulation.setCPUThrottlingRate', { rate: throttle })
    await evaluate(send, 'gc(); __bench.deltas.length = 0; __bench.work.length = 0; __bench.longTasks.length = 0')
    const heapStart = await evaluate(send, 'performance.memory.usedJSHeapSize')
    await send('Tracing.start', { categories: 'v8,devtools.timeline', transferMode: 'ReportEvents' })
    await sleep(seconds * 1000)
    const gc = await readGc(send, on)
    const heapEnd = await evaluate(send, 'performance.memory.usedJSHeapSize')
    const dpr = await evaluate(send, `(() => { const c = document.getElementById('game-canvas'); return c.width / c.getBoundingClientRect().width })()`)
    const rec = await evaluate(send, '({ deltas: __bench.deltas, work: __bench.work, longTasks: __bench.longTasks })')
    await send('Emulation.setCPUThrottlingRate', { rate: 1 })
    return {
      game,
      canvas: gpu ? 'gpu' : 'cpu',
      throttle,
      frames: rec.deltas.length,
      frameP50: quantile(rec.deltas, 0.5),
      frameP95: quantile(rec.deltas, 0.95),
      frameMax: quantile(rec.deltas, 1),
      workP50: quantile(rec.work, 0.5),
      workP95: quantile(rec.work, 0.95),
      longTasks: rec.longTasks.length,
      gcCount: gc.count,
      gcMajor: gc.major,
      gcTotalMs: gc.totalMs,
      gcMaxMs: gc.maxMs,
      heapGrowthMb: (heapEnd - heapStart) / 1e6,
      dpr
    }
  } finally {
    await close()
  }
}

async function listGames() {
  const { send, close } = await openChrome()
  try {
    await send('Page.enable')
    await send('Page.navigate', { url })
    await sleep(500)
    return await evaluate(send, `new Promise(r => { const t = () => { const b = [...document.querySelectorAll('[data-mode]')]; b.length ? r(b.map(e => e.dataset.mode)) : setTimeout(t, 100) }; t() })`)
  } finally {
    await close()
  }
}

const games = option('games', null)?.split(',') ?? await listGames()
const results = []
const f = (n) => n.toFixed(1).padStart(6)
console.log('game      run      frames  frame p50   p95    max  | work p50  p95  | long | gc n (major)  total   max | heap MB | dpr')
for (const game of games) {
  for (const run of runs) {
    const r = await benchGame(game, run)
    results.push(r)
    console.log(`${game.padEnd(9)} ${r.canvas} ${String(r.throttle).padStart(2)}x ${String(r.frames).padStart(7)}  ${f(r.frameP50)} ${f(r.frameP95)} ${f(r.frameMax)} | ${f(r.workP50)} ${f(r.workP95)} | ${String(r.longTasks).padStart(4)} | ${String(r.gcCount).padStart(4)} (${r.gcMajor}) ${f(r.gcTotalMs)} ${f(r.gcMaxMs)} | ${f(r.heapGrowthMb)} | ${r.dpr.toFixed(2)}`)
  }
}
if (jsonPath) writeFileSync(jsonPath, JSON.stringify(results, null, 2))
