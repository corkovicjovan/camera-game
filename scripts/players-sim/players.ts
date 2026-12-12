// Player identity test: synthetic camera frames go through the real tracker (PoseFrameBuilder,
// smoothing and a 200 ms hold like the camera), the shell's player numbers (pose/players) and the
// real bowling game. 30 pose frames per second. Checks:
//   1. Bowling Party: Blue and Pink swap places (Pink is hidden behind Blue for a moment while
//      they cross; the tracker knows her again when she comes out). Each kid keeps their player
//      number, rolls and calibration (a small-swing kid and a big-swing kid make the same ±30° swing).
//   2. Pink walks out of the picture; Blue still rolls on Blue's turns.
//   3. Solo Bowling: a second person walks in, passes in front of the player and swings; the
//      game keeps following the player and does not roll for the newcomer.
// "Old" counts what the old rule (players in screen order, left to right) would have done.
//
//   npx esbuild --bundle --platform=node scripts/players-sim/players.ts --outfile=/tmp/players.mjs && node /tmp/players.mjs
import { BowlingGame } from '../../src/modes/bowling/BowlingGame'
import { newProfile, stepMeter, type BodyProfile } from '../../src/pose/calibration'
import { LM, PoseFrameBuilder, type Landmark, type TrackedPerson } from '../../src/pose/PoseDetector'
import { PlayerSlots } from '../../src/pose/players'

const ASPECT = 16 / 9
const FPS = 30
const STEP = 1000 / FPS
const NOISE = 0.002
const BEHIND = 0.6 // depth of a hand behind the body comes out this much too small, like the model
const DEG = Math.PI / 180

let seed = 7
function rand(): number {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const jitter = (n: number) => (rand() * 2 - 1) * n

let failures = 0
function check(ok: boolean, what: string): void {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) failures++
}

/** A kid: where they stand (camera x of the body middle) and their torso length (frame heights). */
interface Kid { name: string; torso: number }

/** Right arm angle from hanging: + forward (toward the camera), − back. */
function body(kid: Kid, cx: number, arm: number): Landmark[] {
  const t = kid.torso
  const top = 0.32
  const half = 0.16 * t // half the shoulder width, camera widths
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: cx, y: top - 0.4 * t, z: 0, visibility: 1 }))
  const at = (x: number, y: number, z = 0): Landmark => ({ x: x + jitter(NOISE), y: y + jitter(NOISE), z: z + jitter(NOISE * 3), visibility: 1 })
  lm[LM.nose] = at(cx, top - 0.4 * t)
  lm[LM.leftShoulder] = at(cx - half, top)
  lm[LM.rightShoulder] = at(cx + half, top)
  lm[LM.leftHip] = at(cx - half * 0.75, top + t)
  lm[LM.rightHip] = at(cx + half * 0.75, top + t)
  lm[LM.leftKnee] = at(cx - half * 0.75, top + 1.9 * t)
  lm[LM.rightKnee] = at(cx + half * 0.75, top + 1.9 * t)
  lm[LM.leftAnkle] = at(cx - half * 0.75, top + 2.7 * t)
  lm[LM.rightAnkle] = at(cx + half * 0.75, top + 2.7 * t)
  const reach = 1.15 * t
  lm[LM.leftElbow] = at(cx - half - 0.01, top + 0.55 * reach)
  lm[LM.leftWrist] = at(cx - half - 0.02, top + reach)
  lm[LM.leftIndex] = at(cx - half - 0.02, top + reach + 0.03)
  // The swinging arm moves toward and away from the camera: MediaPipe z, smaller is closer
  const point = (length: number): Landmark => {
    const f = Math.sin(arm) * length
    return at(cx + half, top + Math.cos(arm) * length, (f > 0 ? -f : -f * BEHIND) / ASPECT)
  }
  lm[LM.rightElbow] = point(0.55 * reach)
  lm[LM.rightWrist] = point(reach)
  lm[LM.rightIndex] = point(reach + 0.03)
  return lm
}

const SWING_MS = 3600
/** A ±amp pendulum swing toward the camera: hang, back, forward through the bottom, settle. */
function swing(amp: number, t: number): number {
  const p = (t % SWING_MS - 400) / 1600
  if (p < 0) return 0
  return p > 1 ? amp * Math.exp(-(p - 1) * 3) : -amp * Math.sin(p * 2 * Math.PI * 0.75)
}

/** The calibration swing step for a kid who swings ±amp: their measured profile. */
function calibrate(kid: Kid, amp: number): BodyProfile {
  const frames = new PoseFrameBuilder({ smooth: true, holdMs: 200 })
  const meter = stepMeter('swing')
  const profile = newProfile()
  let progress = 0
  for (let t = 0; t < 8000 && progress < 1; t += STEP) {
    const arm = -amp * Math.sin((t / 1600) * 2 * Math.PI * 0.75 * 1.333)
    progress = meter.update(frames.build([body(kid, 0.5, arm)], t).people[0].landmarks, ASPECT, t)
  }
  meter.apply(profile)
  profile.steps.push('swing')
  return profile
}

const events = new Proxy({}, { get: () => () => {} }) as never
const torsoOf = (p: TrackedPerson) => p.landmarks[LM.leftHip].y - p.landmarks[LM.leftShoulder].y
const isKid = (p: TrackedPerson | null | undefined, kid: Kid) => !!p && Math.abs(torsoOf(p) - kid.torso) < 0.02

// ------------------------------------------------------------------ 1 and 2: Bowling Party

const blue: Kid = { name: 'Blue', torso: 0.25 }
const pink: Kid = { name: 'Pink', torso: 0.2 }
console.log('Bowling Party: Blue (calibrated small swing) and Pink (calibrated big swing), both swing ±30°')
const small = calibrate(blue, 32 * DEG)
const big = calibrate(pink, 58 * DEG)
console.log(`  calibration: Blue's swing ${(small.swing / DEG).toFixed(0)}°, Pink's ${(big.swing / DEG).toFixed(0)}°`)
{
  const frames = new PoseFrameBuilder({ smooth: true, holdMs: 200 })
  frames.maxPeople = 2
  const slots = new PlayerSlots()
  slots.reset(2)
  const game = new BowlingGame(events, 2)
  const SWAP_AT = 9000
  const SWAP_MS = 2000
  /** When the kids cross, Pink is hidden behind Blue this long: longer than the hold, so the tracker loses her. */
  const HIDE_MS = 450
  let swingStart = 0
  let lastPhase = ''
  let lastT = 0
  const throws: { player: number; power: number; t: number; pinkInView: boolean }[] = []
  let wrong = 0
  let oldWrong = 0
  const pinkIds = new Set<number>()
  const pinkSwapIds = new Set<number>()
  let blueRightAfterSwap = false
  let pinkLeaves = Infinity
  let pinkBack = Infinity
  for (let t = 0; t < 400_000 && game.phase !== 'over'; t += STEP) {
    // Places: Blue on the left, Pink on the right; from SWAP_AT they walk past each other
    const k = Math.min(1, Math.max(0, (t - SWAP_AT) / SWAP_MS))
    const bx = 0.3 + 0.4 * k
    const px = 0.7 - 0.4 * k
    const crossing = Math.abs(t - (SWAP_AT + SWAP_MS / 2)) < HIDE_MS / 2
    // After her first turn Pink walks out of the picture while Blue bowls, and comes back a
    // moment after her next turn starts
    if (pinkLeaves === Infinity && game.active === 0 && throws.some((x) => x.player === 1)) pinkLeaves = t
    if (t > pinkLeaves && pinkBack === Infinity && game.active === 1) pinkBack = t + 3000
    const pinkInView = !crossing && (t < pinkLeaves || t > pinkBack)
    // The bowler swings while aiming; the other kid stands
    if (game.phase !== lastPhase) {
      lastPhase = game.phase
      swingStart = t + 900
    }
    const bowling = game.phase === 'aim' && t > swingStart ? swing(30 * DEG, t - swingStart) : 0
    const detections = [body(blue, bx, game.active === 0 ? bowling : 0)]
    if (pinkInView) detections.push(body(pink, px, game.active === 1 ? bowling : 0))
    const frame = frames.build(detections, t)
    const players = slots.update(frame.people, t)
    if (t === 0) {
      // The calibration ran before the round, with the kids in these places
      slots.lock()
      game.setBodies([small, big])
      game.reset(1)
    }
    if (players[0] && !isKid(players[0], blue)) wrong++
    if (players[1] && !isKid(players[1], pink)) wrong++
    if (players[1]) pinkIds.add(players[1].id!)
    if (players[1] && t >= SWAP_AT && t <= SWAP_AT + SWAP_MS) pinkSwapIds.add(players[1].id!)
    if (frame.people.length === 2 && (!isKid(frame.people[0], blue) || !isKid(frame.people[1], pink))) oldWrong++
    if (t > SWAP_AT + SWAP_MS && players[0]) blueRightAfterSwap = players[0].bounds.rawCenterX > 0.5

    const before = game.lastThrow
    game.setPeople(players, ASPECT, t, t - lastT)
    game.update(t - lastT)
    lastT = t
    if (game.lastThrow !== before && game.lastThrow) {
      throws.push({ player: game.active, power: game.lastThrow.power, t, pinkInView })
    }
  }
  const blueThrows = throws.filter((x) => x.player === 0)
  const pinkThrows = throws.filter((x) => x.player === 1)
  const mean = (xs: { power: number }[]) => xs.reduce((s, x) => s + x.power, 0) / Math.max(1, xs.length)
  console.log(`  throws: Blue ${blueThrows.length} (power ${mean(blueThrows).toFixed(2)}), Pink ${pinkThrows.length} (power ${mean(pinkThrows).toFixed(2)})`)
  console.log(`  tracker ids Pink had: ${pinkIds.size}; frames with a player on the wrong kid: new ${wrong}, old (screen order) ${oldWrong}`)
  check(wrong === 0, 'every frame: player 0 is Blue, player 1 is Pink, before, during and after the swap')
  check(pinkSwapIds.size === 1, 'Pink was hidden while crossing and came back with the same tracker id')
  check(blueRightAfterSwap, 'after the swap Blue stands on the right and is still player 0')
  const pinkAfterSwap = pinkThrows.filter((x) => x.t > SWAP_AT + SWAP_MS)
  check(pinkAfterSwap.length > 0, 'Pink rolls on her turn after the swap, from the left side')
  check(blueThrows.every((x) => x.power > 0.6) && pinkThrows.every((x) => x.power < 0.45),
    'calibration stays with each kid: the same ±30° swing is strong for Blue (small swing) and soft for Pink (big swing)')
  const blueAlone = blueThrows.filter((x) => !x.pinkInView)
  check(blueAlone.length >= 2, `Blue rolls on his turns while Pink is out of view (${blueAlone.length} rolls)`)
  check(pinkThrows.some((x) => x.t > pinkBack), 'Pink comes back with a new tracker id and gets her own place and turn')
  check(game.players[1].rolls.length === pinkThrows.length && game.players[0].rolls.length === blueThrows.length,
    `each roll counts for the kid who rolled (Blue ${game.players[0].rolls.length} rolls, Pink ${game.players[1].rolls.length})`)
}

// ------------------------------------------------------------------ 3: Solo Bowling, someone walks in
console.log('Solo Bowling: a second person walks in, passes in front of the player and swings')
{
  const player: Kid = { name: 'player', torso: 0.25 }
  const guest: Kid = { name: 'guest', torso: 0.21 }
  const frames = new PoseFrameBuilder({ smooth: true, holdMs: 200 })
  frames.maxPeople = 2 // the camera looks for two people also in 1-player games
  const slots = new PlayerSlots()
  slots.reset(1)
  const game = new BowlingGame(events, 1)
  game.reset(1)
  let lastT = 0
  let wrong = 0
  let oldWrong = 0
  let guestThrows = 0
  let playerThrows = 0
  let takeoverAt = NaN
  const PLAYER_LEAVES = 16000
  for (let t = 0; t < 22000; t += STEP) {
    // The guest walks in from the right edge, passes in front of the player (hiding them for
    // 600 ms), stops left of them at 2.5 s and swings from 3 s to 8 s
    const gx = t < 1000 ? 1.1 : t < 2500 ? 1.1 - 0.8 * ((t - 1000) / 1500) : 0.3
    const hidden = Math.abs(gx - 0.5) < 0.06
    const guestSwing = t > 3000 && t < 8000 ? swing(40 * DEG, t - 3000) : 0
    const playerSwing = t > 9000 && t < 12600 ? swing(40 * DEG, t - 9000) : 0
    const detections: Landmark[][] = []
    if (!hidden && t < PLAYER_LEAVES) detections.push(body(player, 0.5, playerSwing))
    if (gx < 1) detections.push(body(guest, gx, guestSwing))
    const frame = frames.build(detections, t)
    const players = slots.update(frame.people, t)
    if (t === 0) slots.lock()
    if (t < PLAYER_LEAVES && players[0] && !isKid(players[0], player)) wrong++
    if (t < PLAYER_LEAVES && frame.people[0] && !isKid(frame.people[0], player)) oldWrong++
    if (t >= PLAYER_LEAVES && Number.isNaN(takeoverAt) && isKid(players[0], guest)) takeoverAt = t - PLAYER_LEAVES

    const before = game.lastThrow
    game.setPeople(players, ASPECT, t, t - lastT)
    game.update(t - lastT)
    lastT = t
    if (game.lastThrow !== before && game.lastThrow) {
      if (t < 8000) guestThrows++
      else playerThrows++
    }
    // Back to aiming after each roll
    while (game.phase === 'result' || game.phase === 'roll') game.update(STEP)
  }
  console.log(`  frames with player 0 on the guest: new ${wrong}, old (leftmost person) ${oldWrong}`)
  check(wrong === 0, 'while the player is there, player 0 is always the player, also after being hidden for 600 ms')
  check(guestThrows === 0, 'the guest\'s swing does not roll the ball')
  check(playerThrows === 1, 'the player\'s own swing rolls the ball')
  check(takeoverAt >= 3000 && takeoverAt < 3400,
    `when the player leaves for good, the guest takes over after ${(takeoverAt / 1000).toFixed(1)} s (TAKEOVER_MS 3 s)`)
}

console.log(failures === 0 ? 'All checks passed' : `${failures} checks failed`)
process.exit(failures === 0 ? 0 : 1)
