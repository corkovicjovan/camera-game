import { seed } from './seed'
import { artImage, preloadArt } from '../../../game/art'
import { FRAME_MS } from '../../../game/types'
import { LANDMARK_COUNT, LM, PoseFrameBuilder } from '../../../pose/PoseDetector'
import { drawAvatars, updateAvatars } from '../../../renderer/avatar'
import { NO_INSETS } from '../../../renderer/canvas'
import { loadSprites } from '../../../renderer/sprites'
import { meta } from '../meta'
import { MISSIONS, Missions } from '../missions'
import { PoseInput } from '../PoseInput'
import { runnerArt, RunnerRenderer, type RunnerTrack } from '../RunnerRenderer'
import { RunnerWorld } from '../RunnerState'
import { RunnerSave } from '../save'
import { COIN_Y, TRAIN_HEIGHT, type ObjectKind } from '../types'

export const view = { width: 1280, height: 800, dpr: 2, safe: NO_INSETS }
export const frames = 240
export const nextFrame = () => new Promise<number>(resolve => requestAnimationFrame(resolve))
const aspect = () => 4 / 3

// All joints visible, fixed relative to the torso: no wall-clock-dependent limb easing.
const points = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0.5, y: 0.2, z: 0, visibility: 1 }))
for (const side of [0, 1]) {
  const put = (i: number, x: number, y: number) => Object.assign(points[i + side], { x: 0.5 + (side ? x : -x), y })
  put(LM.leftEar, 0.05, 0.2)
  put(LM.leftShoulder, 0.07, 0.34)
  put(LM.leftElbow, 0.11, 0.48)
  put(LM.leftWrist, 0.14, 0.6)
  put(LM.leftIndex, 0.15, 0.65)
  put(17, 0.15, 0.65) // pinky
  put(LM.leftHip, 0.05, 0.59)
  put(LM.leftKnee, 0.06, 0.75)
  put(LM.leftAnkle, 0.08, 0.92)
}
const pose = new PoseFrameBuilder().build([points], 0)

export async function loadScene() {
  preloadArt(...runnerArt)
  await loadSprites(meta.sprites)
  // The game's art loaders normally fall back while loading. Require the real robot and all art.
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const deadline = performance.now() + 15000
  do {
    await nextFrame()
    updateAvatars(pose, aspect())
    drawAvatars(probe, 100, 0, 140, '#fff', 'none')
    if (runnerArt.every(artImage) && probe.getImageData(0, 0, 200, 140).data.some(Boolean)) {
      await Promise.all(runnerArt.map(path => artImage(path)!.decode()))
      return
    }
  } while (performance.now() < deadline)
  throw new Error('Metro Dash art or avatar missing')
}

// A dense, fixed arrangement in the real object pool. RunnerWorld still owns motion, collision,
// coin collection, scoring and the next procedural pattern beyond the fixture.
function populate(world: RunnerWorld) {
  world.reset(2)
  for (const obj of world.objects) obj.active = false
  let n = 0
  const put = (kind: ObjectKind, lane: number, s: number, y = 0, length = 0, ramp = false) => {
    Object.assign(world.objects[n++], { kind, lane, s, y, length, ramp, active: true, skin: lane, power: 'double' })
  }
  put('train', 0, 5, 0, 30)
  put('train', 2, 9, 0, 20)
  put('hurdle', 1, 20)
  put('power', 1, 30, 1.2)
  put('bar', 2, 41)
  put('hurdle', 0, 44)
  put('train', 1, 59, 0, 30, true)
  put('train', 0, 65, 0, 28)
  for (let s = 4; s <= 28; s += 3) put('coin', 1, s, COIN_Y + Math.max(0, 1.3 - Math.abs(20 - s) / 3))
  for (let s = 34; s < 49; s += 3) put('coin', 2, s, 0.5)
  for (let s = 52; s < 88; s += 3) put('coin', 1, s, COIN_Y + TRAIN_HEIGHT * Math.min(1, (s - 50) / 9))
}

export function scene(canvas: HTMLCanvasElement, track?: RunnerTrack) {
  seed(0)
  const world = new RunnerWorld()
  populate(world)
  const input = new PoseInput(aspect)
  const save = new RunnerSave()
  save.data.hat = null
  save.data.glow = 'white'
  const missions = new Missions(save)
  // Never start or bank real missions in a replay.
  for (const kind of ['coins', 'hurdles', 'meters'] as const) {
    missions.active.push({ saved: { kind, goal: MISSIONS[kind].goals[0], done: false, reward: 40 }, progress: 0, doneAt: 0, doneNow: false })
  }
  canvas.width = view.width * view.dpr
  canvas.height = view.height * view.dpr
  const ctx = canvas.getContext('2d', { alpha: !!track })!
  ctx.scale(view.dpr, view.dpr)
  const body = { bodyCanvas: document.createElement('canvas'), glowCanvas: document.createElement('canvas'), revision: 0 }
  const renderer = new RunnerRenderer(ctx, body, aspect, save, missions)
  renderer.resize(view)
  let now = 0
  return {
    world,
    step(i: number) {
      seed(i + 1)
      now = 60000 + i * FRAME_MS
      input.update(pose.people[0], now)
      input.lane = i >= 148 && i < 210 ? 2 : 1
      input.jumpQueued = i === 70
      input.ducking = i >= 170 && i < 198
      updateAvatars(pose, aspect())
      const events = world.update(FRAME_MS, input)
      if (world.ending || events.crashed) throw new Error('Replay no longer clears the obstacles')
      if (events.sparkles.length) renderer.burst(events.sparkles, ['#FFD700', '#FFA500', '#FFF3A0'], 8, 7)
      for (const m of missions.active) m.progress = Math.floor(MISSIONS[m.saved.kind].count(world))
    },
    draw() { renderer.render(world, input, now, 1200, false, track) }
  }
}
