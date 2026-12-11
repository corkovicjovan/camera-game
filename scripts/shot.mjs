#!/usr/bin/env node
// Takes screenshots of the game in headless Chrome, for checking changes without a camera.
//
//   node scripts/shot.mjs <url> <steps...>
//
// Steps run in order:
//   click:<css selector>   click the first matching element
//   key:<key>              press and release a key (e.g. key:ArrowUp, key:i)
//   hold:<key>:<ms>        hold a key down for ms
//   eval:<javascript>      run JavaScript in the page (e.g. eval:sim.people[0].x=0.2)
//   wait:<ms>              wait
//   waitfor:<css selector> wait until an element matches (up to 30 s)
//   until:<ms>:<javascript> wait until the expression is true in the page (up to ms)
//   shot:<file.png>        save a screenshot
//
// Example (game menu, then the runner with simulated players):
//   node scripts/shot.mjs "http://localhost:5173/?sim=auto" shot:menu.png \
//     'click:[data-mode=runner]' wait:4000 shot:runner.png
//
// Set CHROME to use another browser binary. The page console is printed with a "[page]" prefix.
// The page never speaks: speechSynthesis.speak is stubbed, and each line it would say is printed
// with a "[voice]" prefix.
// Set FAKE_VIDEO to a .y4m or .mjpeg file to use it as the camera (it loops), and
// WINDOW to set the window size (default 1280,800), or PHONE (e.g. 390,844) to emulate a phone
// with a touch screen at that size (headless Chrome has no window narrower than 500 px), and
// CHROME_FLAGS to add Chrome flags (space separated), for example --enable-unsafe-swiftshader.

import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [url, ...steps] = process.argv.slice(2)
if (!url) {
  console.error('Usage: node scripts/shot.mjs <url> <steps...>')
  process.exit(2)
}

const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const profile = mkdtempSync(join(tmpdir(), 'shot-'))
const chrome = spawn(chromePath, [
  '--headless=new',
  '--mute-audio',
  '--remote-debugging-port=0',
  `--user-data-dir=${profile}`,
  `--window-size=${process.env.WINDOW ?? '1280,800'}`,
  '--autoplay-policy=no-user-gesture-required',
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  ...(process.env.FAKE_VIDEO ? [`--use-file-for-fake-video-capture=${process.env.FAKE_VIDEO}`] : []),
  ...(process.env.CHROME_FLAGS?.split(' ').filter(Boolean) ?? []),
  'about:blank'
], { stdio: ['ignore', 'ignore', 'pipe'] })

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

try {
  // Chrome prints the DevTools address on stderr once it listens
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
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      console.log('[page]', msg.params.args.map(a => a.value ?? a.description).join(' '))
    } else if (msg.method === 'Runtime.exceptionThrown') {
      console.log('[page] exception:', msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text)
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
  const keyEvent = (type, key) => send('Input.dispatchKeyEvent', {
    type, key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: 0
  })

  await send('Runtime.enable')
  await send('Page.enable')
  if (process.env.PHONE) {
    const [width, height] = process.env.PHONE.split(',').map(Number)
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true })
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] })
  }
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `speechSynthesis.speak = (u) => { console.log('[voice] ' + u.text); setTimeout(() => u.onend?.(new Event('end')), 400) }
      speechSynthesis.cancel = () => {}`
  })
  await send('Page.navigate', { url })
  await sleep(1500)

  for (const step of steps) {
    const [kind, ...rest] = step.split(':')
    const arg = rest.join(':')
    if (kind === 'wait') {
      await sleep(Number(arg))
    } else if (kind === 'waitfor') {
      const until = Date.now() + 30000
      while (!(await evaluate(`!!document.querySelector(${JSON.stringify(arg)})`))) {
        if (Date.now() > until) throw new Error(`Nothing matches ${arg} after 30 s`)
        await sleep(200)
      }
    } else if (kind === 'until') {
      const [ms, ...code] = rest
      const expression = code.join(':')
      const until = Date.now() + Number(ms)
      while (!(await evaluate(`!!(${expression})`))) {
        if (Date.now() > until) throw new Error(`Still false after ${ms} ms: ${expression}`)
        await sleep(250)
      }
    } else if (kind === 'click') {
      const box = await evaluate(`(() => {
        const r = document.querySelector(${JSON.stringify(arg)})?.getBoundingClientRect()
        return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      })()`)
      if (!box) throw new Error(`Nothing matches ${arg}`)
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 })
      }
    } else if (kind === 'key') {
      await keyEvent('keyDown', arg)
      await keyEvent('keyUp', arg)
    } else if (kind === 'hold') {
      const [key, ms] = arg.split(':')
      await keyEvent('keyDown', key)
      await sleep(Number(ms))
      await keyEvent('keyUp', key)
    } else if (kind === 'eval') {
      const value = await evaluate(arg)
      if (value !== undefined) console.log('[eval]', JSON.stringify(value))
    } else if (kind === 'shot') {
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(arg, Buffer.from(data, 'base64'))
      console.log('saved', arg)
    } else {
      throw new Error(`Unknown step: ${step}`)
    }
  }
  ws.close()
} finally {
  chrome.kill()
  await sleep(200)
  rmSync(profile, { recursive: true, force: true })
}
