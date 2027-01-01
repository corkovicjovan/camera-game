import { atLevel, type Level } from '../../game/level'
import { LEVELS, type Tuning } from './levels'
import type { PoseInput } from './PoseInput'
import type { TextKey } from './text'
import {
  BAR_BOTTOM, BAR_DEPTH, COIN_Y, DRAW_DISTANCE, DUCK_HEIGHT, HURDLE_DEPTH, HURDLE_HEIGHT, LANE_X,
  POWER_SECONDS, RAMP_LENGTH, RUNNER_HEIGHT, TRAIN_HEIGHT, TRAIN_SKINS, TRAIN_WIDTH,
  type ObjectKind, type PowerKind, type WorldObject
} from './types'

const GRAVITY = 26                // m/s²
const JUMP_APEX = 1.7             // m, clears a hurdle with room to spare
const SNEAKER_APEX = 4.2          // m, high enough to land on a train roof
const FAST_FALL = 16              // m/s down when ducking in the air
const JUMP_BUFFER = 0.25          // s a jump waits for the ground
const LANE_OMEGA = 20             // rad/s of the critically damped lane spring
const ROLL_SECONDS = 0.8          // long enough to cover pose lag for a quick squat
const STUMBLE_SLOW = 0.55         // speed factor right after a stumble
const SLOW_RECOVERY = 0.45        // per second
const CHASE_SECONDS = 4
const INVINCIBLE_SECONDS = 1.6
const END_SECONDS = 1.1           // the puppy catches up before the panel shows
const MAX_HEARTS = 3
const COIN_POINTS = 10
const MULTIPLIER_EVERY = 400      // m per extra multiplier step
const MAX_MULTIPLIER = 5
const MAGNET_RANGE = 20           // m ahead
const HINT_SECONDS = 1.4
const HINTS_PER_KIND = 3
const POOL_SIZE = 220

/** Half sizes of the runner's box. */
const RUNNER_HALF_WIDTH = 0.3
const RUNNER_HALF_DEPTH = 0.35
const LANE_HALF = TRAIN_WIDTH / 2

const POWER_KINDS: PowerKind[] = ['magnet', 'double', 'sneakers', 'shield']
/** Keys of the hints in text.ts. */
const POWER_HINTS: Record<PowerKind, TextKey> = {
  magnet: 'power.magnet',
  double: 'power.double',
  sneakers: 'power.sneakers',
  shield: 'power.shield'
}

/** What happened during one update; reused every frame. */
export class WorldEvents {
  coins = 0
  jumped = false
  landed = false
  rolled = false
  laneChanged = false
  bumped = false
  crashed = false
  shieldSaved = false
  powerUp: PowerKind | null = null
  powerEnded: PowerKind | null = null
  /** Flat x, y, z triples (runner space) where something burst. */
  readonly poofs: number[] = []
  readonly sparkles: number[] = []

  clear(): void {
    this.coins = 0
    this.jumped = this.landed = this.rolled = this.laneChanged = false
    this.bumped = this.crashed = this.shieldSaved = false
    this.powerUp = this.powerEnded = null
    this.poofs.length = 0
    this.sparkles.length = 0
  }
}

function newObject(): WorldObject {
  return {
    kind: 'coin', lane: 1, s: 0, length: 0, y: 0, ramp: false, skin: 0, power: 'magnet',
    active: false, hinted: false, cleared: false, pulled: false, px: 0, py: 0, pz: 0
  }
}

const random = Math.random
function randomLane(): number {
  return Math.floor(random() * 3)
}

/**
 * The runner world in meters: the runner, the objects on the track, physics, collisions,
 * score and the patterns that place obstacles and coins.
 */
export class RunnerWorld {
  readonly objects: WorldObject[] = Array.from({ length: POOL_SIZE }, newObject)
  readonly events = new WorldEvents()

  // Runner
  x = 0
  vx = 0
  lane = 1
  y = 0
  vy = 0
  grounded = true
  groundY = 0
  rollTimer = 0
  /** 1 right after landing, fades to 0; drives the squash and the camera dip. */
  landTimer = 0
  stumbleTimer = 0
  invincible = 0
  ducking = false

  /** The numbers of the age preset, see levels.ts; set in reset(). */
  tuning: Tuning = atLevel(LEVELS, 1)

  // Run
  running = false
  time = 0
  distance = 0
  speed = this.tuning.baseSpeed
  score = 0
  coins = 0
  hearts = MAX_HEARTS
  chaseTimer = 0
  readonly powers: Record<PowerKind, number> = { magnet: 0, double: 0, sneakers: 0, shield: 0 }
  ending = false
  /** The runner reached the finish distance of the level (Little); the run is over. */
  madeIt = false
  /** 1 while running, eases to 0 while the camera cannot see the player (set by the mode). */
  pace = 1
  endTimer = 0
  /** Key of the help text shown now (text.ts), or '' for none. */
  hint: TextKey | '' = ''
  hintTimer = 0

  // What the runner did this run, for the missions
  hurdlesJumped = 0
  barsDucked = 0
  trainsRidden = 0
  powersGrabbed = 0

  private slow = 1
  /** The train whose roof the runner stands on, or null. */
  private roof: WorldObject | null = null
  private jumpBuffer = 0
  private wasDucking = false
  private spawnS = 0
  /** Obstacles before this track position teach the moves and never cost a heart. */
  private practiceUntil = 0
  private nextPowerAt = 0
  private patternCount = 0
  private readonly hintCounts: Record<string, number> = {}

  /** A new run at the age preset `level`. */
  reset(level: Level): void {
    this.tuning = atLevel(LEVELS, level)
    for (const obj of this.objects) obj.active = false
    this.x = 0
    this.vx = 0
    this.lane = 1
    this.y = this.vy = 0
    this.grounded = true
    this.groundY = 0
    this.rollTimer = this.landTimer = this.stumbleTimer = this.invincible = 0
    this.ducking = false
    this.running = false
    this.time = 0
    this.distance = 0
    this.speed = this.tuning.baseSpeed
    this.score = 0
    this.coins = 0
    this.hearts = MAX_HEARTS
    this.chaseTimer = 0
    for (const kind of POWER_KINDS) this.powers[kind] = 0
    this.ending = false
    this.madeIt = false
    this.pace = 1
    this.endTimer = 0
    this.hint = ''
    this.hintTimer = 0
    this.hurdlesJumped = this.barsDucked = this.trainsRidden = this.powersGrabbed = 0
    this.roof = null
    this.slow = 1
    this.jumpBuffer = 0
    this.wasDucking = false
    this.spawnS = 30
    this.practiceUntil = 0
    this.nextPowerAt = 180
    this.patternCount = 0
    for (const key in this.hintCounts) delete this.hintCounts[key]
    this.events.clear()
    this.spawnAhead()
  }

  get multiplier(): number {
    const base = Math.min(MAX_MULTIPLIER, 1 + Math.floor(this.distance / MULTIPLIER_EVERY))
    return this.powers.double > 0 ? base * 2 : base
  }

  /** Removes obstacles that start in the next `meters`, so a player who comes back is not hit at once. */
  clearAhead(meters: number): void {
    for (const obj of this.objects) {
      if (!obj.active || obj.kind === 'coin' || obj.kind === 'power') continue
      const z = obj.s - this.distance - (obj.ramp ? RAMP_LENGTH : 0)
      if (z > RUNNER_HALF_DEPTH && z < meters) obj.active = false
    }
    this.hintTimer = 0
  }

  /** True when the round is over and the result should show. */
  get finished(): boolean {
    return this.madeIt || (this.ending && this.endTimer >= END_SECONDS)
  }

  /** Before the round starts: the runner follows the body between lanes, but does not run. */
  idle(deltaMs: number, input: PoseInput): void {
    this.lane = input.lane
    input.jumpQueued = false
    this.ducking = input.ducking
    this.springLane(Math.min(deltaMs, 50) / 1000)
  }

  update(deltaMs: number, input: PoseInput): WorldEvents {
    const events = this.events
    events.clear()
    const t = deltaMs / 1000
    this.running = true

    if (this.ending) {
      this.endTimer += t
      this.speed *= Math.exp(-4 * t)
      this.distance += this.speed * t
      this.springLane(t)
      this.updateVertical(t)
      return events
    }

    this.time += t
    this.slow = Math.min(1, this.slow + SLOW_RECOVERY * t)
    const { baseSpeed, maxSpeed, speedRamp, finishMeters } = this.tuning
    this.speed = Math.min(maxSpeed, baseSpeed + this.distance * speedRamp) * this.slow
    const ds = this.speed * t
    this.distance += ds
    this.score += ds * this.multiplier
    if (finishMeters > 0 && this.distance >= finishMeters) this.madeIt = true

    if (input.resumed) {
      input.resumed = false
      if (!this.laneBlocked(input.lane)) this.lane = input.lane
      this.wasDucking = input.ducking
    }
    // Lane: one step at a time toward the body's lane, unless a train blocks it
    if (input.lane !== this.lane) {
      const next = this.lane + Math.sign(input.lane - this.lane)
      if (!this.laneBlocked(next)) {
        this.lane = next
        events.laneChanged = true
      }
    }
    this.springLane(t)

    // Jump, with a short buffer so a jump made just before landing still counts
    if (input.jumpQueued) {
      input.jumpQueued = false
      this.jumpBuffer = JUMP_BUFFER
    }
    this.jumpBuffer -= t
    if (this.jumpBuffer > 0 && this.grounded) {
      const apex = this.powers.sneakers > 0 ? SNEAKER_APEX : JUMP_APEX
      this.vy = Math.sqrt(2 * GRAVITY * apex)
      this.grounded = false
      this.jumpBuffer = 0
      this.rollTimer = 0
      events.jumped = true
    }

    // Duck: a short roll on the ground, a fast fall in the air
    if (input.ducking && !this.wasDucking) {
      this.rollTimer = ROLL_SECONDS
      events.rolled = true
    }
    this.wasDucking = input.ducking
    if (input.ducking && !this.grounded) this.vy = Math.min(this.vy, -FAST_FALL)
    this.rollTimer = Math.max(0, this.rollTimer - t)
    this.ducking = input.ducking || this.rollTimer > 0

    this.updateVertical(t)

    this.landTimer = Math.max(0, this.landTimer - t * 4)
    this.stumbleTimer = Math.max(0, this.stumbleTimer - t)
    this.invincible = Math.max(0, this.invincible - t)
    this.chaseTimer = Math.max(0, this.chaseTimer - t)
    this.hintTimer = Math.max(0, this.hintTimer - t)
    for (const kind of POWER_KINDS) {
      if (this.powers[kind] <= 0) continue
      this.powers[kind] = Math.max(0, this.powers[kind] - t)
      if (this.powers[kind] === 0) events.powerEnded = kind
    }

    this.updateObjects(t, ds)
    this.spawnAhead()
    return events
  }

  /**
   * Moves the runner toward its lane on the critically damped spring, by the exact solution
   * x = target + (a + c·t)·e^(-ω·t), which is stable at any step length. An Euler step of this
   * stiff spring grows without end when steps are longer than 41 ms (under 24 frames a second,
   * a hot laptop), and the camera that follows x then shows only the sky.
   */
  private springLane(t: number): void {
    const target = LANE_X[this.lane]
    const w = LANE_OMEGA
    const a = this.x - target
    const c = this.vx + w * a
    const decay = Math.exp(-w * t)
    this.x = target + (a + c * t) * decay
    this.vx = (c - w * (a + c * t)) * decay
  }

  private updateVertical(t: number): void {
    const events = this.events
    this.groundY = this.supportHeight()
    if (this.grounded) {
      if (this.groundY > this.y) {
        this.y = this.groundY           // up a ramp
      } else if (this.groundY < this.y - 0.05) {
        this.grounded = false           // ran off the end of a train
        this.vy = 0
      }
    }
    if (!this.grounded) {
      this.vy -= GRAVITY * t
      this.y += this.vy * t
      if (this.y <= this.groundY) {
        if (this.vy < -5) {
          this.landTimer = 1
          events.landed = true
        }
        this.y = this.groundY
        this.vy = 0
        this.grounded = true
      }
    }
    const roof = this.roof
    if (roof && this.grounded && !roof.cleared && this.y >= TRAIN_HEIGHT - 0.01) {
      roof.cleared = true
      this.trainsRidden++
    }
  }

  /** Height of whatever the runner stands on: ground, a ramp, or a train roof. */
  private supportHeight(): number {
    let height = 0
    this.roof = null
    for (const obj of this.objects) {
      if (!obj.active || obj.kind !== 'train') continue
      if (Math.abs(this.x - LANE_X[obj.lane]) > LANE_HALF + 0.1) continue
      const z0 = obj.s - this.distance
      if (z0 <= 0 && z0 + obj.length >= 0 && this.y >= TRAIN_HEIGHT - 0.6) {
        height = Math.max(height, TRAIN_HEIGHT)
        this.roof = obj
      } else if (obj.ramp && z0 > 0 && z0 - RAMP_LENGTH <= 0) {
        height = Math.max(height, TRAIN_HEIGHT * (RAMP_LENGTH - z0) / RAMP_LENGTH)
      }
    }
    return height
  }

  /** A train beside the runner in that lane, and the runner too low to stand on it. */
  private laneBlocked(lane: number): boolean {
    if (this.y >= TRAIN_HEIGHT - 0.6) return false
    for (const obj of this.objects) {
      if (!obj.active || obj.kind !== 'train' || obj.lane !== lane) continue
      const z0 = obj.s - this.distance
      if (z0 < 1.2 && z0 + obj.length > -RUNNER_HALF_DEPTH) return true
    }
    return false
  }

  private updateObjects(t: number, ds: number): void {
    const events = this.events
    const height = this.ducking ? DUCK_HEIGHT : RUNNER_HEIGHT
    const magnet = this.powers.magnet > 0

    for (const obj of this.objects) {
      if (!obj.active) continue
      const z0 = obj.s - this.distance
      const laneX = LANE_X[obj.lane]

      if (obj.kind === 'coin' || obj.kind === 'power') {
        if (obj.pulled) {
          const k = Math.min(1, 12 * t)
          obj.px += (this.x - obj.px) * k
          obj.py += (this.y + 1 - obj.py) * k
          obj.pz += (0 - obj.pz) * k - ds * 0.2
          if (Math.abs(obj.pz) < 0.6 && Math.abs(obj.px - this.x) < 0.6) this.collect(obj, obj.px, obj.py, obj.pz)
          continue
        }
        if (z0 < -3) {
          obj.active = false
          continue
        }
        if (magnet && obj.kind === 'coin' && z0 < MAGNET_RANGE && z0 > -1) {
          obj.pulled = true
          obj.px = laneX
          obj.py = obj.y
          obj.pz = z0
          continue
        }
        if (Math.abs(laneX - this.x) < 1.1 && Math.abs(z0) < 0.8 &&
            obj.y > this.y - 0.4 && obj.y < this.y + height + 0.5) {
          this.collect(obj, laneX, obj.y, z0)
        }
        continue
      }

      const length = obj.kind === 'train' ? obj.length : obj.kind === 'hurdle' ? HURDLE_DEPTH : BAR_DEPTH
      if (z0 + length < -8) {
        obj.active = false
        continue
      }
      this.maybeHint(obj, z0)
      if (z0 > RUNNER_HALF_DEPTH || z0 + length < -RUNNER_HALF_DEPTH) continue
      if (Math.abs(this.x - laneX) > LANE_HALF + RUNNER_HALF_WIDTH) continue

      if (obj.kind === 'hurdle') {
        // Forgiving: the feet only need to clear most of the hurdle
        if (this.y < HURDLE_HEIGHT - 0.3) this.crash(obj, laneX, 0.5, z0)
        else if (!obj.cleared && this.y < TRAIN_HEIGHT - 0.6) {
          obj.cleared = true
          this.hurdlesJumped++
        }
      } else if (obj.kind === 'bar') {
        if (this.y + height > BAR_BOTTOM + 0.1) this.crash(obj, laneX, BAR_BOTTOM + 0.5, z0)
        else if (!obj.cleared) {
          obj.cleared = true
          this.barsDucked++
        }
      } else if (this.y < TRAIN_HEIGHT - 0.6) {
        if (z0 + ds >= RUNNER_HALF_DEPTH - 0.01) {
          this.crash(obj, laneX, 1.5, z0)    // ran into the front
        } else {
          // Brushed the side while changing lanes: bounce back, no harm
          this.lane = Math.max(0, Math.min(2, obj.lane + (this.x < laneX ? -1 : 1)))
          this.vx *= -0.3
          events.bumped = true
        }
      }
    }
  }

  private collect(obj: WorldObject, x: number, y: number, z: number): void {
    obj.active = false
    const events = this.events
    events.sparkles.push(x, y, z)
    if (obj.kind === 'power') {
      this.powersGrabbed++
      this.powers[obj.power] = POWER_SECONDS[obj.power]
      events.powerUp = obj.power
      this.hint = POWER_HINTS[obj.power]
      this.hintTimer = HINT_SECONDS
      return
    }
    this.coins++
    this.score += COIN_POINTS * this.multiplier
    events.coins++
  }

  private crash(obj: WorldObject, x: number, y: number, z: number): void {
    // A hurdle or bar the runner hit does not count for a mission, also when it is passed later
    obj.cleared = true
    if (this.invincible > 0) return
    const events = this.events
    obj.active = false
    events.poofs.push(x, y, Math.max(z, 0.5))
    if (this.powers.shield > 0) {
      this.powers.shield = 0
      this.invincible = 1
      events.shieldSaved = true
      return
    }
    events.crashed = true
    this.stumbleTimer = 0.6
    this.invincible = INVINCIBLE_SECONDS
    this.slow = STUMBLE_SLOW
    this.chaseTimer = CHASE_SECONDS
    if (obj.s < this.practiceUntil || !this.tuning.loseHearts) return
    this.hearts--
    if (this.hearts <= 0) {
      this.ending = true
      this.endTimer = 0
    }
  }

  /** Short "Jump!" / "Duck!" / "Move!" help for the first obstacles of each kind in the runner's lane. */
  private maybeHint(obj: WorldObject, z0: number): void {
    if (obj.hinted || obj.lane !== this.lane || z0 < 0 || z0 > this.speed * 1.6) return
    obj.hinted = true
    if (this.y >= TRAIN_HEIGHT - 0.6) return
    const text: TextKey = obj.kind === 'hurdle' ? 'hint.jump' : obj.kind === 'bar' ? 'hint.duck' : obj.ramp ? 'hint.runUp' : 'hint.move'
    const count = this.hintCounts[text] ?? 0
    if (count >= HINTS_PER_KIND) return
    this.hintCounts[text] = count + 1
    this.hint = text
    this.hintTimer = HINT_SECONDS
  }

  // ------------------------------------------------------------------ patterns

  /** Places patterns until the track is filled a bit past the draw distance. */
  private spawnAhead(): void {
    while (this.spawnS < this.distance + DRAW_DISTANCE + 8) {
      const length = this.spawnPattern(this.spawnS)
      // Free run between patterns: a fair reaction time at the current speed
      this.spawnS += length + this.speed * this.tuning.gapSeconds + 6
      this.patternCount++
      if (this.patternCount === 3) this.practiceUntil = this.spawnS
    }
  }

  private spawnPattern(s: number): number {
    // The first three teach the moves, in the middle lane where the player starts
    if (this.patternCount === 0) return this.patHurdle(s, 0, 1)
    if (this.patternCount === 1) return this.tuning.bars ? this.patBar(s, 0, 1) : this.patCoins(s)
    if (this.patternCount === 2) return this.patTrain(s, 0, 1)
    if (s >= this.nextPowerAt) {
      this.nextPowerAt = s + 260 + random() * 160
      return this.patPower(s)
    }
    const d = Math.min(this.tuning.maxStage, this.distance < 250 ? 0 : this.distance < 700 ? 1 : this.distance < 1400 ? 2 : 3)
    const weights = d === 0 ? [2, 3, 3, 2, 1, 0, 0] : d === 1 ? [1, 3, 3, 3, 2, 0, 0] : [1, 2, 2, 3, 2, 2, 2]
    if (!this.tuning.bars) weights[2] = 0
    let pick = random() * weights.reduce((a, b) => a + b, 0)
    let index = 0
    while (pick >= weights[index]) pick -= weights[index++]
    switch (index) {
      case 0: return this.patCoins(s)
      case 1: return this.patHurdle(s, d, randomLane())
      case 2: return this.patBar(s, d, randomLane())
      case 3: return this.patTrain(s, d, randomLane())
      case 4: return this.patRamp(s, d)
      case 5: return this.patWall(s)
      default: return this.patMixed(s)
    }
  }

  private patCoins(s: number): number {
    this.coinLine(randomLane(), s, 8, 3, COIN_Y)
    return 22
  }

  private patHurdle(s: number, d: number, lane: number): number {
    this.coinLine(lane, s, 3, 2.5, COIN_Y)
    this.place('hurdle', lane, s + 10)
    this.coinArc(lane, s + 10)
    if (d >= 1 && random() < 0.6) {
      const other = (lane + 1 + Math.floor(random() * 2)) % 3
      this.place('hurdle', other, s + 10)
    }
    return 16
  }

  private patBar(s: number, d: number, lane: number): number {
    this.place('bar', lane, s + 10)
    this.coinLine(lane, s + 7, 3, 2.5, 0.5)
    if (d >= 1 && random() < 0.6) {
      const other = (lane + 1 + Math.floor(random() * 2)) % 3
      this.place('bar', other, s + 10)
    }
    return 16
  }

  private patTrain(s: number, d: number, lane: number): number {
    const length = 18 + random() * (10 + d * 8)
    this.place('train', lane, s, length)
    let end = s + length
    // One lane always stays free. With two trains it is the middle one, so the
    // player never has to cross a train to reach it.
    const two = d >= 1 && lane !== 1 && random() < 0.6
    const free = two ? 1 : (lane + 1 + Math.floor(random() * 2)) % 3
    this.coinLine(free, s + 2, Math.floor(length / 3), 3, COIN_Y)
    if (two) {
      const start = s + random() * 8
      const length2 = 16 + random() * 16
      this.place('train', 2 - lane, start, length2)
      end = Math.max(end, start + length2)
    }
    return end - s
  }

  private patRamp(s: number, d: number): number {
    const lane = randomLane()
    const length = 26 + random() * 14
    const front = s + RAMP_LENGTH
    this.place('train', lane, front, length).ramp = true
    // Coins up the ramp and along the roof
    for (let i = 0; i < 4; i++) {
      const along = 1.5 + i * 2.2
      this.coin(lane, s + along, COIN_Y + TRAIN_HEIGHT * along / RAMP_LENGTH)
    }
    this.coinLine(lane, front + 2, Math.floor(length / 3), 3, TRAIN_HEIGHT + COIN_Y)
    if (d >= 2 && random() < 0.5) {
      const other = lane === 1 ? (random() < 0.5 ? 0 : 2) : 1
      this.place('train', other, front + 6, length)
      this.coinLine(other, front + 10, Math.floor(length / 4), 3, TRAIN_HEIGHT + COIN_Y)
    }
    return RAMP_LENGTH + length
  }

  private patWall(s: number): number {
    const kind = !this.tuning.bars || random() < 0.5 ? 'hurdle' : 'bar'
    for (let lane = 0; lane < 3; lane++) this.place(kind, lane, s + 8)
    if (kind === 'hurdle') this.coinArc(1, s + 8)
    else this.coinLine(1, s + 5, 3, 2.5, 0.5)
    return 12
  }

  private patMixed(s: number): number {
    const first = randomLane()
    const second = (first + 1 + Math.floor(random() * 2)) % 3
    const third = 3 - first - second
    this.place('hurdle', first, s + 8)
    this.coinArc(first, s + 8)
    this.place('bar', second, s + 8)
    this.place('train', third, s + 4, 22)
    return 26
  }

  private patPower(s: number): number {
    const lane = randomLane()
    this.coinLine(lane, s, 3, 3, COIN_Y)
    const roll = random()
    const kind: PowerKind = roll < 0.3 ? 'magnet' : roll < 0.55 ? 'double' : roll < 0.8 ? 'sneakers' : 'shield'
    const obj = this.place('power', lane, s + 12)
    obj.power = kind
    obj.y = 1.2
    this.coinLine(lane, s + 15, 3, 3, COIN_Y)
    return 24
  }

  private coinLine(lane: number, s: number, count: number, spacing: number, y: number): void {
    for (let i = 0; i < count; i++) this.coin(lane, s + i * spacing, y)
  }

  /** Five coins in a jump arc over a hurdle at s. */
  private coinArc(lane: number, s: number): void {
    for (let i = -2; i <= 2; i++) {
      const u = i / 2.6
      this.coin(lane, s + i * 1.8, COIN_Y + 1.3 * (1 - u * u))
    }
  }

  private coin(lane: number, s: number, y: number): void {
    this.place('coin', lane, s).y = y
  }

  private place(kind: ObjectKind, lane: number, s: number, length = 0): WorldObject {
    const obj = this.objects.find(o => !o.active) ?? this.objects[0]
    obj.kind = kind
    obj.lane = lane
    obj.s = s
    obj.length = length
    obj.y = 0
    obj.ramp = false
    obj.skin = Math.floor(random() * TRAIN_SKINS)
    obj.active = true
    obj.hinted = false
    obj.cleared = false
    obj.pulled = false
    return obj
  }
}
