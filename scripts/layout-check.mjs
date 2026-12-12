#!/usr/bin/env node
// Layout check of the cards before a game starts (game/Game.ts showCard): the phone setup guide,
// the rotate card, the camera card and "How do you want to look?". It loads the built app (dist)
// in headless, muted Chrome, starts a two-player game in English and in Serbian at each screen
// size below, and fails when a card is outside the screen, the screen scrolls, a part of a card
// (title, button, note) is outside the card, or a button label wraps or is cut off. It saves a
// screenshot of each card. No camera is used: the game stops at the look card.
//
//   npm run check:layout     (builds with vite first, then runs this script)
//
// Set OUT to the screenshot folder (default layout-shots/), SIZES to check only some sizes
// (e.g. SIZES=320x568,844x390), and CHROME to use another browser binary (default: Google Chrome
// in /Applications).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// [width, height, phone or tablet (touch screen)]
const SIZES = [
  [320, 568, true], [375, 667, true], [390, 844, true], [844, 390, true],
  [768, 1024, true], [1280, 800, false], [1920, 1080, false]
].filter(([width, height]) => !process.env.SIZES || process.env.SIZES.split(',').includes(`${width}x${height}`))
const LANGS = ['en', 'sr']
const GAME = 'duel'
const WAIT_MS = 15000

const root = join(import.meta.dirname, '..')
if (!existsSync(join(root, 'dist', 'index.html'))) {
  console.error('layout: dist/index.html is missing. Run `npm run build` first, or use `npm run check:layout`.')
  process.exit(2)
}
const out = resolve(process.env.OUT ?? join(root, 'layout-shots'))
mkdirSync(out, { recursive: true })

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const freePort = () => new Promise((resolve, reject) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close(() => resolve(port))
  }).on('error', reject)
})

// Runs in the page: the problems of the card that shows, and which card it is
const MEASURE = `(() => {
  const card = document.querySelector('.overlay:not(.hidden) > .panel.card')
  if (!card) return null
  const name = card.classList.contains('guide') ? 'guide'
    : card.querySelector('.display-choices') ? 'look'
    : card.querySelector('.card-skip') ? 'rotate'
    : card.querySelector('.card-allow') ? 'camera' : 'other'
  const problems = []
  const inside = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1
  const box = card.getBoundingClientRect()
  // The setup guide has a picture and three steps to read: on a phone held upright it is longer
  // than the screen and scrolls. The other cards fit the screen.
  const mayScroll = name === 'guide' && innerHeight > innerWidth
  if (!inside(box, { left: 0, top: 0, right: innerWidth, bottom: mayScroll ? Infinity : innerHeight })) problems.push('card outside the screen')
  const overlay = card.parentElement
  if (!mayScroll && overlay.scrollHeight > overlay.clientHeight + 1) problems.push('the screen scrolls: ' + overlay.scrollHeight + ' px of content in ' + overlay.clientHeight + ' px')
  const describe = (el) => el.tagName.toLowerCase() + '.' + [...el.classList].join('.') + ' "' + el.textContent.trim().replace(/\\s+/g, ' ').slice(0, 30) + '"'
  for (const el of card.querySelectorAll('h1, p, button')) {
    if (el.getClientRects().length === 0) continue
    if (!inside(el.getBoundingClientRect(), box)) problems.push(describe(el) + ' outside the card')
    if (el.scrollWidth > el.clientWidth + 1) problems.push(describe(el) + ' text cut off')
  }
  for (const button of card.querySelectorAll('button')) {
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT)
    for (let node; (node = walker.nextNode());) {
      if (!node.textContent.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const tops = new Set([...range.getClientRects()].map(r => Math.round(r.top)))
      if (tops.size > 1) problems.push(describe(button) + ' label wraps')
    }
  }
  return { name, problems }
})()`

const port = await freePort()
const preview = spawn(join(root, 'node_modules', '.bin', 'vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe']
})
const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const profile = mkdtempSync(join(tmpdir(), 'layout-'))
let chrome
const failures = []

try {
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
    '--window-size=1920,1080',
    '--hide-scrollbars',
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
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
  const waitFor = async (expression, what) => {
    const until = Date.now() + WAIT_MS
    let value
    while (!(value = await evaluate(expression))) {
      if (Date.now() > until) throw new Error(`no ${what} after ${WAIT_MS / 1000} s`)
      await sleep(150)
    }
    return value
  }

  await send('Page.enable')
  // The page never speaks
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'speechSynthesis.speak = (u) => setTimeout(() => u.onend?.(new Event("end")), 10)' })
  const origin = `http://127.0.0.1:${port}/`
  const CARD = '.overlay:not(.hidden) > .panel.card'

  // Checks the card that shows and saves its screenshot; returns which card it is
  const checkCard = async (lang, size) => {
    await waitFor(`[...document.querySelector('${CARD}:not([data-checked])')?.querySelectorAll('img') ?? [null]].every(img => img?.complete)`, 'card')
    await sleep(400) // fonts
    const { name, problems } = await evaluate(MEASURE)
    await evaluate(`document.querySelector('${CARD}').dataset.checked = ''`)
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(out, `${name}-${lang}-${size}.png`), Buffer.from(data, 'base64'))
    const label = `${name} ${lang} ${size}`
    if (problems.length) {
      failures.push(label)
      console.log(`FAIL ${label}:\n  ${problems.join('\n  ')}`)
    } else {
      console.log(`ok   ${label}`)
    }
    return name
  }

  for (const lang of LANGS) {
    for (const [width, height, touch] of SIZES) {
      const size = `${width}x${height}`
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: touch ? 2 : 1, mobile: touch })
      await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 })
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: touch ? 'coarse' : 'fine' }, { name: 'hover', value: touch ? 'none' : 'hover' }] })
      // A first start in this language: no saved look, no camera answer, the app tour already seen
      await send('Page.navigate', { url: origin })
      await waitFor('document.readyState === "complete"', 'page')
      await evaluate(`localStorage.clear(); localStorage.setItem('camera-game-lang', '${lang}');
        localStorage.setItem('camera-game-tour-app', 'seen')`)
      await send('Page.navigate', { url: origin })
      // A phone shows the setup guide first
      if (await waitFor(`document.querySelector('${CARD}.guide') ? 'guide' : document.querySelector('.mode-card') ? 'menu' : ''`, 'menu') === 'guide') {
        await checkCard(lang, size)
        await evaluate(`document.querySelector('.guide-done').click()`)
        await waitFor('document.querySelector(".mode-card")', 'game card on the menu')
      }
      await evaluate(`(document.querySelector('.mode-card[data-mode="${GAME}"]') ?? document.querySelector('.mode-card')).click()`)

      // Each card on the way to the look card: check it, then press its button
      for (let name; (name = await checkCard(lang, size)) !== 'look';) {
        if (name === 'other' || name === 'guide') throw new Error(`${lang} ${size}: an unexpected card`)
        await evaluate(`document.querySelector('${CARD} :is(.card-skip, .card-allow)').click()`)
      }
    }
  }
  ws.close()
  console.log(`layout: screenshots in ${out}`)
  if (failures.length) {
    console.error(`layout: FAIL: ${failures.length} card(s) do not fit`)
    process.exitCode = 1
  }
} catch (error) {
  console.error(`layout: FAIL: ${error.message}`)
  process.exitCode = 1
} finally {
  chrome?.kill()
  preview.kill()
  await sleep(200)
  rmSync(profile, { recursive: true, force: true })
}
