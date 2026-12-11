// Bow Hero body sizes: an adult and a child (different arm length, shoulder width, distance
// from the camera and "level" arm) go through the calibration, then aim and shoot the same
// way. With calibration both should aim at the same points; with the average sizes they do not.
//
//   npx esbuild --bundle --platform=node scripts/archery-sim/bodies.ts --outfile=/tmp/bodies.mjs && node /tmp/bodies.mjs
import { ArcheryState } from '../../src/modes/archery/ArcheryState'
import { GRAVITY, TARGET_Y } from '../../src/modes/archery/types'
import { newProfile, stepMeter, type BodyProfile, type CalStep } from '../../src/pose/calibration'
import { LM, type Landmark } from '../../src/pose/PoseDetector'

const sounds = new Proxy({}, { get: () => () => {} }) as never
const ASPECT = 4 / 3
const MID_X = 0.5
const DEG = Math.PI / 180
const NOISE = 0.0015                     // landmark shake, frame heights

/** Proportions in shoulder widths; sw in frame heights (the child stands farther back). */
interface Body { name: string; sw: number; arm: number; torso: number; head: number; level: number; shoulderY: number }
// Assumed proportions: the child has a shorter arm and a bigger head for its shoulders, and
// holds a "level" arm a little high; the adult a little low.
const BODIES: Body[] = [
  { name: 'adult', sw: 0.15, arm: 1.5, torso: 1.5, head: 0.4, level: -3, shoulderY: 0.33 },
  { name: 'child', sw: 0.095, arm: 1.15, torso: 1.3, head: 0.55, level: 7, shoulderY: 0.52 }
]

/** A straight arm: elevation above level and turn toward the camera, degrees; or a hand at a point. */
type Arm = { elev: number; yaw: number } | { at: [number, number] }

let seed = 123456789
function noise(): number {
  seed = (seed * 16807) % 2147483647
  return ((seed / 2147483647) * 2 - 1) * NOISE
}

/** Landmarks of the body with its left and right arm posed. Offsets in shoulder widths, y down. */
function pose(b: Body, left: Arm, right: Arm): Landmark[] {
  const lm = Array.from({ length: 33 }, () => ({ x: MID_X, y: b.shoulderY, z: 0, visibility: 1 }))
  const put = (i: number, x: number, y: number, z = 0) => {
    lm[i] = { x: MID_X + (x * b.sw) / ASPECT + noise(), y: b.shoulderY + y * b.sw + noise(), z, visibility: 1 }
  }
  put(LM.leftShoulder, -0.5, 0)
  put(LM.rightShoulder, 0.5, 0)
  put(LM.leftHip, -0.35, b.torso)
  put(LM.rightHip, 0.35, b.torso)
  put(LM.leftEar, -b.head / 2, -0.7)
  put(LM.rightEar, b.head / 2, -0.7)
  put(LM.nose, 0, -0.6)
  for (const [side, arm] of [[-1, left], [1, right]] as const) {
    const sx = side * 0.5
    let wx: number
    let wy: number
    let wz = 0
    if ('at' in arm) {
      ;[wx, wy] = arm.at
    } else {
      const e = arm.elev * DEG
      const y = arm.yaw * DEG
      wx = sx + side * b.arm * Math.cos(e) * Math.cos(y)
      wy = -b.arm * Math.sin(e)
      wz = (-b.arm * Math.cos(e) * Math.sin(y) * b.sw) / ASPECT
    }
    put(side < 0 ? LM.leftElbow : LM.rightElbow, (sx + wx) / 2, wy / 2, wz / 2)
    put(side < 0 ? LM.leftWrist : LM.rightWrist, wx, wy, wz)
  }
  return lm
}

function calibrate(b: Body): BodyProfile {
  const p = newProfile()
  const steps: [CalStep, Arm][] = [['tpose', { elev: b.level, yaw: 0 }], ['reach', { elev: 85, yaw: 0 }]]
  for (const [step, arm] of steps) {
    const meter = stepMeter(step)
    let progress = 0
    for (let t = 0; t < 3000 && progress < 1; t += 33) progress = meter.update(pose(b, arm, arm), ASPECT, t)
    if (progress < 1) throw new Error(`${b.name}: ${step} not done`)
    meter.apply(p)
    p.steps.push(step)
  }
  return p
}

const HANG: Arm = { elev: -80, yaw: 0 }

/** Bow arm out at the player's level, other arm hanging: the aim before an arrow is nocked. */
function restAim(b: Body, profile: BodyProfile | null): [number, number] {
  const s = new ArcheryState({ sounds, shake() {} })
  s.resize(1280, 800)
  s.reset(1)
  s.input.body = profile
  for (let t = 0; t < 1000; t += 33) s.setPose(pose(b, { elev: b.level, yaw: 0 }, HANG), ASPECT, t)
  return [s.input.aimX, s.input.aimY]
}

/**
 * Nock with the bow arm at the player's level, pull to the cheek, then move the bow arm by
 * dElev and dYaw degrees, hold, and let go. Returns the shot aim and where the arrow lands
 * on the round-1 target plane (m from its center).
 */
function shot(b: Body, profile: BodyProfile | null, dElev: number, dYaw: number): Shot | null {
  const s = new ArcheryState({ sounds, shake() {} })
  s.resize(1280, 800)
  s.reset(1)
  s.input.body = profile
  const bowAt = (k: number): Arm => ({ elev: b.level + dElev * k, yaw: dYaw * k })
  const bowWrist = (): [number, number] => [-0.5 - b.arm * Math.cos(b.level * DEG), -b.arm * Math.sin(b.level * DEG)]
  const [bx, by] = bowWrist()
  const nock: [number, number] = [bx + 0.4, by + 0.3]
  const cheek: [number, number] = [0, -0.1]
  let t = 0
  const step = (left: Arm, right: Arm) => {
    s.setPose(pose(b, left, right), ASPECT, t)
    s.update(33, t)
    s.stepView(t)
    t += 33
  }
  for (let i = 0; i < 15; i++) step(bowAt(0), { at: nock })
  for (let k = 0; k <= 1; k += 0.125) step(bowAt(0), { at: [nock[0] + (cheek[0] - nock[0]) * k, nock[1] + (cheek[1] - nock[1]) * k] })
  for (let k = 0; k <= 1; k += 0.1) step(bowAt(k), { at: cheek })
  for (let i = 0; i < 20; i++) step(bowAt(1), { at: cheek })
  for (let k = 0.25; k <= 1 && s.turn === 'aim'; k += 0.25) step(bowAt(1), { at: [cheek[0] + 0.8 * k, cheek[1]] })
  const f = s.flight
  if (s.shots === 0) return null
  const time = (12 - f.oz) / f.vz
  return {
    aimX: s.input.shotAimX,
    aimY: s.input.shotAimY,
    x: f.ox + f.vx * time + 0.5 * f.wind * time * time,
    y: f.oy + f.vy * time - 0.5 * GRAVITY * time * time - TARGET_Y,
    bull: f.hit === 'target' && f.ring === 4
  }
}

interface Shot { aimX: number; aimY: number; x: number; y: number; bull: boolean }

/** Mean and spread of many shots with different landmark shake. */
function shots(b: Body, profile: BodyProfile | null, dElev: number, dYaw: number, n = 30): string {
  const all: Shot[] = []
  for (let i = 0; i < n; i++) {
    seed = ((i + 1) * 2654435761) % 2147483647
    const r = shot(b, profile, dElev, dYaw)
    if (r) all.push(r)
  }
  const mean = (k: keyof Omit<Shot, 'bull'>) => all.reduce((a, r) => a + r[k], 0) / all.length
  const sd = (k: keyof Omit<Shot, 'bull'>) => Math.sqrt(all.reduce((a, r) => a + (r[k] - mean(k)) ** 2, 0) / all.length)
  return `${all.length}/${n} shots, aim (${mean('aimX').toFixed(3)}, ${mean('aimY').toFixed(3)}) ±${Math.max(sd('aimX'), sd('aimY')).toFixed(3)}, ` +
    `lands (${mean('x').toFixed(2)}, ${mean('y').toFixed(2)}) m from the center, bullseyes ${all.filter(r => r.bull).length}`
}

const fmt = ([x, y]: [number, number]) => `(${x.toFixed(3)}, ${y.toFixed(3)})`
for (const calibrated of [true, false]) {
  console.log(calibrated ? 'With calibration:' : 'With average sizes (calibration skipped):')
  for (const b of BODIES) {
    seed = 123456789
    const profile = calibrated ? calibrate(b) : null
    const sizes = profile ? `arm ${profile.arm.toFixed(2)} sw (true ${b.arm}), level ${(profile.level[0] / DEG).toFixed(1)}° (true ${b.level}°)` : 'arm 1.4 sw, level 0°'
    console.log(`  ${b.name}: ${sizes}`)
    console.log(`    bow arm at its level, not nocked: aim ${fmt(restAim(b, profile))} (0, 0 is the middle)`)
    for (const [dElev, dYaw, what] of [[0, 0, 'still arm'], [4, 0, 'arm 4° up'], [0, 30, 'arm turned 30° toward the camera']] as const) {
      console.log(`    ${what.padEnd(32)} ${shots(b, profile, dElev, dYaw)}`)
    }
  }
}
