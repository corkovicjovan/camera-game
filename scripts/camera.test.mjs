// Unit tests of the camera settings (src/camera/controls.ts) with fake camera tracks: what each
// fake browser offers in getCapabilities(), what it keeps in getSettings(), and which
// applyConstraints() calls it rejects. Runs in a second, no browser, no camera:
//
//   node --test scripts/camera.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { BlurNotice, CameraControls, EXPOSURE, MAX_FPS, trackingQuality } from '../src/camera/controls.ts'

const BASE = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }

/**
 * A camera track. `caps`: its capabilities. `settings`: its start settings; each accepted call
 * copies the values it asks for into them (all advanced sets, and the basic powerEfficient and
 * frameRate). `rejects(constraints)`: true makes the call fail like an OverconstrainedError.
 */
function fakeTrack({ caps = {}, settings = {}, rejects = () => false, keeps = [] } = {}) {
  const track = {
    calls: [],
    settings: { ...settings },
    getCapabilities: () => caps,
    getSettings: () => ({ ...track.settings }),
    async applyConstraints(constraints) {
      track.calls.push(structuredClone(constraints))
      if (rejects(constraints)) throw new DOMException('Not supported', 'OverconstrainedError')
      const asked = Object.assign({}, ...(constraints.advanced ?? []))
      if (constraints.powerEfficient) asked.powerEfficient = constraints.powerEfficient.ideal
      if (constraints.frameRate?.max) asked.frameRate = Math.min(track.settings.frameRate ?? 60, constraints.frameRate.max)
      for (const key of keeps) delete asked[key]
      Object.assign(track.settings, asked)
    }
  }
  return track
}

/** Chrome on Android: zoom, white balance, exposure 2 EV each way in steps of 1/6. */
const ANDROID = {
  zoom: { min: 1, max: 8, step: 0.1 },
  whiteBalanceMode: ['continuous', 'manual'],
  exposureMode: ['continuous', 'manual'],
  exposureCompensation: { min: -2, max: 2, step: 1 / 6 },
  frameRate: { min: 1, max: 60 }
}

/**
 * Runs the exposure control for `seconds` at 30 frames a second with this brightness and
 * tracking quality. Returns the exposure value after each change.
 */
async function run(controls, seconds, luma, quality, clock) {
  const values = []
  for (let frame = 0; frame < seconds * 30; frame++) {
    clock.now += 1000 / 30
    const work = controls.observe(clock.now, quality, () => luma)
    if (work) {
      await work
      values.push({ at: clock.now, value: controls.exposureValue })
    }
  }
  return values
}

test('a browser with none of the settings: no call, no error, the stats say none', async () => {
  for (const track of [fakeTrack(), { applyConstraints: async () => assert.fail('no call expected') }]) {
    const controls = new CameraControls(track, BASE)
    await controls.start()
    assert.deepEqual(track.calls ?? [], [])
    assert.equal(controls.zoomRange, null)
    assert.equal(controls.observe(1000, 0, () => assert.fail('no picture read expected')), null)
    assert.equal(controls.summary(), 'none')
  }
  // getCapabilities that throws (an ended track in some browsers) counts as none
  const broken = fakeTrack()
  broken.getCapabilities = () => { throw new Error('ended') }
  const controls = new CameraControls(broken, BASE)
  await controls.start()
  assert.equal(controls.summary(), 'none')
})

test('Chrome on Android: continuous white balance and at most 30 fps, every call keeps the camera format', async () => {
  const track = fakeTrack({ caps: ANDROID, settings: { whiteBalanceMode: 'manual', frameRate: 60, exposureCompensation: 0 } })
  const controls = new CameraControls(track, BASE)
  await controls.start()
  await controls.setZoom(1)
  assert.equal(track.settings.whiteBalanceMode, 'continuous')
  assert.equal(track.settings.frameRate, MAX_FPS)
  assert.deepEqual(controls.zoomRange, { min: 1, max: 8 })
  const last = track.calls.at(-1)
  assert.deepEqual(last.width, BASE.width)
  assert.deepEqual(last.frameRate, { ideal: MAX_FPS, max: MAX_FPS })
  assert.deepEqual(last.advanced, [{ zoom: 1 }, { whiteBalanceMode: 'continuous' }])
  assert.equal(last.powerEfficient, undefined, 'Android offers no powerEfficient')
  assert.match(controls.summary(), /wb continuous · fps max 30 · exposure \+0\.00 EV \(to \+1\.00\)/)
})

test('exposure: up in small slow steps in a dim room with weak tracking, to +1 EV at most, then back down to the start', async () => {
  const track = fakeTrack({ caps: ANDROID, settings: { exposureCompensation: -0.5 } })
  const controls = new CameraControls(track, BASE)
  await controls.start()
  const clock = { now: 0 }

  // Dim, but tracking is good: nothing changes
  assert.deepEqual(await run(controls, 10, 0.15, 0.9, clock), [])

  // Dim and nobody found
  const up = await run(controls, 30, 0.15, 0, clock)
  assert.ok(up.length >= 3, `steps up: ${JSON.stringify(up)}`)
  const ups = up.map((s) => s.value)
  for (let i = 1; i < up.length; i++) {
    assert.ok(up[i].at - up[i - 1].at >= EXPOSURE.windowMs, 'at least windowMs between two changes')
    assert.ok(ups[i] - ups[i - 1] <= 1 / 3 + 1e-9, 'steps of 1/3 EV')
  }
  assert.ok(Math.abs(ups.at(-1) - 0.5) < 1e-9, `stops at start + 1 EV, got ${ups.at(-1)}`)
  assert.equal(controls.exposureValue, ups.at(-1))
  // The camera got the value with continuous exposure
  assert.deepEqual(track.calls.at(-1).advanced.at(-1), { exposureMode: 'continuous', exposureCompensation: ups.at(-1) })

  // Between dark and bright: holds
  assert.deepEqual(await run(controls, 10, 0.35, 0, clock), [])

  // Bright room: back down, never under the start value
  const down = await run(controls, 30, 0.7, 1, clock)
  assert.ok(down.length >= 3)
  assert.ok(Math.abs(controls.exposureValue - -0.5) < 1e-9, `back to the start value, got ${controls.exposureValue}`)
  assert.ok(down.every((s) => s.value >= -0.5 - 1e-9))
})

test('exposure: the raise stays inside the range of the camera', async () => {
  const track = fakeTrack({ caps: { exposureCompensation: { min: -1, max: 1, step: 0.5 } }, settings: { exposureCompensation: 0.5 } })
  const controls = new CameraControls(track, BASE)
  await controls.start()
  const clock = { now: 0 }
  await run(controls, 60, 0.1, 0, clock)
  assert.equal(controls.exposureValue, 1)
  // No exposureMode capability: only the value is sent
  assert.deepEqual(track.calls.at(-1).advanced, [{ exposureCompensation: 1 }])
  // A camera already at the top of its range: the game does not control it
  const full = new CameraControls(fakeTrack({ caps: { exposureCompensation: { min: -1, max: 1, step: 0.5 } }, settings: { exposureCompensation: 1 } }), BASE)
  await full.start()
  assert.equal(full.exposureValue, null)
})

test('the blur note shows once, and only when the blur is on', async () => {
  let shown = 0
  const notice = new BlurNotice(() => shown++)
  const blurOff = fakeTrack({ caps: { backgroundBlur: [false] }, settings: { backgroundBlur: false } })
  await new CameraControls(blurOff, BASE, notice).start()
  assert.equal(shown, 0)
  for (let start = 0; start < 3; start++) {
    const controls = new CameraControls(fakeTrack({ caps: { backgroundBlur: [true] }, settings: { backgroundBlur: true } }), BASE, notice)
    await controls.start()
    assert.match(controls.summary(), /blur on/)
  }
  assert.equal(shown, 1)
})

test('settings that the track rejects or ignores are dropped, the rest still applies, nothing throws', async () => {
  const iphone = {
    whiteBalanceMode: ['manual', 'single-shot', 'continuous'],
    powerEfficient: [false, true],
    backgroundBlur: [false]
  }
  const track = fakeTrack({ caps: iphone, settings: { whiteBalanceMode: 'continuous', powerEfficient: false, backgroundBlur: false }, rejects: (c) => Boolean(c.advanced) })
  const controls = new CameraControls(track, BASE)
  await controls.start()
  assert.equal(controls.status.whiteBalance, 'rejected')
  assert.equal(controls.status.powerEfficient, 'on')
  assert.equal(track.settings.powerEfficient, true)
  assert.equal(track.calls.at(-1).advanced, undefined, 'the rejected white balance is not sent again')
  assert.equal(controls.summary(), 'wb rejected · power efficient · blur off')

  // A rejected zoom: setZoom rejects (CameraVision then stops zooming), later calls go on
  await assert.rejects(controls.setZoom(2))
  assert.equal(track.calls.at(-1).advanced?.length, 1)

  // A track that keeps its own powerEfficient value: the stats say ignored, the ideal is still sent
  const stubborn = fakeTrack({ caps: iphone, settings: { powerEfficient: false }, keeps: ['powerEfficient'] })
  const other = new CameraControls(stubborn, BASE)
  await other.start()
  assert.equal(other.status.powerEfficient, 'ignored')
  assert.match(other.summary(), /power ignored/)
  await other.setZoom(1)
  assert.deepEqual(stubborn.calls.at(-1).powerEfficient, { ideal: true })

  // Exposure rejected while it runs: the control stops, the game goes on
  const android = fakeTrack({ caps: ANDROID, rejects: (c) => c.advanced?.some((set) => 'exposureCompensation' in set) })
  const dim = new CameraControls(android, BASE)
  await dim.start()
  const clock = { now: 0 }
  await run(dim, 20, 0.1, 0, clock)
  assert.equal(dim.exposureValue, null)
  assert.equal(dim.status.exposure, 'rejected')
  const calls = android.calls.length
  await run(dim, 20, 0.1, 0, clock)
  assert.equal(android.calls.length, calls, 'no more exposure calls')
  assert.match(dim.summary(), /exposure rejected/)
})

test('tracking quality: best key-point visibility, 0 for nobody, hands-only frames by hand count', () => {
  const person = (visibility) => ({ landmarks: Array.from({ length: 33 }, () => ({ visibility })) })
  assert.equal(trackingQuality([]), 0)
  assert.equal(trackingQuality([person(0.25), person(0.75)]), 0.75)
  assert.equal(trackingQuality([], [{}]), 1)
  assert.equal(trackingQuality([], []), 0)
})
