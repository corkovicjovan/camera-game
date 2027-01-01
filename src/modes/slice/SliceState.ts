import { atLevel, type Level } from '../../game/level'
import { particles } from '../../game/access'
import { Seen } from '../../game/playClock'
import { FRAME_MS } from '../../game/types'
import { LM, MIN_HAND_VISIBILITY, type Landmark } from '../../pose/PoseDetector'
import { coverRect } from '../../renderer/body'
import { LEVELS, type Tuning } from './levels'
import type { SliceSounds } from './sounds'
import { t } from './text'
import {
  FRUITS, TRAIL_POINTS,
  type Blade, type Flash, type Half, type Particle, type Popup, type PowerKind, type Splat, type Thing, type ThingKind
} from './types'

export const LIVES = 3
/** Dropped fruit costs nothing in the first seconds. */
export const FREE_MS = 20000
export const POWER_MS = 5000
export const SLOWMO_SCALE = 0.4

/** A hand cuts only above this speed, in screen heights per second, so a resting hand never cuts. */
const CUT_SPEED = 0.7
/** Time constant of the blade chasing the latest pose position (pose comes at about 15 Hz). */
const BLADE_SMOOTH_MS = 28
/** A hand jump bigger than this (screen heights) is a tracking glitch, not a swipe. */
const GLITCH_JUMP = 0.6
const HAND_LOST_MS = 500
/** Extra reach of the blade around its line, px. */
const BLADE_PAD = 14
/** Cuts closer than this in time count as one combo. */
const COMBO_GAP_MS = 320
/** After losing a heart, the next heart is safe for this long. */
const HURT_GRACE_MS = 1500
const GAME_OVER_DELAY_MS = 1400
/** A heart to win back is tossed this long after a heart is lost or a tossed heart is missed. */
const HEART_BACK_MS = 8000

const MAX_THINGS = 28
const MAX_HALVES = 56
const MAX_PARTICLES = 220
const MAX_SPLATS = 24
const MAX_POPUPS = 16
const MAX_FLASHES = 16

export interface SliceEffects {
  sounds: SliceSounds
  shake(intensity: number, duration: number): void
}

function pool<T>(count: number, make: () => T): T[] {
  return Array.from({ length: count }, make)
}

function newBlade(): Blade {
  return {
    visible: false, tx: 0, ty: 0, x: 0, y: 0, px: 0, py: 0,
    fast: false, cut: false, snapped: true, lastPoseAt: -Infinity, swishAt: 0,
    trailX: new Float32Array(TRAIL_POINTS), trailY: new Float32Array(TRAIL_POINTS),
    trailT: new Float64Array(TRAIL_POINTS), trailHead: 0, trailCount: 0
  }
}

/** Squared distance from (cx, cy) to the segment (ax, ay)-(bx, by). */
function segmentDistance2(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = len2 > 0 ? ((cx - ax) * dx + (cy - ay) * dy) / len2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const ex = ax + dx * t - cx
  const ey = ay + dy * t - cy
  return ex * ex + ey * ey
}

export class SliceState {
  score = 0
  lives = LIVES
  sliced = 0
  bestCombo = 0
  /** Play time in ms, real time (slow motion does not slow it). */
  time = 0
  power: PowerKind | null = null
  powerEnd = 0
  /** When each lost heart was lost, for the HUD pop. */
  readonly heartLostAt: number[] = [-Infinity, -Infinity, -Infinity]
  /** When each heart was won back, for the HUD pop. */
  readonly heartBackAt: number[] = [-Infinity, -Infinity, -Infinity]
  /** Last time a bomb went off, for the white flash. */
  boomAt = -Infinity
  overAt = -Infinity
  /** Hearts cannot be lost until this time, right after one was lost. */
  graceUntil = -Infinity

  readonly things = pool<Thing>(MAX_THINGS, () => ({
    active: false, kind: 'fruit', fruit: 0, x: 0, y: 0, vx: 0, vy: 0, r: 0, rot: 0, spin: 0, free: false
  }))
  readonly halves = pool<Half>(MAX_HALVES, () => ({
    active: false, fruit: 0, x: 0, y: 0, vx: 0, vy: 0, r: 0, rot: 0, spin: 0, cut: 0, side: 1, life: 0
  }))
  readonly particles = pool<Particle>(MAX_PARTICLES, () => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, color: '', life: 0, decay: 0, gravity: 0
  }))
  readonly splats = pool<Splat>(MAX_SPLATS, () => ({
    active: false, x: 0, y: 0, size: 0, rot: 0, fruit: 0, variant: 0, life: 0
  }))
  readonly popups = pool<Popup>(MAX_POPUPS, () => ({ active: false, text: '', x: 0, y: 0, life: 0, big: false, bad: false }))
  readonly flashes = pool<Flash>(MAX_FLASHES, () => ({ active: false, x: 0, y: 0, life: 0, kind: 'miss', angle: 0, size: 0 }))
  readonly blades: Blade[] = [newBlade(), newBlade()]

  width = 0
  height = 0
  private aspect = 4 / 3

  private nextWaveAt = 0
  private waveLeft = 0
  private waveBombs = 0
  private waveNextToss = 0
  private nextPowerAt = 0
  private nextPower: PowerKind = 'party'
  private heartDueAt = Infinity
  private partyNextToss = 0
  private warned = false
  private lastBladeStep = 0
  private splatHead = 0
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)

  // Combo: cuts close together in time, across both hands
  private comboCount = 0
  private comboLastAt = -Infinity
  private comboX = 0
  private comboY = 0

  constructor(private readonly fx: SliceEffects) {}

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
  }

  setAspect(aspect: number): void {
    this.aspect = aspect
  }

  /** A new round at the age preset `level`. */
  reset(level: Level): void {
    this.tuning = atLevel(LEVELS, level)
    this.score = 0
    this.lives = LIVES
    this.sliced = 0
    this.bestCombo = 0
    this.time = 0
    this.power = null
    this.powerEnd = 0
    this.heartLostAt.fill(-Infinity)
    this.heartBackAt.fill(-Infinity)
    this.heartDueAt = Infinity
    this.boomAt = -Infinity
    this.overAt = -Infinity
    for (const list of [this.things, this.halves, this.particles, this.splats, this.popups, this.flashes]) {
      for (const item of list) item.active = false
    }
    this.nextWaveAt = 600
    this.waveLeft = 0
    this.nextPowerAt = 16000
    this.nextPower = Math.random() < 0.5 ? 'party' : 'slowmo'
    this.graceUntil = -Infinity
    this.warned = false
    this.comboCount = 0
    this.comboLastAt = -Infinity
  }

  /** Fruit radius in px for this screen. */
  get fruitRadius(): number {
    return Math.max(34, Math.min(66, Math.min(this.width, this.height) * 0.075))
  }

  /** 0 at the start, 1 after two and a half minutes. */
  get difficulty(): number {
    return Math.min(1, this.time / 150000)
  }

  get isOver(): boolean {
    return this.overAt > -Infinity
  }

  private readonly pose = new Seen()

  /** Takes each hand from a new pose: the index finger tip when seen, else the wrist. */
  setHands(landmarks: readonly Landmark[], now: number): void {
    if (this.pose.mark(now)) for (const blade of this.blades) this.hideBlade(blade)
    const rect = coverRect(this.width, this.height, this.aspect)
    this.setHand(this.blades[0], landmarks[LM.leftWrist], landmarks[LM.leftIndex], rect.x, rect.y, rect.width, rect.height, now)
    this.setHand(this.blades[1], landmarks[LM.rightWrist], landmarks[LM.rightIndex], rect.x, rect.y, rect.width, rect.height, now)
  }

  private setHand(blade: Blade, wrist: Landmark, index: Landmark, rx: number, ry: number, rw: number, rh: number, now: number): void {
    if (wrist.visibility < MIN_HAND_VISIBILITY) {
      this.hideBlade(blade)
      return
    }
    // The index point sits on the knuckles; reach a bit past it toward the finger tips
    const useIndex = index.visibility >= MIN_HAND_VISIBILITY
    const nx = useIndex ? index.x + (index.x - wrist.x) * 0.4 : wrist.x
    const ny = useIndex ? index.y + (index.y - wrist.y) * 0.4 : wrist.y
    const tx = rx + nx * rw
    const ty = ry + ny * rh
    const jump = Math.hypot(tx - blade.tx, ty - blade.ty)
    if (!blade.visible || now - blade.lastPoseAt > HAND_LOST_MS || jump > this.height * GLITCH_JUMP) {
      blade.x = blade.px = tx
      blade.y = blade.py = ty
      blade.trailCount = 0
      blade.snapped = true
    }
    blade.tx = tx
    blade.ty = ty
    blade.visible = true
    blade.lastPoseAt = now
  }

  private hideBlade(blade: Blade): void {
    blade.visible = false
    blade.fast = false
    blade.cut = false
    blade.trailCount = 0
  }

  /**
   * Moves each blade toward its latest pose position at display rate and records its trail.
   * Safe to call more than once per frame: only the first call for a given `now` moves.
   */
  stepBlades(now: number): void {
    if (now === this.lastBladeStep) return
    const dt = Math.min(now - this.lastBladeStep, 50)
    this.lastBladeStep = now
    if (dt <= 0) return
    const k = 1 - Math.exp(-dt / BLADE_SMOOTH_MS)
    const cutSpeed = CUT_SPEED * this.height / 1000 // px per ms

    for (const blade of this.blades) {
      blade.cut = false
      if (!blade.visible) continue
      if (now - blade.lastPoseAt > HAND_LOST_MS) {
        this.hideBlade(blade)
        continue
      }
      blade.px = blade.x
      blade.py = blade.y
      blade.x += (blade.tx - blade.x) * k
      blade.y += (blade.ty - blade.y) * k
      const speed = Math.hypot(blade.x - blade.px, blade.y - blade.py) / dt
      const wasFast = blade.fast
      blade.fast = speed > cutSpeed
      blade.cut = blade.fast && !blade.snapped
      blade.snapped = false
      if (blade.fast && !wasFast && now - blade.swishAt > 250) {
        blade.swishAt = now
        this.fx.sounds.swish()
      }

      blade.trailHead = (blade.trailHead + 1) % TRAIL_POINTS
      blade.trailX[blade.trailHead] = blade.x
      blade.trailY[blade.trailHead] = blade.y
      blade.trailT[blade.trailHead] = now
      if (blade.trailCount < TRAIL_POINTS) blade.trailCount++
    }
  }

  /** One game step. Returns true once the round is over. */
  update(deltaTime: number, now: number): boolean {
    this.time += deltaTime
    if (this.power && this.time > this.powerEnd) this.power = null
    const slow = this.power === 'slowmo' ? SLOWMO_SCALE : 1
    const f = (deltaTime / FRAME_MS) * slow
    const realF = deltaTime / FRAME_MS

    this.stepBlades(now)
    if (!this.isOver) {
      for (const blade of this.blades) {
        if (blade.cut) this.cutAlong(blade)
      }
      this.spawn(deltaTime * slow)
      if (this.time >= this.tuning.roundMs) this.timeUp()
    }

    this.closeCombo()
    this.moveThings(f)
    this.moveEffects(f, realF)

    if (!this.warned && this.tuning.dropsHurt && this.time > FREE_MS) {
      this.warned = true
      this.popup(t('dontDrop'), this.width / 2, this.height * 0.35, true)
      this.fx.sounds.warn()
    }

    return this.isOver && this.time - this.overAt > GAME_OVER_DELAY_MS
  }

  // ------------------------------------------------------------- cutting

  private cutAlong(blade: Blade): void {
    const ax = blade.px
    const ay = blade.py
    const bx = blade.x
    const by = blade.y
    for (const thing of this.things) {
      if (!thing.active) continue
      // Bombs are a bit smaller than they look, fruit a bit bigger: forgiving both ways
      const reach = (thing.kind === 'bomb' ? thing.r * 0.75 : thing.r * this.tuning.fruitReach) + BLADE_PAD
      if (segmentDistance2(ax, ay, bx, by, thing.x, thing.y) > reach * reach) continue
      thing.active = false
      const angle = Math.atan2(by - ay, bx - ax)
      if (thing.kind === 'bomb') this.explode(thing)
      else if (thing.kind === 'fruit') this.cutFruit(thing, angle)
      else if (thing.kind === 'heart') this.takeHeart(thing)
      else this.takePower(thing)
      if (this.isOver) return
    }
  }

  private cutFruit(thing: Thing, angle: number): void {
    const kind = FRUITS[thing.fruit]
    this.sliced++
    this.score++

    // Combo: this cut joins the running combo if it came soon after the last one
    if (this.time - this.comboLastAt < COMBO_GAP_MS) this.comboCount++
    else this.comboCount = 1
    this.comboLastAt = this.time
    this.comboX = thing.x
    this.comboY = thing.y

    this.fx.sounds.slice(1 + Math.min(this.comboCount - 1, 6) * 0.12)
    this.fx.shake(3, 90)
    this.popup('+1', thing.x, thing.y - thing.r, false)
    this.flash(thing.x, thing.y, 'slash', angle, thing.r * 3.2)

    // Two halves, pushed apart across the cut line
    const nx = -Math.sin(angle)
    const ny = Math.cos(angle)
    const push = 2.2 + Math.random()
    for (const side of [1, -1] as const) {
      const half = this.halves.find(h => !h.active)
      if (!half) break
      half.active = true
      half.fruit = thing.fruit
      half.x = thing.x + nx * side * thing.r * 0.15
      half.y = thing.y + ny * side * thing.r * 0.15
      half.vx = thing.vx * 0.6 + nx * side * push + Math.cos(angle) * 1.2
      half.vy = Math.min(thing.vy, 0) * 0.4 + ny * side * push - 1.5
      half.r = thing.r
      half.rot = thing.rot
      half.spin = side * (0.05 + Math.random() * 0.05)
      half.cut = angle - thing.rot
      half.side = side
      half.life = 1
    }

    // Juice: droplets spraying along the cut, and a stain on the board
    for (let i = 0, n = particles(16); i < n; i++) {
      const along = (Math.random() - 0.5) * 2
      const spread = Math.random() < 0.5 ? 1 : -1
      const speed = 2 + Math.random() * 5
      this.particle(
        thing.x + Math.cos(angle) * along * thing.r, thing.y + Math.sin(angle) * along * thing.r,
        Math.cos(angle) * speed * 0.6 + nx * spread * speed * 0.7, Math.sin(angle) * speed * 0.6 + ny * spread * speed * 0.7 - 1.5,
        4 + Math.random() * 7, kind.juice, 0.022 + Math.random() * 0.015, 0.22)
    }
    for (let i = 0, n = particles(5); i < n; i++) {
      this.particle(thing.x, thing.y, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4,
        3 + Math.random() * 3, '#FFFFFF', 0.05, 0.05)
    }
    this.splat(thing.x, thing.y, thing.r, thing.fruit)
  }

  private closeCombo(): void {
    if (this.comboCount === 0 || this.time - this.comboLastAt < COMBO_GAP_MS) return
    const count = this.comboCount
    this.comboCount = 0
    if (count < 3) return
    this.score += count
    if (count > this.bestCombo) this.bestCombo = count
    this.popup(t('combo', { n: count }), this.comboX, this.comboY - 40, true)
    this.fx.sounds.combo(count)
    this.fx.shake(7, 220)
  }

  private explode(thing: Thing): void {
    this.boomAt = this.time
    this.fx.sounds.bomb()
    this.fx.shake(16, 450)
    this.flash(thing.x, thing.y, 'boom')
    for (let i = 0, n = particles(30); i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const speed = 2 + Math.random() * 7
      const smoke = i % 3 === 0
      this.particle(thing.x, thing.y, Math.cos(a) * speed, Math.sin(a) * speed,
        smoke ? 16 + Math.random() * 14 : 6 + Math.random() * 6,
        smoke ? '#7B6FA0' : i % 2 ? '#FFD23F' : '#FF8A3D', smoke ? 0.018 : 0.03, smoke ? -0.03 : 0.12)
    }
    this.hurt(thing.x, thing.y - thing.r - 30, t('bomb'))
  }

  private takePower(thing: Thing): void {
    const kind = thing.kind as PowerKind
    this.power = kind
    this.powerEnd = this.time + POWER_MS
    if (kind === 'slowmo') this.fx.sounds.slowmo()
    else this.fx.sounds.power()
    this.fx.shake(6, 200)
    this.flash(thing.x, thing.y, 'power')
    this.popup(t(kind === 'party' ? 'party' : 'slowmo'), this.width / 2, this.height * 0.3, true)
    this.partyNextToss = 0
    const colors = kind === 'party' ? ['#FFD23F', '#FF5D8F', '#3DDC97', '#4FA3FF'] : ['#B57BFF', '#E1BEE7', '#7FD8FF']
    for (let i = 0, n = particles(24); i < n; i++) {
      const a = (Math.PI * 2 * i) / n
      const speed = 4 + Math.random() * 4
      this.particle(thing.x, thing.y, Math.cos(a) * speed, Math.sin(a) * speed - 2,
        6 + Math.random() * 8, colors[i % colors.length], 0.025, 0.12)
    }
  }

  private takeHeart(thing: Thing): void {
    if (this.lives < LIVES) {
      this.heartLostAt[this.lives] = -Infinity
      this.heartBackAt[this.lives] = this.time
      this.lives++
    }
    this.heartDueAt = this.lives < LIVES ? this.time + HEART_BACK_MS : Infinity
    this.fx.sounds.power()
    this.fx.shake(5, 160)
    this.flash(thing.x, thing.y, 'power')
    this.popup(t('heart'), thing.x, thing.y - thing.r - 30, true)
    for (let i = 0, n = particles(18); i < n; i++) {
      const a = (Math.PI * 2 * i) / n
      const speed = 3 + Math.random() * 4
      this.particle(thing.x, thing.y, Math.cos(a) * speed, Math.sin(a) * speed - 2,
        5 + Math.random() * 7, i % 2 ? '#FF5DC8' : '#FFFFFF', 0.025, 0.12)
    }
  }

  /**
   * Costs a life, unless one was just lost: kids should not lose two hearts at once.
   * A popup at (x, y) says why the heart was lost, or that this one was safe.
   */
  private hurt(x: number, y: number, why: string): void {
    if (this.lives <= 0) return
    if (this.time < this.graceUntil) {
      this.popup(t('safe'), x, y, false)
      return
    }
    this.graceUntil = this.time + HURT_GRACE_MS
    this.lives--
    this.heartLostAt[this.lives] = this.time
    this.popup(why, x, y, true, true)
    if (this.lives === 0) this.overAt = this.time
    else if (this.heartDueAt === Infinity) this.heartDueAt = this.time + HEART_BACK_MS
  }

  /** A timed round (Little) is over: no hearts lost, just the end. */
  private timeUp(): void {
    this.overAt = this.time
    this.fx.sounds.power()
    this.popup(t('time'), this.width / 2, this.height * 0.35, true)
  }

  // ------------------------------------------------------------- spawning

  private spawn(step: number): void {
    const d = this.difficulty
    this.nextWaveAt -= step
    this.partyNextToss -= step

    if (this.power === 'party') {
      // Fruit flies in from both sides, quickly, and never costs a life
      if (this.partyNextToss <= 0) {
        this.partyNextToss = 190
        this.tossFromSide()
      }
      return
    }

    if (this.waveLeft > 0) {
      this.waveNextToss -= step
      if (this.waveNextToss <= 0) {
        // Spread the bombs of this wave at random places among its fruit
        const bomb = Math.random() < this.waveBombs / this.waveLeft
        this.waveLeft--
        this.waveNextToss = 140 + Math.random() * 120
        if (bomb) {
          this.waveBombs--
          this.toss('bomb')
        } else {
          this.toss('fruit')
        }
      }
      return
    }

    if (this.time > this.heartDueAt) {
      this.heartDueAt = Infinity
      this.toss('heart')
    }

    if (this.time > this.nextPowerAt) {
      this.nextPowerAt = this.time + 22000 + Math.random() * 8000
      this.toss(this.nextPower)
      this.nextPower = this.nextPower === 'party' ? 'slowmo' : 'party'
    }

    if (this.nextWaveAt <= 0) {
      // Waves grow from 1-3 fruit to up to 6, and come more often. Bombs join after 12 s
      const { waveFruit, waveFruitStep, bombChance: bombBase, bombChanceStep, waveMs, waveMsStep } = this.tuning
      const most = waveFruit + Math.round(d * waveFruitStep)
      const fruit = 1 + Math.floor(Math.random() * most)
      const bombChance = this.time > 12000 ? bombBase + d * bombChanceStep : 0
      this.waveBombs = Math.random() < bombChance ? (d > 0.6 && Math.random() < 0.5 ? 2 : 1) : 0
      this.waveLeft = fruit + this.waveBombs
      this.waveNextToss = 0
      this.nextWaveAt = waveMs - d * waveMsStep + this.waveLeft * 180
    }
  }

  private gravity(): number {
    // Per 60 Hz frame; a toss stays in the air about 2.6 s at first and about 2 s later
    return this.height * 0.00024 * this.tuning.gravity * (1 + this.difficulty * 0.6)
  }

  private toss(kind: ThingKind): void {
    const thing = this.things.find(t => !t.active)
    if (!thing) return
    const w = this.width
    const h = this.height
    const g = this.gravity()
    const base = this.fruitRadius
    thing.active = true
    thing.kind = kind
    thing.fruit = Math.floor(Math.random() * FRUITS.length)
    thing.r = kind === 'fruit' ? base * FRUITS[thing.fruit].size : kind === 'bomb' ? base * 1.05 : base * 1.1
    thing.x = w * (0.15 + Math.random() * 0.7)
    thing.y = h + thing.r
    // Top of the arc somewhere in the upper half, below the score
    const apex = h * (0.16 + Math.random() * 0.3)
    thing.vy = -Math.sqrt(2 * g * (thing.y - apex))
    const flight = (-2 * thing.vy) / g
    const landX = w * (0.2 + Math.random() * 0.6)
    thing.vx = (landX - thing.x) / flight
    thing.rot = Math.random() * Math.PI * 2
    thing.spin = (Math.random() - 0.5) * 0.12
    thing.free = this.time < FREE_MS
    this.fx.sounds.toss()
  }

  private tossFromSide(): void {
    const thing = this.things.find(t => !t.active)
    if (!thing) return
    const left = Math.random() < 0.5
    const g = this.gravity()
    thing.active = true
    thing.kind = 'fruit'
    thing.fruit = Math.floor(Math.random() * FRUITS.length)
    thing.r = this.fruitRadius * FRUITS[thing.fruit].size
    thing.x = left ? -thing.r : this.width + thing.r
    thing.y = this.height * (0.45 + Math.random() * 0.3)
    const apex = this.height * (0.15 + Math.random() * 0.2)
    thing.vy = -Math.sqrt(2 * g * Math.max(1, thing.y - apex))
    const flight = (-2 * thing.vy) / g
    thing.vx = ((left ? 1 : -1) * this.width * (0.45 + Math.random() * 0.4)) / flight
    thing.rot = Math.random() * Math.PI * 2
    thing.spin = (Math.random() - 0.5) * 0.12
    thing.free = true
  }

  // ------------------------------------------------------------- motion

  private moveThings(f: number): void {
    const g = this.gravity()
    const bottom = this.height
    for (const thing of this.things) {
      if (!thing.active) continue
      thing.vy += g * f
      thing.x += thing.vx * f
      thing.y += thing.vy * f
      thing.rot += thing.spin * f
      if (thing.vy > 0 && thing.y - thing.r > bottom) {
        thing.active = false
        // A missed heart comes back later
        if (thing.kind === 'heart' && this.lives < LIVES && this.heartDueAt === Infinity) {
          this.heartDueAt = this.time + HEART_BACK_MS
        }
        if (thing.kind === 'fruit' && !thing.free && !this.isOver && this.tuning.dropsHurt && this.time >= FREE_MS) {
          const x = Math.max(40, Math.min(this.width - 40, thing.x))
          this.flash(x, bottom - 50, 'miss')
          this.fx.sounds.drop()
          this.fx.shake(5, 160)
          this.hurt(x, bottom - 130, t('missed'))
        }
      }
    }
  }

  private moveEffects(f: number, realF: number): void {
    const g = this.gravity() * 1.4
    for (const half of this.halves) {
      if (!half.active) continue
      half.vy += g * f
      half.x += half.vx * f
      half.y += half.vy * f
      half.rot += half.spin * f
      if (half.y - half.r > this.height) half.active = false
    }
    for (const p of this.particles) {
      if (!p.active) continue
      p.vy += p.gravity * f
      p.vx *= Math.pow(0.98, f)
      p.x += p.vx * f
      p.y += p.vy * f
      p.life -= p.decay * f
      if (p.life <= 0) p.active = false
    }
    for (const s of this.splats) {
      if (!s.active) continue
      s.life -= 0.0035 * realF
      if (s.life <= 0) s.active = false
    }
    for (const p of this.popups) {
      if (!p.active) continue
      p.y -= (p.big ? 0.6 : 1.4) * realF
      p.life -= (p.big ? 0.012 : 0.025) * realF
      if (p.life <= 0) p.active = false
    }
    for (const fl of this.flashes) {
      if (!fl.active) continue
      fl.life -= 0.03 * realF
      if (fl.life <= 0) fl.active = false
    }
  }

  // ------------------------------------------------------------- pools

  private particle(x: number, y: number, vx: number, vy: number, size: number, color: string, decay: number, gravity: number): void {
    const p = this.particles.find(q => !q.active)
    if (!p) return
    p.active = true
    p.x = x
    p.y = y
    p.vx = vx
    p.vy = vy
    p.size = size
    p.color = color
    p.life = 1
    p.decay = decay
    p.gravity = gravity
  }

  private splat(x: number, y: number, r: number, fruit: number): void {
    // Oldest stain makes room for the new one
    const s = this.splats[this.splatHead]
    this.splatHead = (this.splatHead + 1) % this.splats.length
    s.active = true
    s.x = x
    s.y = y
    s.size = r * (2.4 + Math.random() * 0.6)
    s.rot = Math.random() * Math.PI * 2
    s.fruit = fruit
    s.variant = Math.floor(Math.random() * 3)
    s.life = 1
  }

  private popup(text: string, x: number, y: number, big: boolean, bad = false): void {
    // A free popup, else the one closest to fading out
    let p = this.popups[0]
    for (const q of this.popups) {
      if (!q.active) { p = q; break }
      if (q.life < p.life) p = q
    }
    p.active = true
    p.text = text
    p.x = Math.max(120, Math.min(this.width - 120, x))
    // Below the score, above the back and sound buttons
    p.y = Math.max(big ? 180 : 150, Math.min(this.height - 110, y))
    // Big messages move down until they do not sit on top of another big message
    if (big) {
      for (let tries = 0; tries < 4; tries++) {
        const other = this.popups.find(q => q !== p && q.active && q.big && Math.abs(q.y - p.y) < 56 && Math.abs(q.x - p.x) < 260)
        if (!other) break
        p.y = other.y + 60
      }
    }
    p.life = 1
    p.big = big
    p.bad = bad
  }

  private flash(x: number, y: number, kind: Flash['kind'], angle = 0, size = 0): void {
    const fl = this.flashes.find(q => !q.active) ?? this.flashes[0]
    fl.active = true
    fl.x = x
    fl.y = y
    fl.life = 1
    fl.kind = kind
    fl.angle = angle
    fl.size = size
  }
}
