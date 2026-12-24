// npm run build && npm run bench:metro (Node 22+, CHROME=/path/to/chrome if needed).
// A fresh, muted Chrome like bench/render.mjs, but no game shell, simulator, camera or audio.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { preview } from 'vite'

const html = readFileSync('dist/metro.html', 'utf8')
assert.match(html, /assets\/metro-.*\.js/)
assert.doesNotMatch(readFileSync('dist/sw.js', 'utf8'), /url:"(?:metro\.html|pixi\/|assets\/(?:metro|PixiTrack)-)/)
assert.match(readFileSync('dist/licenses/pixi/NOTICE.md', 'utf8'), /Mathew Groves/)
const csp = readFileSync('netlify.toml', 'utf8').match(/Content-Security-Policy = "([^"]+)"/)[1]
const server = await preview({ configFile: false, appType: 'mpa', preview: {
  host: '127.0.0.1', port: 0, headers: { 'Content-Security-Policy': csp, 'Permissions-Policy': 'camera=(), microphone=()' }
} })
const origin = `http://127.0.0.1:${server.httpServer.address().port}`
const profile = mkdtempSync(join(tmpdir(), 'metro-bench-'))
const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--enable-gpu', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-background-networking', '--disable-extensions', '--disable-sync', '--disable-component-update',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'
], { stdio: ['ignore', 'ignore', 'inherit', 'pipe', 'pipe'] })

// Chrome's debugging pipe is private to this child. No existing browser tabs or debugging port.
let id = 0, buffer = '', loaded
const pending = new Map(), problems = []
chrome.stdio[4].setEncoding('utf8').on('data', data => {
  buffer += data
  let boundary
  while ((boundary = buffer.indexOf('\0')) >= 0) {
    const msg = JSON.parse(buffer.slice(0, boundary))
    buffer = buffer.slice(boundary + 1)
    if (msg.method === 'Page.loadEventFired') loaded?.resolve()
    if (msg.method === 'Network.requestWillBeSent') {
      const url = new URL(msg.params.request.url)
      if (url.origin !== origin || /^\/(voice|music|models|mediapipe)\//.test(url.pathname)) problems.push(url.pathname)
    }
    if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) problems.push(msg.params.response.url)
    const p = pending.get(msg.id)
    if (!p) continue
    pending.delete(msg.id)
    if (msg.error) p.reject(new Error(msg.error.message))
    else p.resolve(msg.result)
  }
})
function send(method, params = {}, sessionId) {
  const request = Promise.withResolvers()
  pending.set(++id, request)
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
  return request.promise
}
const quantile = (values, q) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * q) - 1]
const median = values => {
  const sorted = values.toSorted((a, b) => a - b)
  return (sorted[Math.floor(values.length / 2)] + sorted[Math.floor((values.length - 1) / 2)]) / 2
}
const sum = values => values.reduce((a, b) => a + b, 0)
const timeout = AbortSignal.timeout(120000)
const exited = once(chrome, 'exit')
async function measure() {
  const { targetInfos } = await send('Target.getTargets')
  const { targetId } = targetInfos.find(t => t.type === 'page')
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const page = (method, params) => send(method, params, sessionId)
  const evaluate = async expression => {
    const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  await page('Page.enable')
  await page('Network.enable')
  await page('Network.setCacheDisabled', { cacheDisabled: true })
  await page('Performance.enable')
  await page('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 2, mobile: false })
  await page('Page.bringToFront')
  const open = async renderer => {
    loaded = Promise.withResolvers()
    await page('Page.navigate', { url: `${origin}/metro.html?renderer=${renderer}&bench` })
    await loaded.promise
    const info = await evaluate('window.metro.then(m => m.info)')
    const dimensions = await evaluate(`Array.from(document.querySelectorAll('main canvas'), c =>
      [c.clientWidth, c.clientHeight, c.width, c.height, devicePixelRatio])`)
    assert.deepEqual(dimensions, Array(info.active === 'pixi' ? 2 : 1).fill([1280, 800, 2560, 1600, 2]))
    assert.deepEqual(problems, [])
    return info
  }
  const counters = async () => {
    const { metrics } = await page('Performance.getMetrics')
    const { processInfo } = await send('SystemInfo.getProcessInfo')
    const cpu = type => sum(processInfo.filter(p => p.type === type).map(p => p.cpuTime))
    return { heap: metrics.find(m => m.name === 'JSHeapUsedSize').value, renderer: cpu('renderer'), gpu: cpu('GPU') }
  }
  console.log((await send('Browser.getVersion')).product, cpus()[0].model)
  const { featureStatus } = (await send('SystemInfo.getInfo')).gpu
  console.log('Chrome acceleration status:', { canvas: featureStatus.canvas, webgl2: featureStatus.webgl2 })
  const runs = []
  let expected, canvasFiles
  for (const renderer of ['canvas', 'pixi', 'pixi', 'canvas', 'canvas', 'pixi', 'pixi', 'canvas']) {
    const info = await open(renderer)
    assert.equal(info.active, renderer, 'Requested backend did not start')
    const files = await evaluate(`performance.getEntriesByType('resource').map(e => new URL(e.name).pathname).filter(p => p.endsWith('.js'))`)
    if (renderer === 'canvas') {
      assert.ok(files.every(p => !p.startsWith('/pixi/') && !p.startsWith('/assets/PixiTrack-')))
      canvasFiles = files
    }
    if (runs.length < 2) {
      const extra = files.filter(p => !canvasFiles.includes(p)).map(p => readFileSync(join('dist', p)))
      console.log(info, files, { extraBytes: sum(extra.map(b => b.length)), extraGzip: sum(extra.map(b => gzipSync(b).length)) })
    }
    await evaluate('metro.then(m => m.warmup())')
    const before = await counters()
    const { intervals, submit, ...state } = await evaluate('metro.then(m => m.run())')
    const after = await counters()
    expected ??= state
    assert.deepEqual(state, expected)
    assert.equal(intervals.length, info.frames - info.warm)
    assert.equal(submit.length, intervals.length)
    const n = intervals.length
    const run = { renderer, intervals, submit, fps: n * 1000 / sum(intervals), startup: info.startup,
      rendererCpuMs: (after.renderer - before.renderer) * 1000 / n, gpuProcessCpuMs: (after.gpu - before.gpu) * 1000 / n,
      heapMB: after.heap / 1e6 }
    console.log(renderer, run.fps.toFixed(2), 'fps;', quantile(intervals, 0.95).toFixed(2), 'ms p95;', median(submit).toFixed(2), 'ms submit')
    runs.push(run)
  }
  console.log('Final state', expected)
  for (const key of ['canvas', 'pixi']) {
    const group = runs.filter(r => r.renderer === key)
    const intervals = group.flatMap(r => r.intervals), submit = group.flatMap(r => r.submit)
    const med = field => median(group.map(r => r[field]))
    console.log(key, { runs: group.length, frames: intervals.length, medianFps: med('fps'), p50: median(intervals),
      p95: quantile(intervals, 0.95), missedOver25ms: intervals.filter(t => t > 25).length,
      submitMedian: median(submit), submitP95: quantile(submit, 0.95), startupMs: med('startup'),
      rendererCpuMs: med('rendererCpuMs'), gpuProcessCpuMs: med('gpuProcessCpuMs'), heapMB: med('heapMB') })
  }
  await open('pixi')
  console.log('Parity', await evaluate('metro.then(m => m.verify())'))
  await page('Page.addScriptToEvaluateOnNewDocument', { source: `
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function(type, options) {
      return type.includes('webgl') ? null : get.call(this, type, options)
    }` })
  assert.equal((await open('pixi')).active, 'canvas')
  assert.ok(await evaluate(`document.querySelector('canvas').getContext('2d').getImageData(640, 80, 1, 1).data[2] > 0`))
  assert.deepEqual(problems, [])
  console.log('Canvas fallback and local requests OK')
}
try {
  await Promise.race([measure(), exited.then(() => { throw new Error('Chrome exited') }),
    once(timeout, 'abort').then(() => { throw new Error('Benchmark timed out') })])
} finally {
  if (chrome.pid && chrome.exitCode === null) {
    chrome.kill()
    await exited
  }
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  await server.close()
}
