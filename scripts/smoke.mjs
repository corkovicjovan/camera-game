#!/usr/bin/env node
// Start test: loads the built app (dist) in headless, muted Chrome with a fresh profile, and fails
// when the menu does not show the game cards within 15 s, or when the page has an uncaught error
// or an unhandled promise rejection. The app tour must open by itself on the first visit. Then it
// reloads the page (a returning visit, with the saved settings of the first visit) and checks the
// same again; the tour must not open again. No game starts.
//
//   npm run smoke     (builds with vite first, then runs this script)
//
// Set CHROME to use another browser binary (default: Google Chrome in /Applications).
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const MENU_TIMEOUT_MS = 15000
const root = join(import.meta.dirname, '..')
if (!existsSync(join(root, 'dist', 'index.html'))) {
  console.error('smoke: dist/index.html is missing. Run `npm run build` first, or use `npm run smoke`.')
  process.exit(2)
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const freePort = () => new Promise((resolve, reject) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close(() => resolve(port))
  }).on('error', reject)
})

const port = await freePort()
const preview = spawn(join(root, 'node_modules', '.bin', 'vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe']
})
const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const profile = mkdtempSync(join(tmpdir(), 'smoke-'))
let chrome
const errors = []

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
  const cardCount = async () => {
    const { result } = await send('Runtime.evaluate', { expression: 'document.querySelectorAll(".mode-card").length', returnByValue: true })
    return result.value ?? 0
  }

  await send('Runtime.enable')
  await send('Page.enable')
  // The page never speaks
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'speechSynthesis.speak = (u) => setTimeout(() => u.onend?.(new Event("end")), 10)' })

  for (const visit of ['first visit', 'returning visit']) {
    if (visit === 'first visit') await send('Page.navigate', { url: `http://127.0.0.1:${port}/` })
    else await send('Page.reload', { ignoreCache: true })
    const start = Date.now()
    let cards = 0
    while (!(cards = await cardCount()) && !errors.length && Date.now() - start < MENU_TIMEOUT_MS) await sleep(200)
    // A start error can come just after the menu shows
    await sleep(500)
    if (errors.length) throw new Error(`${visit}: the page has an uncaught error`)
    if (!cards) throw new Error(`${visit}: no game cards on the menu after ${MENU_TIMEOUT_MS / 1000} s`)
    const { result: tour } = await send('Runtime.evaluate', { expression: 'document.querySelector(".tour") !== null', returnByValue: true })
    if (tour.value !== (visit === 'first visit')) throw new Error(`${visit}: the app tour is ${tour.value ? 'open' : 'not open'}`)
    console.log(`smoke: ${visit}: ${cards} game cards after ${((Date.now() - start) / 1000).toFixed(1)} s, tour ${tour.value ? 'open' : 'closed'}, no uncaught error`)
  }
  ws.close()
} catch (error) {
  console.error(`smoke: FAIL: ${error.message}`)
  process.exitCode = 1
} finally {
  chrome?.kill()
  preview.kill()
  await sleep(200)
  rmSync(profile, { recursive: true, force: true })
}
