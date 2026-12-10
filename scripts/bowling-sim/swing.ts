// Bowling swing test: drives SwingDetector with a synthetic right arm at 30 pose frames per
// second. A real bowling swing goes toward the camera, so the camera sees it mostly in depth
// (MediaPipe z), which is noisier than x and y, and which the model often underestimates
// behind the body. Swings of 30 to 55 degrees must throw; waving and scratching must not.
// The noisy points go through the game's own tracker smoothing (pose/tracking), like camera frames.
//
//   npx esbuild --bundle --platform=node scripts/bowling-sim/swing.ts --outfile=/tmp/swing.mjs && node /tmp/swing.mjs
import { SwingDetector } from '../../src/modes/bowling/swing'
import { newProfile, stepMeter, type BodyProfile } from '../../src/pose/calibration'
import { LM, type Landmark } from '../../src/pose/PoseDetector'
import { Tracker } from '../../src/pose/tracking'

const ASPECT = 16 / 9
const TORSO = 0.25                       // frame heights
const ARM = 1.15 * TORSO                 // shoulder to wrist
const UPPER = 0.55 * ARM
const FPS = 30
const XY_NOISE = 0.004                   // uniform ±, frame units (as in the review sim)
const Z_NOISE = 0.012                    // depth is about three times noisier
const BEHIND = 0.6                       // depth of a hand behind the body comes out this much too small
const DEG = Math.PI / 180

let seed = 1
function rand(): number {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const jitter = (n: number) => (rand() * 2 - 1) * n

/** Arm points relative to the right shoulder: x out to the side, y down, f forward (toward the camera), in frame heights. */
interface ArmPose { elbow: [number, number, number]; wrist: [number, number, number] }

const S = { x: 0.54, y: 0.3 }
function frame(arm: ArmPose): Landmark[] {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }))
  const at = (x: number, y: number, z = 0): Landmark =>
    ({ x: x + jitter(XY_NOISE), y: y + jitter(XY_NOISE), z: z + jitter(Z_NOISE), visibility: 1 })
  lm[LM.leftShoulder] = at(0.46, 0.3)
  lm[LM.rightShoulder] = at(S.x, S.y)
  lm[LM.leftHip] = at(0.47, 0.3 + TORSO)
  lm[LM.rightHip] = at(0.53, 0.3 + TORSO)
  lm[LM.leftElbow] = at(0.45, 0.3 + UPPER)
  lm[LM.leftWrist] = at(0.44, 0.3 + ARM)
  // Mirrored view: the player's right arm is on the right of the screen, "out" is +x.
  // MediaPipe z: smaller is closer to the camera, in frame widths.
  const point = ([x, y, f]: [number, number, number]): Landmark =>
    at(S.x + x / ASPECT, S.y + y, (f > 0 ? -f : -f * BEHIND) / ASPECT)
  lm[LM.rightElbow] = point(arm.elbow)
  lm[LM.rightWrist] = point(arm.wrist)
  return lm
}

/** A straight arm at angle a from hanging: forward (+) and back (−), or out to the side. */
function straight(a: number, plane: 'forward' | 'side' = 'forward'): ArmPose {
  const v: [number, number, number] = plane === 'forward' ? [0, Math.cos(a), Math.sin(a)] : [Math.sin(a), Math.cos(a), 0]
  return { elbow: [v[0] * UPPER, v[1] * UPPER, v[2] * UPPER], wrist: [v[0] * ARM, v[1] * ARM, v[2] * ARM] }
}

const HANG = straight(0)
const lerp = (a: ArmPose, b: ArmPose, k: number): ArmPose => {
  const m = (p: [number, number, number], q: [number, number, number]): [number, number, number] =>
    [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]
  return { elbow: m(a.elbow, b.elbow), wrist: m(a.wrist, b.wrist) }
}
const smooth = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : (1 - Math.cos(k * Math.PI)) / 2)

/** Hang, raise into a pose, move in it, come back down (with a little loose wobble). */
function visit(pose: (t: number) => ArmPose, ms: number) {
  return (t: number): ArmPose => {
    const up = 600
    if (t < 400) return HANG
    if (t < 400 + up) return lerp(HANG, pose(0), smooth((t - 400) / up))
    if (t < 400 + up + ms) return pose(t - 400 - up)
    const k = (t - 400 - up - ms) / 450
    if (k < 1) return lerp(pose(ms), HANG, smooth(k))
    const after = (t - 400 - up - ms - 450) / 1000
    return straight(8 * DEG * Math.exp(-after / 0.4) * Math.sin(2 * Math.PI * after / 1.1))
  }
}

interface Run { throws: { t: number; power: number }[] }
function run(motion: (t: number) => ArmPose, ms: number, body: BodyProfile | null): Run {
  const sd = new SwingDetector()
  sd.configure(body)
  const tracker = new Tracker(true, 300)
  const throws: Run['throws'] = []
  for (let t = 0; t <= ms; t += 1000 / FPS) {
    tracker.update([frame(motion(t))], t)
    const r = sd.update(tracker.tracks[0].points, ASPECT, t)
    if (r) throws.push({ t, power: r.power })
  }
  return { throws }
}

const N = 50
/** A pendulum swing: hang, back to −amp, forward to +amp over 1.6 s (0.625 swings per second), then a follow-through. */
const PERIOD = 1600
function pendulum(amp: number, plane: 'forward' | 'side', pushAway = false) {
  return (t: number): ArmPose => {
    let p = Math.max(0, (t - 400) / PERIOD)
    if (pushAway) {
      // Half a swing forward and back to the bottom first, then the swing
      if (p < 2 / 3) return straight(amp * Math.sin(p * 2 * Math.PI * 0.75), plane)
      p -= 2 / 3
    }
    const a = p > 1 ? amp * Math.exp(-(p - 1) * 3) : -amp * Math.sin(p * 2 * Math.PI * 0.75)
    return straight(a, plane)
  }
}

function report(name: string, motion: (t: number) => ArmPose, ms: number, body: BodyProfile | null, release?: number): void {
  let hit = 0
  let extra = 0
  let power = 0
  let late = 0
  for (let i = 0; i < N; i++) {
    seed = ((i + 1) * 2654435761) % 2147483647
    const r = run(motion, ms, body)
    if (r.throws.length > 0) {
      hit++
      power += r.throws[0].power
      if (release !== undefined) late += r.throws[0].t - release
    }
    extra += Math.max(0, r.throws.length - 1)
  }
  const when = release !== undefined && hit ? `, ball goes ${Math.round(late / hit)} ms after the bottom` : ''
  console.log(`  ${name.padEnd(46)} throws ${hit}/${N}${hit ? `, power ${(power / hit).toFixed(2)}${when}` : ''}${extra ? `, ${extra} extra throws` : ''}`)
}

/** The calibration swing step on a pendulum of this size: the measured profile. */
function calibrate(amp: number): BodyProfile {
  seed = 99
  const meter = stepMeter('swing')
  const p = newProfile()
  const motion = (t: number) => straight(-amp * Math.sin(((t / PERIOD) * 2 * Math.PI) * 0.75 * 1.333))
  const tracker = new Tracker(true, 300)
  let progress = 0
  for (let t = 0; t < 8000 && progress < 1; t += 1000 / FPS) {
    tracker.update([frame(motion(t))], t)
    progress = meter.update(tracker.tracks[0].points, ASPECT, t)
  }
  meter.apply(p)
  p.steps.push('swing')
  return p
}

// The bottom of the forward swing: the pendulum passes 0 going forward at p = 2/3
const BOTTOM = 400 + (PERIOD * 2) / 3
console.log('Forward-and-back swings toward the camera (back first), average body sizes:')
for (const amp of [25, 30, 35, 45, 55, 70]) report(`±${amp}°`, pendulum(amp * DEG, 'forward'), 3000, null, BOTTOM)
console.log('Push away first (forward, back, forward), ±35°:')
report('±35° with a push away', pendulum(35 * DEG, 'forward', true), 4000, null, BOTTOM + (PERIOD * 2) / 3)
console.log('Sideways swings in the picture plane (no depth):')
for (const amp of [30, 45]) report(`±${amp}° sideways`, pendulum(amp * DEG, 'side'), 3000, null, BOTTOM)

const kid = calibrate(35 * DEG)
const big = calibrate(60 * DEG)
console.log(`Calibrated: a small swing measured ${(kid.swing / DEG).toFixed(0)}° (true 35°), a big one ${(big.swing / DEG).toFixed(0)}° (true 60°)`)
for (const amp of [30, 35, 55]) {
  report(`±${amp}°, small-swing player`, pendulum(amp * DEG, 'forward'), 3000, kid, BOTTOM)
  report(`±${amp}°, big-swing player`, pendulum(amp * DEG, 'forward'), 3000, big, BOTTOM)
}

console.log('A standing player who does not bowl (expect no throws):')
const pt = (x: number, y: number, f: number): [number, number, number] => [x, y, f]
report('stand still, 5 s', () => HANG, 5000, null)
report('wave: arm out, forearm up, wag ±25° at 2 Hz', visit((t) => {
  const w = 25 * DEG * Math.sin((2 * Math.PI * 2 * t) / 1000)
  return { elbow: pt(UPPER, -0.02, 0.02), wrist: pt(UPPER + Math.sin(w) * (ARM - UPPER), -0.02 - Math.cos(w) * (ARM - UPPER), 0.04) }
}, 2500), 5000, null)
report('low wave: elbow at the side, hand up at the chest', visit((t) => {
  const w = 30 * DEG * Math.sin((2 * Math.PI * 2.5 * t) / 1000)
  return { elbow: pt(0.03, UPPER, 0.02), wrist: pt(0.03 + Math.sin(w) * (ARM - UPPER), UPPER - Math.cos(w) * (ARM - UPPER) * 0.9, 0.08) }
}, 2500), 5000, null)
report('scratch the head', visit((t) => {
  const s = 0.015 * Math.sin((2 * Math.PI * 4 * t) / 1000)
  return { elbow: pt(UPPER * 0.9, -UPPER * 0.4, 0), wrist: pt(-0.02 + s, -0.16, 0.02) }
}, 2500), 5000, null)
report('scratch the belly', visit((t) => {
  const s = 0.02 * Math.sin((2 * Math.PI * 4 * t) / 1000)
  return { elbow: pt(0.05, UPPER * 0.9, -0.05), wrist: pt(-0.08 + s, UPPER * 0.9 + 0.02, 0.1) }
}, 2500), 5000, null)
report('hand on the hip, fidget', visit((t) => {
  const s = 0.02 * Math.sin((2 * Math.PI * 1.5 * t) / 1000)
  return { elbow: pt(UPPER * 0.7, UPPER * 0.6, -0.06), wrist: pt(0.03 + s, TORSO * 0.95, 0) }
}, 2500), 5000, null)
report('point at the screen, slowly up and down', (t) => straight(80 * DEG * smooth(Math.min(t / 1000, (3000 - t) / 1000))), 4000, null)
