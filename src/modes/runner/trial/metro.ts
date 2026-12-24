import { frames, loadScene, nextFrame, scene, view } from './scene'
import type { RunnerTrack } from '../RunnerRenderer'
import { lang } from '../../../i18n'
import { trialText as t } from '../../../i18n/metroTrial'

const params = new URLSearchParams(location.search)
const pixi = params.get('renderer') === 'pixi'
const output = document.querySelector('output')!
const button = document.querySelector('button')!
const stage = document.querySelector('main')!
const canvas = document.createElement('canvas')
const street = document.createElement('canvas')
const warm = 60

async function start() {
  document.documentElement.lang = lang()
  document.title = t('title')
  document.querySelector('nav')!.setAttribute('aria-label', t('nav'))
  stage.setAttribute('aria-label', t('scene'))
  button.textContent = t('play')
  output.value = t('loading')
  await loadScene()
  let gpu: { track: RunnerTrack; gl: WebGLRenderingContext } | undefined
  if (pixi) {
    try {
      // Runtime opt-in: even the trial's Canvas arm must not download or initialise Pixi.
      const { createTrack } = await import('./PixiTrack')
      gpu = await createTrack(street, view)
      stage.append(street)
    } catch (error) {
      console.warn('WebGL unavailable; using Canvas 2D', error)
    }
  }
  stage.append(canvas)
  const active = gpu ? 'pixi' : 'canvas'
  const link = document.querySelector(`a[href="?renderer=${active}"]`)!
  link.setAttribute('aria-current', 'page')
  const gl = gpu?.gl
  const debug = gl?.getExtension('WEBGL_debug_renderer_info')
  const device = gl && debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null
  const replay = scene(canvas, gpu?.track)
  replay.step(0)
  replay.draw()
  const startup = performance.now()
  output.value = pixi && !gpu ? t('fallback') : link.textContent!
  const info = { active, device, startup, view, warm, frames, webgl: gl?.getParameter(gl.VERSION), aa: gl?.getContextAttributes()?.antialias }

  if (params.has('bench')) {
    return {
      info,
      async warmup() {
        for (let i = 1; i < warm; i++) {
          await nextFrame()
          replay.step(i)
          replay.draw()
        }
      },
      async run() {
        const intervals: number[] = [], submit: number[] = []
        let last = 0
        for (let i = warm; i <= frames; i++) {
          const t = await nextFrame()
          if (document.hidden || !document.hasFocus()) throw new Error('Comparison lost foreground')
          if (i > warm) intervals.push(t - last)
          if (i === frames) break // include the interval after the final draw
          last = t
          replay.step(i)
          const start = performance.now()
          replay.draw()
          submit.push(performance.now() - start)
        }
        if (gl?.isContextLost()) throw new Error('WebGL context lost')
        return { intervals, submit, distance: replay.world.distance, coins: replay.world.coins, score: replay.world.score }
      },
      async verify() {
        if (!gpu) throw new Error('Verification requires Pixi WebGL')
        // Both sides start again, and draw the very same ticks. No readback in a timed run.
        const reference = document.createElement('canvas')
        const scratch = document.createElement('canvas')
        scratch.width = canvas.width
        scratch.height = canvas.height
        const ctx = scratch.getContext('2d', { willReadFrequently: true })!
        const a = scene(reference), b = scene(canvas, gpu.track)
        const checks = []
        for (let i = 0; i < frames; i++) {
          if (i % 8 === 0) await nextFrame()
          a.step(i); a.draw()
          b.step(i); b.draw()
          if (i % 24 !== 0 && i !== frames - 1) continue
          if (JSON.stringify(a.world) !== JSON.stringify(b.world)) throw new Error(`World mismatch at frame ${i}`)
          ctx.drawImage(reference, 0, 0)
          const left = ctx.getImageData(0, 0, scratch.width, scratch.height).data
          ctx.clearRect(0, 0, scratch.width, scratch.height)
          ctx.drawImage(street, 0, 0)
          ctx.drawImage(canvas, 0, 0)
          const right = ctx.getImageData(0, 0, scratch.width, scratch.height).data
          let error = 0, different = 0, n = 0
          for (let y = 3; y < canvas.height; y += 8) {
            for (let x = 3; x < canvas.width; x += 8) {
              const p = 4 * (y * canvas.width + x)
              if (right[p + 3] !== 255) throw new Error(`Transparent street at frame ${i}`)
              const r = Math.abs(left[p] - right[p]), g = Math.abs(left[p + 1] - right[p + 1]), blue = Math.abs(left[p + 2] - right[p + 2])
              error += r + g + blue
              if (Math.max(r, g, blue) > 30) different++
              n++
            }
          }
          const mae = error / (3 * n), share = different / n
          checks.push({ frame: i, n, mae, share })
          if (mae > 2 || share > 0.02) throw new Error(`Frame ${i}: mean RGB error ${mae}, share >30 ${share}`)
        }
        const { hurdlesJumped, barsDucked, coins, powersGrabbed } = a.world
        if (!hurdlesJumped || !barsDucked || !coins || !powersGrabbed) throw new Error('Incomplete obstacle replay')
        return { checks, hurdlesJumped, barsDucked, coins, powersGrabbed }
      }
    }
  }

  let i = 1
  let id = 0
  const play = () => {
    replay.step(i++)
    replay.draw()
    if (i < frames) id = requestAnimationFrame(play)
    else button.textContent = t('replay')
  }
  button.disabled = false
  button.onclick = () => {
    if (i === frames) return location.reload()
    if (id) {
      cancelAnimationFrame(id)
      id = 0
      button.textContent = t('play')
    } else {
      button.textContent = t('pause')
      id = requestAnimationFrame(play)
    }
  }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) button.click()
}

Object.assign(window, { metro: start().catch(error => {
  output.value = String(error)
  throw error
}) })
