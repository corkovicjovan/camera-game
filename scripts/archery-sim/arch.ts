// Bow Hero shot test: drives BowInput with a synthetic pose (30 pose frames per second, 60 game
// frames per second) and checks where the arrows land on the round-1 target.
//
//   npx esbuild --bundle --platform=node scripts/archery-sim/arch.ts --outfile=/tmp/arch.mjs && node /tmp/arch.mjs
import { ArcheryState } from '../../src/modes/archery/ArcheryState'
import { EYE_Y, FOCAL, HORIZON, RING_POINTS, TARGET_Y } from '../../src/modes/archery/types'
import { LM, type Landmark } from '../../src/pose/PoseDetector'

const sounds = new Proxy({}, { get: () => () => {} }) as never
const W = 1280
const H = 800
const ASPECT = 4 / 3
const SW = 0.1 * ASPECT                  // shoulder width in frame heights
const SHOULDER_Y = 0.4
const MID_X = 0.5
const TARGET_Z = 12                      // round 1: one target at x 0, z 12

type Release = 'back' | 'drop' | 'none'
interface Plan {
  holdMs: number                         // still at full draw before letting go
  release: Release
  pullMs: number                         // nock to full draw
  jerk: number                           // bow hand jump in the release frames, shoulder widths
  pullAngle: number                      // direction of the pull, degrees: 0 straight back, + up, - down
  pauseMs: number                        // stop at half the pull this long, then pull on fast
}
interface Result { hit: string; ring: number; shots: number; notice: string; phase: string }

function landmarks(): Landmark[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }))
}

function trial(plan: Plan): Result {
  const s = new ArcheryState({ sounds, shake() {} })
  s.resize(W, H)
  s.reset()
  // Bow wrist placed for a perfect aim at the target center (inverse of BowInput's aim)
  const focal = H * FOCAL
  const horizonY = H * HORIZON
  const centerY = horizonY - (focal * (TARGET_Y - EYE_Y)) / 16
  const wantY = horizonY + (focal * (EYE_Y - TARGET_Y)) / TARGET_Z
  const aimY = (centerY - wantY) / (0.4 * H)
  const bowX = MID_X + (0 * 0.8 - 1.9) * SW / ASPECT
  const bowY = SHOULDER_Y - aimY * 0.8 * SW
  const lm = landmarks()
  lm[LM.leftShoulder] = { x: MID_X - 0.05, y: SHOULDER_Y, z: 0, visibility: 1 }
  lm[LM.rightShoulder] = { x: MID_X + 0.05, y: SHOULDER_Y, z: 0, visibility: 1 }
  const bow = lm[LM.leftWrist] = { x: bowX, y: bowY, z: 0, visibility: 1 }
  const pull = lm[LM.rightWrist] = { x: bowX + 0.4 * SW / ASPECT, y: bowY + 0.3 * SW, z: 0, visibility: 1 }

  const t0 = Math.random() * 1e6         // random shake phase
  const nockAt = 300
  const fullAt = nockAt + 200 + plan.pullMs + plan.pauseMs
  const releaseAt = fullAt + plan.holdMs
  const endAt = releaseAt + 3000
  let frame = 0
  // Full draw: 1.9 shoulder widths from the bow hand, in the pull direction
  const a = (plan.pullAngle * Math.PI) / 180
  const fullX = bowX + 1.9 * Math.cos(a) * SW / ASPECT
  const fullY = bowY - 1.9 * Math.sin(a) * SW
  const startX = pull.x
  const startY = pull.y
  for (let t = 0; t <= endAt; t += 1000 / 60, frame++) {
    const now = t0 + t
    // Pull hand: rest, nock next to the bow hand, pull to 1.9 shoulder widths, hold, let go
    if (t >= nockAt && t < fullAt) {
      const p = t - nockAt - 200
      const half = plan.pullMs / 2
      const k = Math.max(0, Math.min(1, (p < half ? p : p < half + plan.pauseMs ? half : p - plan.pauseMs) / plan.pullMs))
      pull.x = startX + (fullX - startX) * k
      pull.y = startY + (fullY - startY) * k
    } else if (t >= fullAt && t < releaseAt) {
      pull.x = fullX
      pull.y = fullY
    } else if (t >= releaseAt && plan.release !== 'none') {
      const k = Math.min(1, (t - releaseAt) / 100)
      if (plan.release === 'back') {
        pull.x = fullX + 0.8 * Math.cos(a) * k * SW / ASPECT
        pull.y = fullY - 0.8 * Math.sin(a) * k * SW
      } else pull.y = fullY + 0.8 * k * SW
      bow.y = bowY - plan.jerk * k * SW
    }
    if (frame % 2 === 0) s.setPose(lm, ASPECT, now)
    s.update(1000 / 60, now)
    s.stepView(now)
    if (s.turn === 'after' || s.turn === 'over') break
  }
  const notice = s.input.noticeAt > t0 ? s.input.notice : ''
  return { hit: s.flight.hit, ring: s.flight.ring, shots: s.shots, notice, phase: s.input.phase }
}

function run(name: string, plan: Partial<Plan>, n = 400): void {
  const full: Plan = { holdMs: 300 + Math.random() * 1200, release: 'back', pullMs: 250, jerk: 0, pullAngle: 0, pauseMs: 0, ...plan }
  const rings = RING_POINTS.map(() => 0)
  let misses = 0
  let shots = 0
  const notices = new Map<string, number>()
  for (let i = 0; i < n; i++) {
    const r = trial({ ...full, holdMs: plan.holdMs ?? 300 + Math.random() * 1200 })
    shots += r.shots
    if (r.shots === 0) {
      const key = `${r.notice || '(no message)'} [${r.phase}]`
      notices.set(key, (notices.get(key) ?? 0) + 1)
      continue
    }
    if (r.hit === 'target') rings[r.ring]++
    else misses++
  }
  const bull = rings[RING_POINTS.length - 1]
  console.log(`${name}\n  shots ${shots}/${n}, bullseye ${bull}/${shots} (${((bull / Math.max(1, shots)) * 100).toFixed(0)}%), ` +
    `rings [${RING_POINTS.join(',')}]=${rings.join(',')}, misses ${misses}` +
    (notices.size ? `\n  no shot: ${[...notices].map(([k, v]) => `${v}x ${k}`).join('; ')}` : ''))
}

run('Still aim, hold 0.3-1.5 s, pull hand flicks back', {})
run('Still aim, hold 0.3-1.5 s, pull hand drops', { release: 'drop' })
run('Still aim, the release jerks the bow hand up 0.3 shoulder widths', { jerk: 0.3 })
run('Pull and drop at once, no hold (expect no shot, with a message)', { holdMs: 0, release: 'drop' }, 50)
run('Hold 6 s, no release (expect no shot: no auto-fire)', { holdMs: 6000, release: 'none' }, 50)
run('Pull halfway, stop 0.5 s, pull on fast to full, hold 1 s, flick back (expect bullseyes, not a weak shot)',
  { holdMs: 1000, pauseMs: 500 }, 50)
for (const angle of [60, -60]) {
  run(`Fast pull ${angle > 0 ? 'up' : 'down'} and back at ${Math.abs(angle)} degrees, no release (expect no shot and no cancel)`,
    { holdMs: 3000, release: 'none', pullAngle: angle, pullMs: 180 }, 50)
  run(`Same fast ${angle > 0 ? 'up' : 'down'} pull, then hold 1 s and flick back (expect bullseyes)`,
    { holdMs: 1000, pullAngle: angle, pullMs: 180 }, 50)
}
