import { atLevel, type Level } from '../../game/level'
import { calm, particles } from '../../game/access'
import { FRAME_MS } from '../../game/types'
import type { Landmark } from '../../pose/PoseDetector'
import { BowInput, type BowPhase } from './BowInput'
import { LEVELS, type Tuning } from './levels'
import type { ArcherySounds } from './sounds'
import { t } from './text'
import {
  APPLE_POINTS, APPLE_R, ARROW_SPEED, BALLOON_POINTS, BALLOON_R, BULLSEYE, EYE_Y, FLETCH_COLORS,
  FOCAL, GOLD_POINTS, GRAVITY, HEDGE_Z, HORIZON, LAUNCH_X, LAUNCH_Y, LAUNCH_Z, MOVING_BONUS, RING_POINTS,
  SCARECROW_TOP, TARGET_Y,
  type BalloonColor, type Flight, type HitKind, type Particle, type Popup, type Stuck, type Thing
} from './types'

export type Turn = 'aim' | 'flight' | 'after' | 'banner' | 'over'

const AFTER_MS = 900
const FOLLOW_HOLD_MS = 1300
const BANNER_MS = 1500
const OVER_DELAY_MS = 1800
/** Game speed during the follow camera. */
const SLOWMO = 0.28
/** Real time before the slow motion starts, so the arrow leaves the bow at full speed. */
const SLOWMO_AFTER = 0.05
/** Time constants of the reticle and draw chasing the pose values, and of the camera. */
const AIM_SMOOTH_MS = 60
const CAM_SMOOTH_MS = 150
/** Follow camera: this far behind, to the side and above the arrow, so the arrow shows its length. */
const FOLLOW_BACK = 1.5
const FOLLOW_SIDE = 0.45
const FOLLOW_UP = 0.25
const FOLLOW_SMOOTH_MS = 70
/** After the hit, the camera backs off this far to show the arrow in the whole target. */
const SETTLE_BACK = 4
const SETTLE_SIDE = 1.4
const SETTLE_UP = 0.5
/** Arrows that leave a weak draw fly at this fraction of full speed. */
const WEAK_SPEED = 0.55
/** Hits a little outside the drawn edge still count. */
const TARGET_SLACK = 1.08
const BALLOON_SLACK = 1.2

const CONFETTI = ['#FF5D5D', '#FFD23F', '#3DDC97', '#4FA3FF', '#FF5DC8', '#FFFFFF']

const MAX_STUCK = 16
const MAX_PARTICLES = 200
const MAX_POPUPS = 8

type Spec =
  | ['t', number, number, number?, number?, number?]   // target: x, z, radius, rail amplitude, rail speed
  | ['b', number, number, number, BalloonColor]         // balloon: x, y, z, color
  | ['s', number, number]                               // scarecrow with an apple: x, z

/** One stand of targets per round; rounds repeat these in order. */
const LAYOUTS: Spec[][] = [
  [['t', 0, 12]],
  [['t', -2.2, 15], ['t', 2.6, 24]],
  [['b', -3, 2.2, 13, 'red'], ['b', -1.2, 2.8, 14, 'blue'], ['b', 1, 2, 13, 'red'], ['b', 3, 2.6, 15, 'blue'], ['b', 0, 2.9, 16, 'gold']],
  [['t', 0, 16, 1, 3, 0.9]],
  [['s', -2, 13], ['t', 2.6, 22]],
  [['t', -3, 12, 0.9], ['t', 0, 20], ['t', 3.4, 30]],
  [['t', 0, 18, 1, 3.5, 1.2], ['b', -4, 2.8, 17, 'blue'], ['b', 4, 2.8, 17, 'red']],
  [['s', -2.4, 14], ['s', 2.4, 18]],
  [['t', 0, 30, 1.2], ['b', -3, 2.8, 16, 'gold'], ['b', 3, 2.4, 13, 'red']],
  [['s', -3.2, 14], ['t', 1, 20, 1, 2.5, 1.4], ['b', 3.4, 3, 15, 'gold'], ['b', -0.5, 3.2, 19, 'blue']]
]
/** Side push of the wind per round, m/s². */
const WINDS = [0, 0, 0.6, -0.5, 0.8, -0.9, 1, -1, 1.2, -1.2]

export interface ArcheryEffects {
  sounds: ArcherySounds
  shake(intensity: number, duration: number): void
}

function pool<T>(count: number, make: () => T): T[] {
  return Array.from({ length: count }, make)
}

export function thingX(thing: Thing, t: number): number {
  return thing.amp === 0 ? thing.x : thing.x + thing.amp * Math.sin(thing.speed * t + thing.phase)
}

export function thingY(thing: Thing, t: number): number {
  return thing.kind === 'balloon' ? thing.y + 0.14 * Math.sin(1.4 * t + thing.phase) : thing.y
}

export class ArcheryState {
  readonly input = new BowInput()
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  tuning: Tuning = atLevel(LEVELS, 1)
  score = 0
  bullseyes = 0
  hits = 0
  shots = 0
  round = 0
  arrowsLeft = this.tuning.arrows
  wind = 0
  /** Aiming time used in this round, ms. It runs only while aiming, not while arrows fly. */
  time = 0
  turn: Turn = 'aim'
  /** Real ms since reset, and when the turn started. */
  clock = 0
  turnAt = 0
  /** Game world time in seconds; runs slow in slow motion. */
  worldT = 0
  overText = ''
  /** When the last follow-camera hit landed (clock), and its text. */
  bigHitAt = -Infinity
  bigHitText = ''
  /** Slow-motion amount 0-1 for the screen tint, eased at display rate. */
  slow = 0

  readonly things = pool<Thing>(8, () => ({
    active: false, kind: 'target', x: 0, y: 0, z: 0, r: 1, color: 'red', amp: 0, speed: 0, phase: 0, apple: false, hitAt: -Infinity
  }))
  readonly flight: Flight = {
    active: false, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, wind: 0, t: 0, end: 0,
    hit: 'ground', thing: -1, ring: 0, points: 0, follow: false, color: 0
  }
  readonly stuck = pool<Stuck>(MAX_STUCK, () => ({ active: false, thing: -1, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, color: 0 }))
  readonly particles = pool<Particle>(MAX_PARTICLES, () => ({
    active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, decay: 0, size: 0, color: ''
  }))
  readonly popups = pool<Popup>(MAX_POPUPS, () => ({ active: false, text: '', color: '', x: 0, y: 0, z: 0, life: 0, big: false }))

  // View: screen size, camera, reticle (display rate)
  width = 0
  height = 0
  focal = 1
  horizonY = 0
  camX = 0
  camY = EYE_Y
  camZ = 0
  reticleX = 0
  reticleY = 0
  /** Shake radius of the reticle in px. */
  reticleShake = 0
  /** Draw strength eased at display rate, 0-1. */
  draw = 0
  private aimX = 0
  private aimY = 0
  /** Output of aimPoint(). */
  private pointX = 0
  private pointY = 0
  private lastView = 0
  private shotCount = 0
  private lastPhase: BowPhase = 'idle'
  private drawStep = 0
  private flightPower = 0

  constructor(private readonly fx: ArcheryEffects) {}

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
    this.focal = height * FOCAL
    this.horizonY = height * HORIZON
  }

  setPose(landmarks: readonly Landmark[], aspect: number, now: number): void {
    this.homeAim()
    this.input.update(landmarks, aspect, now)
  }

  /**
   * Where a nocked arrow starts to aim: the round's main target (the first target, else an
   * apple, else the gold balloon, else anything left), at the middle of its rail. Inverse of
   * aimPoint, so a still arm shoots through its center.
   */
  private homeAim(): void {
    if (this.width === 0) return
    let main: Thing | null = null
    let rank = 4
    for (const thing of this.things) {
      if (!thing.active || (thing.kind === 'scarecrow' && !thing.apple)) continue
      const r = thing.kind === 'target' ? 0 : thing.kind === 'scarecrow' ? 1 : thing.color === 'gold' ? 2 : 3
      if (r < rank) {
        rank = r
        main = thing
      }
    }
    if (!main) return
    const y = main.kind === 'scarecrow' ? SCARECROW_TOP + APPLE_R * 0.85 : main.y
    const centerY = this.horizonY - (this.focal * (TARGET_Y - EYE_Y)) / 16
    const screenY = this.horizonY - (this.focal * (y - EYE_Y)) / main.z
    this.input.homeX = (this.focal * main.x) / main.z / (this.width * 0.42)
    this.input.homeY = (centerY - screenY) / (this.height * 0.4)
  }

  /** A new game at the age preset `level`. */
  reset(level: Level): void {
    this.tuning = atLevel(LEVELS, level)
    this.score = 0
    this.bullseyes = 0
    this.hits = 0
    this.shots = 0
    this.clock = 0
    this.worldT = 0
    this.shotCount = 0
    this.bigHitAt = -Infinity
    this.overText = ''
    this.flight.active = false
    for (const p of this.particles) p.active = false
    for (const p of this.popups) p.active = false
    this.input.reset()
    this.startRound(0)
    this.turn = 'aim'
    this.turnAt = 0
  }

  get followActive(): boolean {
    return this.flight.follow && (this.turn === 'flight' || (this.turn === 'after' && this.clock - this.turnAt < FOLLOW_HOLD_MS - 350))
  }

  /** One game step. Returns true once the round is over. */
  update(deltaTime: number, now: number): boolean {
    this.clock += deltaTime
    const follow = this.followActive
    const scale = follow && (this.turn !== 'flight' || this.flight.t > SLOWMO_AFTER) ? SLOWMO : 1
    const dt = (deltaTime / 1000) * scale
    this.worldT += dt
    if (this.turn === 'aim') this.time += deltaTime

    this.drawSounds()
    const shot = this.input.shot
    this.input.shot = 0
    if (shot > 0 && this.turn === 'aim') this.shoot(shot)
    else if (shot > 0 && this.turn !== 'over') this.input.say(t('notice.wait'), now)

    switch (this.turn) {
      case 'aim':
        if (this.time >= this.tuning.roundMs) {
          this.input.say(t('result.timesUp'), now)
          this.nextRound()
        }
        break
      case 'flight':
        this.flight.t += dt
        if (this.flight.t >= this.flight.end) {
          this.flight.t = this.flight.end
          this.resolve()
          this.turn = 'after'
          this.turnAt = this.clock
        }
        break
      case 'after':
        if (this.clock - this.turnAt > (this.flight.follow ? FOLLOW_HOLD_MS : AFTER_MS)) this.nextArrow()
        break
      case 'banner':
        if (this.clock - this.turnAt > BANNER_MS) this.turn = 'aim'
        break
      case 'over':
        if (this.clock - this.turnAt > OVER_DELAY_MS) return true
        break
    }

    this.moveEffects((deltaTime / FRAME_MS) * scale)
    return false
  }

  get timeLeft(): number {
    return Math.max(0, this.tuning.roundMs - this.time)
  }

  /**
   * Moves the reticle, draw and camera toward their targets at display rate. Safe to call
   * more than once per frame.
   */
  stepView(now: number): void {
    const dt = Math.min(now - this.lastView, 50)
    if (dt <= 0) return
    this.lastView = now
    const input = this.input
    const k = 1 - Math.exp(-dt / AIM_SMOOTH_MS)
    this.aimX += (input.aimX - this.aimX) * k
    this.aimY += (input.aimY - this.aimY) * k
    this.draw += ((input.phase === 'drawing' ? input.draw : 0) - this.draw) * k

    const amp = this.shakeAmp(this.draw, input.phase === 'drawing')
    this.reticleShake = amp
    this.aimPoint(this.aimX, this.aimY, amp, now)
    this.reticleX = this.pointX
    this.reticleY = this.pointY

    // Camera: chase the arrow in slow motion, else stand at the shooting line
    let tx = 0
    let ty = EYE_Y
    let tz = 0
    // Calm effects: the camera stays at the shooting line; the slow motion still plays
    if (this.followActive && !calm()) {
      const f = this.flight
      const ft = f.t
      const settle = this.turn === 'after'
      tx = f.ox + f.vx * ft + 0.5 * f.wind * ft * ft + (settle ? SETTLE_SIDE : FOLLOW_SIDE)
      ty = f.oy + f.vy * ft - 0.5 * GRAVITY * ft * ft + (settle ? SETTLE_UP : FOLLOW_UP)
      tz = f.oz + f.vz * ft - (settle ? SETTLE_BACK : FOLLOW_BACK)
    }
    const c = 1 - Math.exp(-dt / (this.followActive && this.turn === 'flight' ? FOLLOW_SMOOTH_MS : CAM_SMOOTH_MS))
    this.camX += (tx - this.camX) * c
    this.camY += (ty - this.camY) * c
    this.camZ += (tz - this.camZ) * c
    this.slow += ((this.followActive ? 1 : 0) - this.slow) * c
  }

  /** Reticle shake radius in px: steady at full draw, shaky when the draw is weak or not drawn. */
  private shakeAmp(draw: number, drawing: boolean): number {
    const weak = 1 - draw
    return (drawing ? 2.5 + 30 * weak * weak : 30) * this.tuning.shake * (this.height / 800)
  }

  /** Screen point of an aim, shaken by amp px at time now (ms), into pointX and pointY. */
  private aimPoint(aimX: number, aimY: number, amp: number, now: number): void {
    const t = now / 1000
    const sx = amp * (Math.sin(t * 5.1) * 0.6 + Math.sin(t * 8.7 + 1.3) * 0.4)
    const sy = amp * (Math.sin(t * 4.3 + 2) * 0.6 + Math.sin(t * 9.9 + 0.4) * 0.4)
    const centerY = this.horizonY - (this.focal * (TARGET_Y - EYE_Y)) / 16
    this.pointX = Math.min(this.width * 0.97, Math.max(this.width * 0.03, this.width / 2 + aimX * this.width * 0.42 + sx))
    this.pointY = Math.min(this.height * 0.95, Math.max(this.height * 0.05, centerY - aimY * this.height * 0.4 + sy))
  }

  // ------------------------------------------------------------- rounds

  private startRound(index: number): void {
    this.round = index
    this.arrowsLeft = this.tuning.arrows
    this.time = 0
    this.wind = WINDS[index % WINDS.length] * this.tuning.wind
    for (const thing of this.things) thing.active = false
    for (const s of this.stuck) s.active = false
    const layout = LAYOUTS[index % LAYOUTS.length]
    for (let i = 0; i < layout.length; i++) {
      const spec = layout[i]
      const thing = this.things[i]
      thing.active = true
      thing.amp = 0
      thing.speed = 0
      thing.phase = i * 1.7
      thing.apple = false
      thing.hitAt = -Infinity
      if (spec[0] === 't') {
        thing.kind = 'target'
        thing.x = spec[1]
        thing.z = spec[2]
        thing.r = (spec[3] ?? 1) * this.tuning.targetSize
        thing.y = TARGET_Y + (thing.r - 1) * 0.5
        thing.amp = spec[4] ?? 0
        thing.speed = (spec[5] ?? 0) * this.tuning.railSpeed
      } else if (spec[0] === 'b') {
        thing.kind = 'balloon'
        thing.x = spec[1]
        thing.y = spec[2]
        thing.z = spec[3]
        thing.r = BALLOON_R * this.tuning.targetSize
        thing.color = spec[4]
      } else {
        thing.kind = 'scarecrow'
        thing.x = spec[1]
        thing.z = spec[2]
        thing.y = 0
        thing.r = 0.6
        thing.apple = true
      }
    }
  }

  private nextArrow(): void {
    this.flight.active = false
    let open = false
    for (const thing of this.things) {
      if (thing.active && (thing.kind !== 'scarecrow' || thing.apple)) open = true
    }
    if (this.arrowsLeft > 0 && open) {
      this.turn = 'aim'
      return
    }
    this.nextRound()
  }

  /** The next round, or the end after the last one. */
  private nextRound(): void {
    this.turnAt = this.clock
    if (this.round + 1 >= this.tuning.rounds) {
      this.turn = 'over'
      this.overText = this.hits > 0 ? t('over.great') : t('over.done')
      this.fx.sounds.over()
      return
    }
    this.startRound(this.round + 1)
    this.turn = 'banner'
    this.fx.sounds.round()
  }

  // ------------------------------------------------------------- shooting

  /** Nock, creak and full-draw sounds from the bow input. */
  private drawSounds(): void {
    const input = this.input
    if (input.phase === 'drawing' && this.lastPhase !== 'drawing' && this.turn === 'aim') this.fx.sounds.nock()
    this.lastPhase = input.phase
    const step = input.phase === 'drawing' ? Math.floor(input.draw * 4) : 0
    if (step > this.drawStep && this.turn === 'aim') this.fx.sounds.creak(step)
    this.drawStep = step
  }

  private shoot(power: number): void {
    const input = this.input
    const side = input.side
    // Ray from the eye through the reticle where it was before the release, with the shake of
    // this draw: a still aim hits where the player saw it
    this.aimPoint(input.shotAimX, input.shotAimY, this.shakeAmp(power, true), input.shotAimAt)
    const ux = (this.pointX - this.width / 2) / this.focal
    const uy = (this.horizonY - this.pointY) / this.focal
    const depth = this.aimDepth(ux, uy)
    const px = ux * depth
    const py = EYE_Y + uy * depth
    const ox = side * LAUNCH_X
    const ex = px - ox
    const ey = py - LAUNCH_Y
    const ez = depth - LAUNCH_Z
    // At full draw the arrow passes exactly through the aimed point, gravity included
    const time = Math.hypot(ex, ey, ez) / ARROW_SPEED
    const speed = WEAK_SPEED + (1 - WEAK_SPEED) * Math.min(1, power / this.tuning.fullDraw)
    const f = this.flight
    f.active = true
    f.ox = ox
    f.oy = LAUNCH_Y
    f.oz = LAUNCH_Z
    f.vx = (ex / time) * speed
    f.vy = (ey / time + 0.5 * GRAVITY * time) * speed
    f.vz = (ez / time) * speed
    f.wind = this.wind
    f.t = 0
    f.color = this.shotCount++ % FLETCH_COLORS.length
    this.flightPower = power
    this.predict()
    f.follow = (f.hit === 'target' && f.ring === RING_POINTS.length - 1) || f.hit === 'apple' ||
      (f.hit === 'balloon' && this.things[f.thing].color === 'gold')
    this.arrowsLeft--
    this.shots++
    this.turn = 'flight'
    this.turnAt = this.clock
    this.fx.sounds.release(power)
    if (f.follow) this.fx.sounds.slowmo()
  }

  /** Depth of the first thing under the reticle ray, or where the ray meets the ground or hay. */
  private aimDepth(ux: number, uy: number): number {
    let best = HEDGE_Z
    if (uy < 0) best = Math.min(best, EYE_Y / -uy)
    for (const thing of this.things) {
      if (!thing.active || thing.z >= best) continue
      const x = ux * thing.z
      const y = EYE_Y + uy * thing.z
      const cx = thingX(thing, this.worldT)
      const near = thing.kind === 'scarecrow'
        ? Math.abs(x - cx) < 0.8 && y < SCARECROW_TOP + 0.8
        : Math.hypot(x - cx, y - thingY(thing, this.worldT)) < thing.r * 1.4
      if (near) best = thing.z
    }
    return Math.max(5, best)
  }

  /** Works out where the arrow lands: closed-form flight, first thing whose plane it crosses inside. */
  private predict(): void {
    const f = this.flight
    // Ground: oy + vy t - g t² / 2 = 0; hay wall: oz + vz t = HEDGE_Z
    const ground = (f.vy + Math.sqrt(f.vy * f.vy + 2 * GRAVITY * f.oy)) / GRAVITY
    const hedge = (HEDGE_Z - f.oz) / f.vz
    f.end = Math.min(ground, hedge)
    f.hit = ground < hedge ? 'ground' : 'hedge'
    f.thing = -1
    f.ring = 0
    f.points = 0
    for (let i = 0; i < this.things.length; i++) {
      const thing = this.things[i]
      if (!thing.active) continue
      const t = (thing.z - f.oz) / f.vz
      if (t <= 0 || t >= f.end) continue
      const x = f.ox + f.vx * t + 0.5 * f.wind * t * t
      const y = f.oy + f.vy * t - 0.5 * GRAVITY * t * t
      const tw = this.worldT + t
      const cx = thingX(thing, tw)
      let hit: HitKind | null = null
      let ring = 0
      let points = 0
      if (thing.kind === 'target') {
        const rn = Math.hypot(x - cx, y - thing.y) / thing.r
        if (rn <= TARGET_SLACK) {
          hit = 'target'
          ring = rn < BULLSEYE ? RING_POINTS.length - 1 : RING_POINTS.length - 1 - Math.min(RING_POINTS.length - 1, Math.floor(rn / 0.2))
          points = RING_POINTS[ring] + (thing.amp > 0 ? MOVING_BONUS : 0)
        }
      } else if (thing.kind === 'balloon') {
        if (Math.hypot(x - cx, y - thingY(thing, tw)) <= thing.r * BALLOON_SLACK) {
          hit = 'balloon'
          points = thing.color === 'gold' ? GOLD_POINTS : BALLOON_POINTS
        }
      } else if (thing.apple && Math.hypot(x - cx, y - (SCARECROW_TOP + APPLE_R * 0.85)) <= APPLE_R * this.tuning.appleSlack) {
        hit = 'apple'
        points = APPLE_POINTS
      } else if ((Math.abs(x - cx) < 0.32 && y > 0.3 && y < SCARECROW_TOP) || (Math.abs(x - cx) < 0.62 && Math.abs(y - 1.36) < 0.18)) {
        hit = 'scarecrow'
      }
      if (hit) {
        f.end = t
        f.hit = hit
        f.thing = i
        f.ring = ring
        f.points = points
      }
    }
  }

  /** The arrow arrives: score, effects, and an arrow left stuck where it can stay. */
  private resolve(): void {
    const f = this.flight
    const end = f.end
    const x = f.ox + f.vx * end + 0.5 * f.wind * end * end
    const y = f.oy + f.vy * end - 0.5 * GRAVITY * end * end
    const z = f.oz + f.vz * end
    const thing = f.thing >= 0 ? this.things[f.thing] : null
    this.score += f.points
    const sounds = this.fx.sounds
    if (f.points > 0) this.hits++

    switch (f.hit) {
      case 'target': {
        thing!.hitAt = this.worldT
        this.stick(f.thing, x - thingX(thing!, this.worldT), y - thing!.y, z)
        if (f.follow) {
          this.bullseyes++
          this.bigHit(t('hit.bullseye'))
          sounds.bullseye()
          this.burst(x, y, z - 0.1, 50, null, 0.09)
          this.fx.shake(12, 400)
          this.popup(`+${f.points}`, '#FFD23F', x, y + 0.6, z, true)
        } else {
          sounds.thunk(f.ring)
          this.burst(x, y, z - 0.1, 10, '#E8C27A', 0.05)
          this.fx.shake(3 + f.ring, 150)
          this.popup(`+${f.points}`, f.ring >= 3 ? '#FF5D5D' : 'white', x, y + 0.4, z, f.ring >= 3)
        }
        break
      }
      case 'balloon': {
        thing!.active = false
        const gold = thing!.color === 'gold'
        sounds.pop(gold)
        this.burst(x, y, z, gold ? 40 : 22, gold ? '#FFD23F' : thing!.color === 'red' ? '#F2414B' : '#3FA9F5', 0.08)
        if (gold) {
          this.bigHit(t('hit.golden'))
          this.burst(x, y, z, 30, null, 0.1)
        }
        this.fx.shake(gold ? 10 : 5, 200)
        this.popup(`+${f.points}`, gold ? '#FFD23F' : 'white', x, y + 0.6, z, gold)
        break
      }
      case 'apple': {
        thing!.apple = false
        thing!.hitAt = this.worldT
        sounds.apple()
        this.burst(x, y, z, 26, '#F0303A', 0.07)
        this.burst(x, y, z, 12, '#FFF1C9', 0.06)
        this.bigHit(t('hit.apple'))
        this.fx.shake(10, 350)
        this.popup(`+${f.points}`, '#3DDC97', x, y + 0.6, z, true)
        break
      }
      case 'scarecrow':
        thing!.hitAt = this.worldT
        this.stick(f.thing, x - thingX(thing!, this.worldT), y, z)
        sounds.oops()
        this.popup(t('oops'), '#FFD23F', x, y + 0.5, z, false)
        break
      default:
        this.stick(-1, x, y, z)
        sounds.miss()
        this.burst(x, Math.max(0.05, y), z, 8, f.hit === 'hedge' ? '#E8C27A' : '#7BC96F', 0.04)
        this.popup(this.flightPower < this.tuning.fullDraw * 0.85 && f.hit === 'ground' ? t('pullMore') : t('miss'), 'white', x, Math.max(y, 0) + 0.6, z, false)
    }
  }

  private bigHit(text: string): void {
    this.bigHitAt = this.clock
    this.bigHitText = text
  }

  private stick(thing: number, x: number, y: number, z: number): void {
    const f = this.flight
    const t = f.end
    const dx = f.vx + f.wind * t
    const dy = f.vy - GRAVITY * t
    const dz = f.vz
    const len = Math.hypot(dx, dy, dz)
    const s = this.stuck.find(a => !a.active) ?? this.stuck[0]
    s.active = true
    s.thing = thing
    s.x = x
    s.y = y
    s.z = z
    s.dx = dx / len
    s.dy = dy / len
    s.dz = dz / len
    s.color = f.color
  }

  // ------------------------------------------------------------- effects

  private burst(x: number, y: number, z: number, count: number, color: string | null, speed: number): void {
    count = particles(count)
    let made = 0
    for (const p of this.particles) {
      if (made >= count) break
      if (p.active) continue
      made++
      const a = Math.random() * Math.PI * 2
      const b = Math.random() * Math.PI - Math.PI / 2
      const v = speed * (0.4 + Math.random() * 0.8)
      p.active = true
      p.x = x
      p.y = y
      p.z = z
      p.vx = Math.cos(a) * Math.cos(b) * v
      p.vy = Math.sin(b) * v + speed * 0.5
      p.vz = Math.sin(a) * Math.cos(b) * v * 0.5
      p.life = 1
      p.decay = 0.012 + Math.random() * 0.012
      p.size = 0.05 + Math.random() * 0.06
      p.color = color ?? CONFETTI[made % CONFETTI.length]
    }
  }

  private popup(text: string, color: string, x: number, y: number, z: number, big: boolean): void {
    const p = this.popups.find(q => !q.active) ?? this.popups[0]
    p.active = true
    p.text = text
    p.color = color
    p.x = x
    p.y = y
    p.z = z
    p.life = 1
    p.big = big
  }

  private moveEffects(f: number): void {
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.z += p.vz * f
      p.vy -= 0.004 * f
      p.vx *= 0.97
      p.vz *= 0.97
      p.life -= p.decay * f
      if (p.life <= 0 || p.y < 0) p.active = false
    }
    for (const p of this.popups) {
      if (!p.active) continue
      p.life -= 0.016 * f
      if (p.life <= 0) p.active = false
    }
  }
}
