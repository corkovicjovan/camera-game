import { atLevel, type Level as Age } from '../../game/level'
import { particles } from '../../game/access'
import { FRAME_MS } from '../../game/types'
import { LEVELS as AGES, type Tuning } from './levels'
import { DODGE_LEAN, type PunchInput } from './PunchInput'
import type { BoxingSounds } from './sounds'
import { t, type BannerKey } from './text'

/** Round length; the clock stops while a robot is knocked out or walks in. */
export const ROUND_MS = 75_000

export interface Level {
  sprite: string
  glove: string
  hp: number
  /** Time between guard changes. */
  guardMs: number
  /** Time between big swings, and how long the robot winds up first. */
  attackMs: number
  windupMs: number
  /** How fast the robot moves its guard to where it was just hit. */
  reactMs: number
  scale: number
  color: string
}

export const LEVELS: Level[] = [
  { sprite: 'boxing-robot-1', glove: 'boxing-glove-1', hp: 90, guardMs: 2800, attackMs: 6000, windupMs: 1500, reactMs: 1400, scale: 1, color: '#4FD8B0' },
  { sprite: 'boxing-robot-2', glove: 'boxing-glove-2', hp: 135, guardMs: 2100, attackMs: 4800, windupMs: 1250, reactMs: 900, scale: 1.05, color: '#FF9A3C' },
  { sprite: 'boxing-robot-3', glove: 'boxing-glove-3', hp: 180, guardMs: 1600, attackMs: 3900, windupMs: 1050, reactMs: 600, scale: 1.1, color: '#9B6BFF' }
]

/**
 * Target zones on the robot, as seen on screen: 0 head left, 1 head right, 2 body left,
 * 3 body right. Positions are in robot sizes from the robot's center.
 */
export const ZONE_X = [-0.09, 0.09, -0.11, 0.11]
export const ZONE_Y = [-0.2, -0.2, 0.17, 0.17]
/** Line between head and body zones. */
const SPLIT_Y = -0.05

/** Which zones each guard covers (bit per zone), and where its two gloves sit. */
export type Guard = 'high' | 'low' | 'left' | 'right'
const GUARDS: Guard[] = ['high', 'low', 'left', 'right']
export const GUARD_MASK: Record<Guard, number> = { high: 0b0011, low: 0b1100, left: 0b0101, right: 0b1010 }
/** Glove positions [left x, left y, right x, right y] for each guard. */
export const GUARD_GLOVES: Record<Guard, readonly number[]> = {
  high: [-0.12, -0.2, 0.12, -0.2],
  low: [-0.13, 0.15, 0.13, 0.15],
  left: [-0.14, -0.21, -0.11, 0.15],
  right: [0.11, 0.15, 0.14, -0.21]
}

export type Phase = 'enter' | 'idle' | 'windup' | 'swing' | 'dazed' | 'gloat' | 'ko' | 'done'

const ENTER_MS = 1300
export const SWING_MS = 300
const DODGE_DAZE_MS = 1800
const BLOCK_DAZE_MS = 1300
const GLOAT_MS = 900
export const KO_MS = 2800
const DONE_MS = 1600
/** Combo breaks after this long without a hit. */
const COMBO_MS = 2500
/** Every this many hits in a row charge a power punch. */
const POWER_EVERY = 5
const MAX_PARTICLES = 90
const MAX_POPUPS = 12

export interface Particle {
  active: boolean
  kind: 'star' | 'puff' | 'spark'
  x: number
  y: number
  vx: number
  vy: number
  life: number // 1 -> 0
  decay: number // per 60 Hz frame
  size: number
  rot: number
  spin: number
  color: string
}

export interface Popup {
  active: boolean
  text: string
  x: number
  y: number
  at: number
  color: string
  size: number
}

export interface Banner {
  key: BannerKey
  color: string
  at: number
}

export interface Events {
  sounds: BoxingSounds
  shake(intensity: number, duration: number): void
}

export class BoxingState {
  width = 1
  height = 1
  /** Always-running animation clock (ms). */
  clock = 0
  /** Round time used, paused between robots. */
  elapsed = 0
  playing = false
  score = 0
  hits = 0
  kos = 0
  hitsTaken = 0
  defended = 0
  combo = 0
  bestCombo = 0
  lastHitAt = -Infinity
  powerReady = false
  powerAt = -Infinity
  /** When the round ended with every robot knocked out. */
  finishedAt = 0

  // The robot
  level = 0
  hp = LEVELS[0].hp
  phase: Phase = 'idle'
  phaseAt = 0
  guard: Guard = 'high'
  guardAt = 0
  nextGuardAt = 0
  nextAttackAt = 0
  /** -1: the swing comes from the left of the screen, 1: from the right. */
  attackSide: -1 | 1 = 1
  /** How the last swing ended. */
  swingResult: 'dodge' | 'block' | 'hit' = 'hit'
  dodgeDir = 1
  /** When the last swing landed, missed or was blocked. */
  swingEndAt = -Infinity
  lastBlockAt = -Infinity
  lastDodgeAt = -Infinity
  /** Wobble: angle (radians) and angular speed, a soft spring. */
  tilt = 0
  tiltSpeed = 0
  squash = 0
  hurtAt = -Infinity
  happyAt = -Infinity
  /** Glove that just blocked a punch (0 or 1) and when, for a little knock-back. */
  bumpGlove = 0
  bumpAt = -Infinity
  /** Last zone that was hit, and the zone the next guard should cover. */
  private lastZone = -1
  /** Player was hit: screen flash and stars. */
  ouchAt = -Infinity
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(AGES, 1)

  /** Robot center on screen and its size; set every frame by layout(). */
  ox = 0
  oy = 0
  size = 1

  readonly particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
    active: false, kind: 'star' as const, x: 0, y: 0, vx: 0, vy: 0, life: 0, decay: 0, size: 0, rot: 0, spin: 0, color: ''
  }))
  readonly popups: Popup[] = Array.from({ length: MAX_POPUPS }, () => ({
    active: false, text: '', x: 0, y: 0, at: 0, color: '', size: 1
  }))
  banner: Banner = { key: 'banner.time', color: '', at: -Infinity }

  constructor(private readonly input: PunchInput, private readonly fx: Events) {}

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
  }

  /** A new round at the age preset `age`. */
  reset(age: Age): void {
    this.tuning = atLevel(AGES, age)
    this.elapsed = 0
    this.playing = false
    this.score = 0
    this.hits = 0
    this.kos = 0
    this.hitsTaken = 0
    this.defended = 0
    this.combo = 0
    this.bestCombo = 0
    this.lastHitAt = -Infinity
    this.powerReady = false
    this.finishedAt = 0
    this.startLevel(0)
    this.setPhase('idle')
    this.banner.at = -Infinity
    this.ouchAt = -Infinity
    this.swingEndAt = -Infinity
    for (const p of this.particles) p.active = false
    for (const p of this.popups) p.active = false
  }

  get levelInfo(): Level {
    return LEVELS[this.level]
  }

  /** How long this robot winds up before a swing. */
  get windupMs(): number {
    return LEVELS[this.level].windupMs * this.tuning.windup
  }

  get remainingMs(): number {
    return Math.max(0, ROUND_MS - this.elapsed)
  }

  /** Zones the robot covers right now. */
  get guardMask(): number {
    switch (this.phase) {
      case 'dazed': case 'ko': case 'enter': return 0
      // The swinging glove leaves its side open; the other glove covers the face
      case 'windup': case 'swing': return this.attackSide < 0 ? 0b0010 : 0b0001
      default: return GUARD_MASK[this.guard]
    }
  }

  private startLevel(level: number): void {
    this.level = level
    this.hp = LEVELS[level].hp
    this.tilt = 0
    this.tiltSpeed = 0
    this.guard = 'high'
    this.lastZone = -1
    this.nextGuardAt = this.clock + LEVELS[level].guardMs * this.tuning.guardGap
    this.nextAttackAt = this.clock + 3500
  }

  private setPhase(phase: Phase): void {
    this.phase = phase
    this.phaseAt = this.clock
  }

  /** Robot position and size on screen; it shifts against the player's lean, like moving your head. */
  layout(): void {
    const level = LEVELS[this.level]
    this.size = this.height * 0.8 * level.scale
    this.ox = this.width / 2 - this.input.shownLean * this.height * 0.16
    this.oy = this.height * 0.53 - (this.size - this.height * 0.8) * 0.3
  }

  /** One game step. Returns true once the round is over. */
  update(deltaTime: number, now: number): boolean {
    const f = deltaTime / FRAME_MS
    this.clock += deltaTime
    if (!this.playing) {
      // The countdown is over: give the player a moment before the first swing
      this.playing = true
      this.nextAttackAt = this.clock + 3500
      this.nextGuardAt = this.clock + LEVELS[this.level].guardMs * this.tuning.guardGap
    }
    this.input.step(now)
    this.layout()

    const paused = this.phase === 'enter' || this.phase === 'ko' || this.phase === 'done'
    if (!paused) this.elapsed += deltaTime

    const count = this.input.take()
    for (let i = 0; i < count; i++) {
      const punch = this.input.punches[i]
      this.punch(punch.x, punch.y)
    }
    if (this.combo > 0 && this.clock - this.lastHitAt > COMBO_MS) this.combo = 0

    this.think()
    this.moveRobot(f)
    this.moveEffects(f)

    if (this.phase !== 'done' || this.clock - this.phaseAt < DONE_MS) return false
    this.playing = false
    return true
  }

  /** Before the round: only the animation clock and the effects run. */
  idle(deltaTime: number, now: number): void {
    this.clock += deltaTime
    this.input.step(now)
    this.input.take()
    this.layout()
    this.moveRobot(deltaTime / FRAME_MS)
    this.moveEffects(deltaTime / FRAME_MS)
  }

  // ------------------------------------------------------------- punches

  private punch(ax: number, ay: number): void {
    this.fx.sounds.swish()
    if (this.phase === 'enter' || this.phase === 'ko' || this.phase === 'done') return
    const s = this.size
    const lx = (ax - this.ox) / s
    const ly = (ay - this.oy) / s
    // Far off the robot: a swing at the air
    if (Math.abs(lx) > 0.55 || ly < -0.6 || ly > 0.6) return

    const mask = this.guardMask
    let zone = (ly < SPLIT_Y ? 0 : 2) + (lx < 0 ? 0 : 1)
    if (mask & (1 << zone)) {
      // Forgiving: near a border, take the open zone next to it
      const other = zone ^ 2
      const across = zone ^ 1
      if (Math.abs(ly - SPLIT_Y) < this.tuning.zoneReachY && !(mask & (1 << other))) zone = other
      else if (Math.abs(lx) < this.tuning.zoneReachX && !(mask & (1 << across))) zone = across
    }

    const zx = this.ox + ZONE_X[zone] * s
    const zy = this.oy + ZONE_Y[zone] * s
    if (this.powerReady) {
      this.powerHit(zone, zx, zy)
    } else if (mask & (1 << zone)) {
      this.blockedPunch(zone)
    } else {
      this.landHit(zone, zx, zy)
    }
  }

  private landHit(zone: number, x: number, y: number): void {
    this.combo = this.clock - this.lastHitAt < COMBO_MS ? this.combo + 1 : 1
    this.lastHitAt = this.clock
    this.bestCombo = Math.max(this.bestCombo, this.combo)
    this.hits++
    const damage = this.combo >= 6 ? 7 : this.combo >= 3 ? 6 : 5
    const points = 10 + Math.min(this.combo - 1, 10) * 2
    this.score += points
    this.damage(damage * this.tuning.damage)
    this.knock(zone, 0.02)
    this.fx.sounds.hit(this.combo)
    this.fx.shake(4, 120)
    this.popup(`+${points}`, x, y - this.size * 0.08, '#FFFFFF', 1)
    this.burst(x, y, 6, 3, '#FFD23F')
    this.puff(x, y, 3)
    if (this.combo >= 3) this.popup(t('combo', { n: this.combo }), this.width / 2, this.height * 0.84, '#FFD23F', 1.1)
    if (this.combo >= 3 && this.combo % POWER_EVERY !== 0) this.fx.sounds.combo(Math.min(this.combo - 1, 5))

    if (this.hp > 0) {
      if (this.combo % POWER_EVERY === 0) {
        this.powerReady = true
        this.powerAt = this.clock
        this.fx.sounds.powerReady()
        this.showBanner('banner.power', '#FFD23F')
      }
      // The robot moves its guard to where it was just hit
      if (zone === this.lastZone || this.level > 0) {
        this.nextGuardAt = Math.min(this.nextGuardAt, this.clock + LEVELS[this.level].reactMs * this.tuning.reactGap)
      }
      this.lastZone = zone
    }
  }

  private powerHit(zone: number, x: number, y: number): void {
    this.powerReady = false
    this.hits++
    this.combo++
    this.lastHitAt = this.clock
    this.bestCombo = Math.max(this.bestCombo, this.combo)
    this.score += 60
    this.damage(16 * this.tuning.damage)
    this.knock(zone, 0.055)
    this.squash = 1
    this.fx.sounds.power()
    this.fx.shake(14, 320)
    this.popup('+60', x, y - this.size * 0.1, '#FFD23F', 1.4)
    this.showBanner('banner.pow', '#FFD23F')
    this.burst(x, y, 16, 6, '#FFD23F')
    this.puff(x, y, 6)
    // A power punch knocks the robot silly for a moment
    if (this.hp > 0 && (this.phase === 'idle' || this.phase === 'gloat')) this.setPhase('dazed')
  }

  private blockedPunch(zone: number): void {
    this.combo = 0
    this.happyAt = this.clock
    this.fx.sounds.blocked()
    // The glove covering that zone shakes
    const gloves = GUARD_GLOVES[this.guard]
    const zx = ZONE_X[zone]
    const zy = ZONE_Y[zone]
    const d0 = Math.hypot(gloves[0] - zx, gloves[1] - zy)
    const d1 = Math.hypot(gloves[2] - zx, gloves[3] - zy)
    this.bumpGlove = d0 < d1 ? 0 : 1
    this.bumpAt = this.clock
    this.knock(zone, 0.006)
  }

  private knock(zone: number, strength: number): void {
    // Hits on the left of the screen tip the robot to the right, and back
    this.tiltSpeed += (zone % 2 === 0 ? 1 : -1) * strength
    this.squash = Math.max(this.squash, strength * 12)
    this.hurtAt = this.clock
  }

  private damage(amount: number): void {
    this.hp = Math.max(0, this.hp - amount)
    if (this.hp > 0) return
    this.kos++
    this.score += 300
    this.powerReady = false
    this.setPhase('ko')
    this.fx.sounds.ko()
    this.fx.shake(16, 450)
    this.showBanner('banner.ko', '#FF5D8F')
    this.burst(this.ox, this.oy - this.size * 0.2, 26, 8, '#FFD23F')
    this.puff(this.ox, this.oy, 8)
    this.tiltSpeed += 0.12
  }

  // ------------------------------------------------------------- the robot

  private think(): void {
    const t = this.clock - this.phaseAt
    switch (this.phase) {
      case 'enter':
        if (t > ENTER_MS) {
          this.setPhase('idle')
          this.nextAttackAt = this.clock + 3000
        }
        break
      case 'idle':
        if (this.remainingMs <= 0) return this.timeUp()
        if (this.clock >= this.nextGuardAt) this.changeGuard()
        if (this.clock >= this.nextAttackAt) {
          this.attackSide = Math.random() < 0.5 ? -1 : 1
          this.lastBlockAt = this.lastDodgeAt = -Infinity
          this.setPhase('windup')
          this.fx.sounds.windup(this.windupMs / 1000)
        }
        break
      case 'windup':
      case 'swing':
        this.watchDefense()
        if (this.phase === 'windup' && t > this.windupMs) {
          this.setPhase('swing')
          this.fx.sounds.swing()
        } else if (this.phase === 'swing' && t > SWING_MS) {
          this.landSwing()
        }
        break
      case 'dazed':
        if (t > (this.swingResult === 'dodge' ? DODGE_DAZE_MS : BLOCK_DAZE_MS)) this.backToIdle()
        break
      case 'gloat':
        if (t > GLOAT_MS) this.backToIdle()
        break
      case 'ko':
        if (t > KO_MS) {
          if (this.level + 1 < LEVELS.length && this.remainingMs > 0) {
            this.startLevel(this.level + 1)
            this.setPhase('enter')
            this.fx.sounds.enter()
          } else {
            if (this.level + 1 >= LEVELS.length) this.finishedAt = this.elapsed
            this.setPhase('done')
            this.showBanner(this.finishedAt ? 'banner.champion' : 'banner.time', '#FFD23F')
          }
        }
        break
      case 'done':
        break
    }
    this.input.holdBase = this.phase === 'windup' || this.phase === 'swing'
  }

  private timeUp(): void {
    this.setPhase('done')
    this.fx.sounds.bell(2)
    this.showBanner('banner.time', '#FFFFFF')
  }

  private backToIdle(): void {
    this.setPhase('idle')
    const level = LEVELS[this.level]
    this.nextAttackAt = this.clock + level.attackMs * this.tuning.attackGap * (0.75 + Math.random() * 0.5)
    this.nextGuardAt = this.clock + level.guardMs * this.tuning.guardGap * 0.5
  }

  private changeGuard(): void {
    const level = LEVELS[this.level]
    let next: Guard
    if (this.lastZone >= 0 && Math.random() < 0.7) {
      // Cover the zone that was just hit
      const zone = this.lastZone
      const options = GUARDS.filter(g => (GUARD_MASK[g] & (1 << zone)) !== 0 && g !== this.guard)
      next = options[Math.floor(Math.random() * options.length)] ?? this.guard
    } else {
      do next = GUARDS[Math.floor(Math.random() * GUARDS.length)]
      while (next === this.guard)
    }
    this.lastZone = -1
    this.guard = next
    this.guardAt = this.clock
    this.nextGuardAt = this.clock + level.guardMs * this.tuning.guardGap * (0.8 + Math.random() * 0.4)
  }

  private watchDefense(): void {
    if (this.input.blocking) this.lastBlockAt = this.clock
    if (Math.abs(this.input.lean) > DODGE_LEAN) {
      this.lastDodgeAt = this.clock
      this.dodgeDir = Math.sign(this.input.lean)
    }
  }

  private landSwing(): void {
    this.swingEndAt = this.clock
    if (this.clock - this.lastDodgeAt < this.tuning.defenseMs) {
      this.swingResult = 'dodge'
      this.defended++
      this.score += 40
      this.setPhase('dazed')
      this.fx.sounds.dodge()
      this.showBanner('banner.dodge', '#4FD8FF')
      this.popup('+40', this.width / 2, this.height * 0.3, '#4FD8FF', 1.2)
      this.tiltSpeed += this.attackSide * 0.04
    } else if (this.clock - this.lastBlockAt < this.tuning.defenseMs) {
      this.swingResult = 'block'
      this.defended++
      this.score += 25
      this.setPhase('dazed')
      this.fx.sounds.block()
      this.fx.shake(6, 160)
      this.showBanner('banner.block', '#7CFF8A')
      this.popup('+25', this.width / 2, this.height * 0.3, '#7CFF8A', 1.2)
      this.burst(this.width / 2, this.height * 0.38, 12, 5, '#FFFFFF')
      this.tiltSpeed -= this.attackSide * 0.03
    } else {
      this.swingResult = 'hit'
      this.hitsTaken++
      if (this.tuning.swingBreaksCombo) this.combo = 0
      this.ouchAt = this.clock
      this.happyAt = this.clock
      this.setPhase('gloat')
      this.fx.sounds.bonk()
      this.fx.shake(18, 380)
      this.puff(this.width / 2, this.height * 0.45, 7)
      this.burst(this.width / 2, this.height * 0.45, 10, 6, '#FFFFFF')
    }
  }

  private moveRobot(f: number): void {
    // Soft spring back to upright
    this.tiltSpeed += (-0.02 * this.tilt - 0.07 * this.tiltSpeed) * f
    this.tilt += this.tiltSpeed * f
    if (this.phase === 'ko') this.tilt = Math.max(-1.6, Math.min(1.6, this.tilt))
    this.squash *= Math.pow(0.86, f)
  }

  // ------------------------------------------------------------- effects

  private showBanner(key: BannerKey, color: string): void {
    this.banner.key = key
    this.banner.color = color
    this.banner.at = this.clock
  }

  private popup(text: string, x: number, y: number, color: string, size: number): void {
    const p = this.popups.find(q => !q.active) ?? this.popups[0]
    p.active = true
    p.text = text
    p.x = x
    p.y = y
    p.at = this.clock
    p.color = color
    p.size = size
  }

  private spawn(kind: Particle['kind'], x: number, y: number, speed: number, size: number, color: string, decay: number): Particle | undefined {
    const p = this.particles.find(q => !q.active)
    if (!p) return undefined
    const a = Math.random() * Math.PI * 2
    const v = speed * (0.5 + Math.random() * 0.7)
    p.active = true
    p.kind = kind
    p.x = x
    p.y = y
    p.vx = Math.cos(a) * v
    p.vy = Math.sin(a) * v - speed * 0.3
    p.life = 1
    p.decay = decay
    p.size = size * (0.7 + Math.random() * 0.6)
    p.rot = Math.random() * Math.PI * 2
    p.spin = (Math.random() - 0.5) * 0.3
    p.color = color
    return p
  }

  private burst(x: number, y: number, count: number, speed: number, color: string): void {
    const unit = this.height / 800
    count = particles(count)
    for (let i = 0; i < count; i++) this.spawn('star', x, y, speed * unit * 1.6, 34 * unit, color, 0.025)
    for (let i = 0; i < count; i++) this.spawn('spark', x, y, speed * unit * 2.4, 10 * unit, color, 0.05)
  }

  private puff(x: number, y: number, count: number): void {
    const unit = this.height / 800
    count = particles(count)
    for (let i = 0; i < count; i++) {
      const p = this.spawn('puff', x, y, 4 * unit, 34 * unit, '#FFFFFF', 0.04)
      if (p) {
        // Start spread out, so the puffs read as a cloud and not one disc
        p.x += p.vx * 5
        p.y += p.vy * 5
      }
    }
  }

  private moveEffects(f: number): void {
    const gravity = 0.25 * (this.height / 800)
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      if (p.kind === 'puff') {
        p.vx *= Math.pow(0.9, f)
        p.vy *= Math.pow(0.9, f)
      } else {
        p.vy += gravity * f
      }
      p.rot += p.spin * f
      p.life -= p.decay * f
      if (p.life <= 0) p.active = false
    }
    for (const p of this.popups) {
      if (p.active && this.clock - p.at > 900) p.active = false
    }
  }

  /** Points for the round: hits, defenses and knockouts; a fast champion gets time back as points. */
  finalScore(): number {
    return this.score + (this.finishedAt ? Math.round((ROUND_MS - this.finishedAt) / 100) : 0)
  }
}
