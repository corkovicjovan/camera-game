import type { FallingObject, GameConfig, ObjectType, Particle, PlayerState, PowerUpObject, PowerUpState, PowerUpType, ScorePopup } from './types'
import { atLevel, type Level } from '../../game/level'
import { FRAME_MS } from '../../game/types'
import { particles } from '../../game/access'
import { aimHitPoints, easeHitPoints, newHitPoints } from '../../game/hitPoints'
import { angleDiff, clamp, segmentDistanceSq } from '../../game/math'
import { LM, MIN_HAND_VISIBILITY, MIN_VISIBILITY, type TrackedPerson } from '../../pose/PoseDetector'
import type { DisplayMode } from '../../renderer/player'
import { LEVELS, type Tuning } from './levels'

/** Length of a Star Rush round. */
export const RUSH_MS = 90_000
/**
 * The catch zone, in torso lengths (shoulder to hip) below the top of the head: from the
 * forehead down to the hips. A body size, not pixels, so it is the same share of the body
 * on a phone and on a TV, and for a small kid and a grown-up.
 */
export const CATCH_ZONE_TOP = 0.08
export const CATCH_ZONE_BOTTOM = 1.5
/** Torso length when the pose does not give a usable one (0-1 of the view height). */
const DEFAULT_TORSO = 0.25
const MIN_TORSO = 0.08
const MAX_TORSO = 0.5
/** Keep the old 720p pace on every screen, including the random extra speed. */
const REFERENCE_HEIGHT = 720
/** No invisible catches or sweeping hits across a gap in the camera stream. */
const LOST_MS = 350

/** A star takes about 11% of the screen height; keep six lanes on narrow phones. */
function objectSize(width: number, height: number): number {
  return Math.min(height * 0.11, width / 6)
}

export const POWER_UP_DURATIONS: Record<PowerUpType, number> = {
  magnet: 8000,
  shield: Infinity, // Single use
  slowmo: 5000,
  double: 10000
}

export interface UpdateResult {
  caught: FallingObject[]
  missed: FallingObject[]
  /** The multiple of 10 the score just reached or passed (a milestone and a level up); 0 when none. */
  milestone: number
  powerUpCollected: PowerUpObject | null
  shieldBlocked: boolean
  /** True when a timed round has run out. */
  ended: boolean
}

export class GameState {
  score: number = 0
  combo: number = 0
  maxCombo: number = 0
  level: number = 1
  /** Game time of this round, ms. */
  elapsed: number = 0
  player: PlayerState = {
    x: 0.5,
    leftEdge: 0.4,
    rightEdge: 0.6,
    width: 0.2,
    headY: 0.4,
    torso: DEFAULT_TORSO
  }
  readonly points = newHitPoints()
  private seenAt = -Infinity
  objects: FallingObject[] = []
  powerUpObjects: PowerUpObject[] = []
  particles: Particle[] = []
  scorePopups: ScorePopup[] = []
  config: GameConfig
  activePowerUp: PowerUpState = { type: null, endTime: 0, active: false }
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)

  private nextObjectId: number = 0
  private lastSpawnTime: number = 0
  private lastPowerUpSpawnTime: number = 0
  /** Multiples of LEVEL_UP_SCORE the score has reached. */
  private tensReached: number = 0
  private readonly LEVEL_UP_SCORE = 10 // Level up and milestone every 10 points

  // Object pooling constants
  private readonly MAX_PARTICLES = 50
  private readonly MAX_OBJECTS = 20
  private readonly MAX_POWERUPS = 3

  // Power-up spawn config
  private readonly POWERUP_CHANCE = 0.05 // 5% chance per spawn
  private readonly POWERUP_GUARANTEE_INTERVAL = 30000 // Guaranteed every 30 seconds

  /**
   * `roundMs`: length of a timed round; null for the endless game, which the player leaves
   * with the back button.
   */
  constructor(canvasWidth: number, canvasHeight: number, readonly roundMs: number | null = null) {
    this.config = {
      spawnInterval: this.tuning.spawnMs,
      fallSpeed: this.tuning.fallSpeed,
      objectSize: objectSize(canvasWidth, canvasHeight),
      goodObjectChance: this.tuning.goodChance,
      canvasWidth,
      canvasHeight
    }
  }

  /** Ms left in a timed round; Infinity for the endless game. */
  get timeLeft(): number {
    return this.roundMs === null ? Infinity : Math.max(0, this.roundMs - this.elapsed)
  }

  updateDimensions(width: number, height: number): void {
    const size = objectSize(width, height)
    const old = this.config
    if (old.canvasWidth && old.canvasHeight) {
      for (const obj of [...this.objects, ...this.powerUpObjects]) {
        obj.x *= width / old.canvasWidth
        obj.y *= height / old.canvasHeight
        obj.size *= size / old.objectSize
      }
    }
    Object.assign(this.config, { canvasWidth: width, canvasHeight: height, objectSize: size })
    for (const pt of this.points) pt.visible = pt.targetVisible = false
  }

  /** The layer is drawn at screen height, shifted so the body centre lands at x (also seated). */
  setPose(person: TrackedPerson, x: number, aspect: number, now: number, look: DisplayMode = 'camera'): void {
    const { bounds, landmarks: lm } = person
    const { canvasWidth, canvasHeight } = this.config
    const width = aspect * canvasHeight
    const left = x * canvasWidth - bounds.centerX * width
    const torso = (lm[LM.leftHip].y + lm[LM.rightHip].y - lm[LM.leftShoulder].y - lm[LM.rightShoulder].y) / 2
    if (now - this.seenAt >= LOST_MS) {
      for (const pt of this.points) pt.visible = false
    }
    this.setPlayerPosition(x, (left + bounds.leftEdge * width) / canvasWidth,
      (left + bounds.rightEdge * width) / canvasWidth, bounds.headY, torso, now)
    // Extra hand reach on Easy must not enlarge the head hit by a cloud.
    const radius = this.tuning.handRadius * canvasHeight
    aimHitPoints(this.points, person, { x: left, y: 0, width, height: canvasHeight }, radius,
      { lift: 0, size: 0.045 / this.tuning.handRadius })
    if (look === 'avatar') this.aimRobotHands(person, left, width, canvasHeight)
  }

  /** The open robot hand extends 0.78 torsos from the wrist (robot/rig.json:
   * 137 × (1 - .161) × .85 / (206 × (.88 - .27))). Centre the ring on the palm.
   * As in renderer/avatar, use the forearm when no fingertips are tracked. */
  private aimRobotHands({ landmarks: lm }: TrackedPerson, left: number, width: number, height: number): void {
    const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder]
    const lh = lm[LM.leftHip], rh = lm[LM.rightHip]
    const torso = Math.min(lh.visibility, rh.visibility) >= MIN_VISIBILITY
      ? Math.hypot((lh.x + rh.x - ls.x - rs.x) * width, (lh.y + rh.y - ls.y - rs.y) * height) / 2
      : Math.hypot((rs.x - ls.x) * width, (rs.y - ls.y) * height) * 1.35
    const palm = torso * 0.39
    for (let i = 0; i < 2; i++) {
      const pt = this.points[i]
      const wrist = lm[i ? LM.rightWrist : LM.leftWrist]
      const elbow = lm[i ? LM.rightElbow : LM.leftElbow]
      if (Math.min(wrist.visibility, elbow.visibility) < MIN_HAND_VISIBILITY) continue
      let angle = Math.atan2((wrist.y - elbow.y) * height, (wrist.x - elbow.x) * width)
      const index = lm[i ? LM.rightIndex : LM.leftIndex]
      const pinky = lm[17 + i]
      if (Math.min(index.visibility, pinky.visibility) >= MIN_HAND_VISIBILITY) {
        const fingers = Math.atan2((index.y + pinky.y - 2 * wrist.y) * height, (index.x + pinky.x - 2 * wrist.x) * width)
        angle += clamp(angleDiff(fingers, angle), -1.2, 1.2)
      }
      pt.targetVisible = true
      pt.targetX = left + wrist.x * width + palm * Math.cos(angle)
      pt.targetY = wrist.y * height + palm * Math.sin(angle)
      pt.radius = Math.max(palm, pt.radius)
    }
  }

  /** Values are 0-1 of the view. Omit the timestamp for a stationary simulator target. */
  setPlayerPosition(x: number, leftEdge: number, rightEdge: number, headY: number, torso: number, now = Infinity): void {
    this.seenAt = now
    this.player.x = x
    this.player.leftEdge = leftEdge
    this.player.rightEdge = rightEdge
    this.player.width = rightEdge - leftEdge
    this.player.headY = headY
    this.player.torso = Number.isFinite(torso) ? Math.max(MIN_TORSO, Math.min(MAX_TORSO, torso)) : DEFAULT_TORSO
  }

  /** Good things can touch either hand. Hazards never hit a hand or spend its shield. */
  private touches(obj: FallingObject): boolean {
    const { canvasWidth, canvasHeight } = this.config
    const { headY, torso, leftEdge, rightEdge } = this.player
    for (let i = obj.isGood ? 0 : 2; i < this.points.length; i++) {
      const pt = this.points[i]
      if (!pt.visible) continue
      const reach = pt.radius + obj.size / 2
      if (segmentDistanceSq(obj.x, obj.y, pt.lastX, pt.lastY, pt.x, pt.y) > reach * reach) continue
      // The flash, particles and points appear at the catching hand, not the edge of the star.
      if (obj.isGood) {
        obj.x = pt.x
        obj.y = pt.y
      }
      return true
    }
    const extra = obj.isGood ? this.tuning.catchReach : 0
    return obj.y >= (headY + torso * CATCH_ZONE_TOP) * canvasHeight &&
      obj.y < (headY + torso * CATCH_ZONE_BOTTOM) * canvasHeight &&
      obj.x + obj.size / 2 > (leftEdge - extra) * canvasWidth && obj.x - obj.size / 2 < (rightEdge + extra) * canvasWidth
  }

  update(deltaTime: number, now: number): UpdateResult {
    // Tuning values below are "per 60 Hz frame"; f scales them to the real frame time
    const f = deltaTime / FRAME_MS
    const caught: FallingObject[] = []
    const missed: FallingObject[] = []
    let shieldBlocked = false
    this.elapsed += deltaTime
    const present = now - this.seenAt < LOST_MS
    easeHitPoints(this.points, deltaTime, present)

    // Spawn new objects
    if (this.elapsed - this.lastSpawnTime >= this.config.spawnInterval) {
      this.spawnObject()
      this.lastSpawnTime = this.elapsed

      // Only play time counts toward the guarantee, never the menu or a pause.
      const timeSinceLastPowerUp = this.elapsed - this.lastPowerUpSpawnTime
      if (Math.random() < this.POWERUP_CHANCE || timeSinceLastPowerUp >= this.POWERUP_GUARANTEE_INTERVAL) {
        this.spawnPowerUp()
        this.lastPowerUpSpawnTime = this.elapsed
      }
    }

    // Check power-up expiry
    if (this.activePowerUp.active && this.activePowerUp.type !== 'shield') {
      if (this.elapsed >= this.activePowerUp.endTime) {
        this.activePowerUp = { type: null, endTime: 0, active: false }
      }
    }

    // Update falling objects - use active flag for pooling
    const canvasWidth = this.config.canvasWidth
    const canvasHeight = this.config.canvasHeight
    const screenBottom = canvasHeight + this.config.objectSize

    // Apply slow-mo effect
    const speedMultiplier = this.activePowerUp.type === 'slowmo' ? 0.5 : 1
    const fallStep = speedMultiplier * f * canvasHeight / REFERENCE_HEIGHT
    const magnetPull = 1 - Math.pow(0.95, f)

    for (let i = 0; i < this.objects.length; i++) {
      const obj = this.objects[i]
      if (!obj.active) continue

      // Apply magnet effect to good objects
      if (this.activePowerUp.type === 'magnet' && obj.isGood && !obj.caught) {
        const playerPixelX = this.player.x * canvasWidth
        const dx = playerPixelX - obj.x
        obj.x += dx * magnetPull
      }

      obj.y += obj.speed * fallStep
      obj.rotation += 0.02 * f

      // Deactivate if off screen
      if (obj.y > screenBottom) {
        // Missed a good object - break combo
        if (!obj.caught && obj.isGood) {
          this.combo = 0
        }
        obj.active = false
        continue
      }

      if (!present || obj.caught || !this.touches(obj)) continue
      obj.caught = true
      if (obj.isGood) {
        const points = this.activePowerUp.type === 'double' ? 2 : 1
        this.score += points
        this.combo++
        this.maxCombo = Math.max(this.combo, this.maxCombo)
        caught.push(obj)
        this.spawnCatchParticles(obj)
        this.spawnScorePopup(obj, points)
      } else if (this.activePowerUp.type === 'shield') {
        this.activePowerUp = { type: null, endTime: 0, active: false }
        shieldBlocked = true
      } else {
        this.combo = 0
        missed.push(obj)
      }
    }

    const powerUpCollected = this.updatePowerUps(fallStep, present)
    for (const pt of this.points) {
      pt.lastX = pt.x
      pt.lastY = pt.y
    }

    // Update particles and popups
    this.updateParticles(speedMultiplier * f)
    this.updateScorePopups(f)

    // Level up and milestone at every multiple of 10. A 2x catch can jump over one (9 to 11),
    // so compare the tens, not the score itself.
    const tens = Math.floor(this.score / this.LEVEL_UP_SCORE)
    const milestone = tens > this.tensReached ? tens * this.LEVEL_UP_SCORE : 0
    while (this.tensReached < tens) {
      this.tensReached++
      this.levelUp()
    }

    const ended = this.elapsed >= (this.roundMs ?? Infinity)
    return { caught, missed, milestone, powerUpCollected, shieldBlocked, ended }
  }

  private levelUp(): void {
    this.level++
    // Increase difficulty: faster fall up to a top speed, shorter spawn interval
    const { maxFallSpeed, fallSpeedStep, minSpawnMs, spawnMsStep } = this.tuning
    this.config.fallSpeed = Math.min(maxFallSpeed, this.config.fallSpeed + fallSpeedStep)
    this.config.spawnInterval = Math.max(minSpawnMs, this.config.spawnInterval - spawnMsStep)
  }

  private spawnObject(): void {
    const isGood = Math.random() < this.config.goodObjectChance
    const goodTypes: ObjectType[] = ['star', 'heart']
    const badTypes: ObjectType[] = ['cloud', 'x']

    const type = isGood
      ? goodTypes[Math.floor(Math.random() * goodTypes.length)]
      : badTypes[Math.floor(Math.random() * badTypes.length)]

    // Spawn anywhere horizontally with some margin
    const margin = this.config.objectSize
    const x = margin + Math.random() * (this.config.canvasWidth - margin * 2)

    // Object pooling: reuse inactive object or create new if under limit
    let obj = this.objects.find(o => !o.active)
    if (obj) {
      obj.id = this.nextObjectId++
      obj.type = type
      obj.x = x
      obj.y = -this.config.objectSize
      obj.speed = this.config.fallSpeed + Math.random() * 1.5
      obj.size = this.config.objectSize * (0.8 + Math.random() * 0.4)
      obj.rotation = Math.random() * Math.PI * 2
      obj.isGood = isGood
      obj.caught = false
      obj.active = true
    } else if (this.objects.length < this.MAX_OBJECTS) {
      this.objects.push({
        id: this.nextObjectId++,
        type,
        x,
        y: -this.config.objectSize,
        speed: this.config.fallSpeed + Math.random() * 1.5,
        size: this.config.objectSize * (0.8 + Math.random() * 0.4),
        rotation: Math.random() * Math.PI * 2,
        isGood,
        caught: false,
        active: true
      })
    }
  }

  /** Feedback is tuned in pixels at 800p, independent of the falling speed. */
  private get effectScale(): number {
    return this.config.canvasHeight / 800
  }

  private spawnCatchParticles(obj: FallingObject): void {
    // Rainbow colors for high combos
    const rainbowColors = ['#FF0000', '#FF7F00', '#FFFF00', '#00FF00', '#0000FF', '#8B00FF']
    const colors = this.combo >= 5
      ? rainbowColors
      : obj.type === 'star'
        ? ['#FFD700', '#FFA500', '#FFFF00']
        : ['#FF69B4', '#FF1493', '#FFB6C1']

    // More particles for combos
    const particleCount = particles(12 + Math.min(this.combo, 10) * 2)

    for (let i = 0; i < particleCount; i++) {
      const angle = (Math.PI * 2 * i) / particleCount
      const speed = 3 + Math.random() * 3 + (this.combo * 0.3)
      const color = colors[Math.floor(Math.random() * colors.length)]
      const size = (8 + Math.random() * 8 + this.combo * 0.5) * this.effectScale

      // Object pooling: reuse inactive particle or create new if under limit
      let particle = this.particles.find(p => !p.active)
      if (particle) {
        particle.x = obj.x
        particle.y = obj.y
        particle.vx = Math.cos(angle) * speed
        particle.vy = Math.sin(angle) * speed - 2
        particle.life = 1
        particle.maxLife = 1
        particle.color = color
        particle.size = size
        particle.active = true
      } else if (this.particles.length < this.MAX_PARTICLES) {
        this.particles.push({
          x: obj.x,
          y: obj.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2,
          life: 1,
          maxLife: 1,
          color,
          size,
          active: true
        })
      }
    }
  }

  private spawnScorePopup(obj: FallingObject, points: number): void {
    // The popup shows the points the score just got; a high combo makes it rainbow colored
    this.scorePopups.push({
      x: obj.x,
      y: obj.y,
      value: points,
      rainbow: this.combo >= 5,
      life: 1,
      scale: 1
    })
  }

  private updateScorePopups(f: number): void {
    for (let i = this.scorePopups.length - 1; i >= 0; i--) {
      const popup = this.scorePopups[i]
      popup.y -= 2 * f * this.effectScale // Float upward
      popup.life -= 0.02 * f
      // Bouncy scale animation
      popup.scale = Math.max(0.6, this.effectScale) * (1 + Math.sin(popup.life * Math.PI * 3) * 0.2)

      if (popup.life <= 0) {
        this.scorePopups.splice(i, 1)
      }
    }
  }

  private updateParticles(step: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      if (!p.active) continue

      p.x += p.vx * step * this.effectScale
      p.y += p.vy * step * this.effectScale
      p.vy += 0.2 * step // gravity
      p.life -= 0.03 * step

      if (p.life <= 0) {
        p.active = false
      }
    }
  }

  private spawnPowerUp(): void {
    const powerUpTypes: PowerUpType[] = ['magnet', 'shield', 'slowmo', 'double']
    const powerUpType = powerUpTypes[Math.floor(Math.random() * powerUpTypes.length)]

    // Spawn anywhere horizontally with some margin
    const margin = this.config.objectSize
    const x = margin + Math.random() * (this.config.canvasWidth - margin * 2)

    // Object pooling: reuse inactive power-up or create new if under limit
    let obj = this.powerUpObjects.find(o => !o.active)
    if (obj) {
      obj.id = this.nextObjectId++
      obj.type = 'star' // Base type for rendering purposes
      obj.powerUpType = powerUpType
      obj.x = x
      obj.y = -this.config.objectSize
      obj.speed = this.config.fallSpeed * 0.8 // Slightly slower
      obj.size = this.config.objectSize * 1.2 // Slightly larger
      obj.rotation = 0
      obj.isGood = true
      obj.caught = false
      obj.active = true
    } else if (this.powerUpObjects.length < this.MAX_POWERUPS) {
      this.powerUpObjects.push({
        id: this.nextObjectId++,
        type: 'star',
        powerUpType,
        x,
        y: -this.config.objectSize,
        speed: this.config.fallSpeed * 0.8,
        size: this.config.objectSize * 1.2,
        rotation: 0,
        isGood: true,
        caught: false,
        active: true
      })
    }
  }

  private updatePowerUps(step: number, present: boolean): PowerUpObject | null {
    let collected: PowerUpObject | null = null
    const screenBottom = this.config.canvasHeight + this.config.objectSize

    for (let i = 0; i < this.powerUpObjects.length; i++) {
      const obj = this.powerUpObjects[i]
      if (!obj.active) continue

      obj.y += obj.speed * step
      obj.rotation += 0.03 * step

      // Deactivate if off screen
      if (obj.y > screenBottom) {
        obj.active = false
        continue
      }

      if (!present || !this.touches(obj)) continue
      obj.caught = true
      obj.active = false
      collected = obj
      this.activatePowerUp(obj.powerUpType)
      this.spawnPowerUpParticles(obj)
    }

    return collected
  }

  private activatePowerUp(type: PowerUpType): void {
    this.activePowerUp = {
      type,
      endTime: this.elapsed + POWER_UP_DURATIONS[type],
      active: true
    }
  }

  private spawnPowerUpParticles(obj: PowerUpObject): void {
    const colors = {
      magnet: ['#E53935', '#EF5350', '#FFCDD2'],
      shield: ['#1976D2', '#64B5F6', '#BBDEFB'],
      slowmo: ['#9C27B0', '#E1BEE7', '#CE93D8'],
      double: ['#FF8F00', '#FFD54F', '#FFE082']
    }
    const particleColors = colors[obj.powerUpType]

    for (let i = 0; i < 20; i++) {
      const angle = (Math.PI * 2 * i) / 20
      const speed = 4 + Math.random() * 4

      let particle = this.particles.find(p => !p.active)
      if (particle) {
        particle.x = obj.x
        particle.y = obj.y
        particle.vx = Math.cos(angle) * speed
        particle.vy = Math.sin(angle) * speed - 3
        particle.life = 1
        particle.maxLife = 1
        particle.color = particleColors[Math.floor(Math.random() * particleColors.length)]
        particle.size = (10 + Math.random() * 10) * this.effectScale
        particle.active = true
      } else if (this.particles.length < this.MAX_PARTICLES) {
        this.particles.push({
          x: obj.x,
          y: obj.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 3,
          life: 1,
          maxLife: 1,
          color: particleColors[Math.floor(Math.random() * particleColors.length)],
          size: (10 + Math.random() * 10) * this.effectScale,
          active: true
        })
      }
    }
  }

  /** A new round at the age preset `level`. */
  reset(level: Level): void {
    this.tuning = atLevel(LEVELS, level)
    this.score = 0
    this.combo = 0
    this.maxCombo = 0
    this.level = 1
    this.elapsed = 0
    this.tensReached = 0
    this.seenAt = -Infinity
    for (const pt of this.points) pt.visible = pt.targetVisible = false
    this.objects = []
    this.powerUpObjects = []
    this.particles = []
    this.scorePopups = []
    this.lastSpawnTime = 0
    this.lastPowerUpSpawnTime = 0
    this.activePowerUp = { type: null, endTime: 0, active: false }

    // Reset difficulty
    this.config.fallSpeed = this.tuning.fallSpeed
    this.config.spawnInterval = this.tuning.spawnMs
    this.config.goodObjectChance = this.tuning.goodChance

    this.player = {
      x: 0.5,
      leftEdge: 0.4,
      rightEdge: 0.6,
      width: 0.2,
      headY: 0.4,
      torso: DEFAULT_TORSO
    }
  }
}
