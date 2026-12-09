import type { FallingObject, GameConfig, ObjectType, Particle, PlayerState, PowerUpObject, PowerUpState, PowerUpType, ScorePopup } from './types'
import { FRAME_MS } from '../../game/types'

export class GameState {
  score: number = 0
  combo: number = 0
  maxCombo: number = 0
  level: number = 1
  player: PlayerState = {
    x: 0.5,
    leftEdge: 0.4,
    rightEdge: 0.6,
    width: 0.2,
    headY: 0.4
  }
  objects: FallingObject[] = []
  powerUpObjects: PowerUpObject[] = []
  particles: Particle[] = []
  scorePopups: ScorePopup[] = []
  config: GameConfig
  activePowerUp: PowerUpState = { type: null, endTime: 0, active: false }

  private nextObjectId: number = 0
  private lastSpawnTime: number = 0
  private lastPowerUpSpawnTime: number = 0
  private lastLevelScore: number = 0
  private readonly LEVEL_UP_SCORE = 10 // Level up every 10 points

  // Object pooling constants
  private readonly MAX_PARTICLES = 50
  private readonly MAX_OBJECTS = 20
  private readonly MAX_POWERUPS = 3

  // Power-up spawn config
  private readonly POWERUP_CHANCE = 0.05 // 5% chance per spawn
  private readonly POWERUP_GUARANTEE_INTERVAL = 30000 // Guaranteed every 30 seconds

  // Power-up durations (ms)
  private readonly POWERUP_DURATIONS: Record<PowerUpType, number> = {
    magnet: 8000,
    shield: Infinity, // Single use
    slowmo: 5000,
    double: 10000
  }

  constructor(canvasWidth: number, canvasHeight: number) {
    this.config = {
      spawnInterval: 1200,
      fallSpeed: 3,
      objectSize: 70,
      goodObjectChance: 0.8,
      catchZoneY: canvasHeight - 200,
      catchZoneHeight: 150,
      canvasWidth,
      canvasHeight
    }
  }

  updateDimensions(width: number, height: number): void {
    this.config.canvasWidth = width
    this.config.canvasHeight = height
    this.config.catchZoneY = height - 200
    this.config.objectSize = Math.min(70, width / 6)
  }

  setPlayerPosition(x: number, leftEdge: number, rightEdge: number, headY: number): void {
    this.player.x = x
    this.player.leftEdge = leftEdge
    this.player.rightEdge = rightEdge
    this.player.width = rightEdge - leftEdge
    this.player.headY = headY
  }

  update(deltaTime: number, currentTime: number): { caught: FallingObject[], missed: FallingObject[], leveledUp: boolean, powerUpCollected: PowerUpType | null, shieldBlocked: boolean } {
    // Tuning values below are "per 60 Hz frame"; f scales them to the real frame time
    const f = deltaTime / FRAME_MS
    const caught: FallingObject[] = []
    const missed: FallingObject[] = []
    let leveledUp = false
    let powerUpCollected: PowerUpType | null = null
    let shieldBlocked = false

    // Spawn new objects
    if (currentTime - this.lastSpawnTime > this.config.spawnInterval) {
      this.spawnObject()
      this.lastSpawnTime = currentTime

      // Check for power-up spawn (5% chance per spawn, or guaranteed every 30s)
      const timeSinceLastPowerUp = currentTime - this.lastPowerUpSpawnTime
      if (Math.random() < this.POWERUP_CHANCE || timeSinceLastPowerUp > this.POWERUP_GUARANTEE_INTERVAL) {
        this.spawnPowerUp()
        this.lastPowerUpSpawnTime = currentTime
      }
    }

    // Check power-up expiry
    if (this.activePowerUp.active && this.activePowerUp.type !== 'shield') {
      if (currentTime > this.activePowerUp.endTime) {
        this.activePowerUp = { type: null, endTime: 0, active: false }
      }
    }

    // Update falling objects - use active flag for pooling
    const canvasWidth = this.config.canvasWidth
    const canvasHeight = this.config.canvasHeight
    const screenBottom = canvasHeight + 50
    const playerLeft = this.player.leftEdge
    const playerRight = this.player.rightEdge

    // Body collision: detect from forehead down through torso
    // headY is at top of head, so collision starts there and goes down to cover body
    const headYPixels = this.player.headY * canvasHeight
    const collisionZoneTop = headYPixels + 20 // Start at forehead level (slightly below top of head)
    const collisionZoneBottom = headYPixels + 300 // Down through chest/torso

    // Apply slow-mo effect
    const speedMultiplier = this.activePowerUp.type === 'slowmo' ? 0.5 : 1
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

      obj.y += obj.speed * speedMultiplier * f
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

      // Deactivate caught objects after they pass off screen
      if (obj.caught && obj.y > canvasHeight + 50) {
        obj.active = false
        continue
      }

      // Check collision at head level (not after passing)
      if (!obj.caught && obj.y >= collisionZoneTop && obj.y < collisionZoneBottom) {
        // Convert object X to normalized (0-1) position
        const objNormX = obj.x / canvasWidth
        const objHalfWidth = (obj.size / 2) / canvasWidth

        // Check collision with player body (overlap check)
        const objLeft = objNormX - objHalfWidth
        const objRight = objNormX + objHalfWidth

        if (objRight > playerLeft && objLeft < playerRight) {
          obj.caught = true
          if (obj.isGood) {
            // Apply double points if active
            const points = this.activePowerUp.type === 'double' ? 2 : 1
            this.score += points
            this.combo++
            if (this.combo > this.maxCombo) {
              this.maxCombo = this.combo
            }
            caught.push(obj)
            this.spawnCatchParticles(obj)
            this.spawnScorePopup(obj, points)
          } else {
            // Hit a bad object
            if (this.activePowerUp.type === 'shield') {
              // Shield blocks the hit
              this.activePowerUp = { type: null, endTime: 0, active: false }
              shieldBlocked = true
            } else {
              // Break combo
              this.combo = 0
              missed.push(obj)
            }
          }
        }
      }
    }

    // Update power-up objects
    powerUpCollected = this.updatePowerUps(currentTime, collisionZoneTop, collisionZoneBottom, playerLeft, playerRight, canvasWidth, speedMultiplier * f)

    // Update particles and popups
    this.updateParticles(speedMultiplier * f)
    this.updateScorePopups(f)

    // Check for level up
    if (this.score - this.lastLevelScore >= this.LEVEL_UP_SCORE) {
      this.levelUp()
      this.lastLevelScore = this.score
      leveledUp = true
    }

    return { caught, missed, leveledUp, powerUpCollected, shieldBlocked }
  }

  private levelUp(): void {
    this.level++
    // Increase difficulty: faster fall, shorter spawn interval
    this.config.fallSpeed += 0.3
    this.config.spawnInterval = Math.max(700, this.config.spawnInterval - 100)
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

  private spawnCatchParticles(obj: FallingObject): void {
    // Rainbow colors for high combos
    const rainbowColors = ['#FF0000', '#FF7F00', '#FFFF00', '#00FF00', '#0000FF', '#8B00FF']
    const colors = this.combo >= 5
      ? rainbowColors
      : obj.type === 'star'
        ? ['#FFD700', '#FFA500', '#FFFF00']
        : ['#FF69B4', '#FF1493', '#FFB6C1']

    // More particles for combos
    const particleCount = 12 + Math.min(this.combo, 10) * 2

    for (let i = 0; i < particleCount; i++) {
      const angle = (Math.PI * 2 * i) / particleCount
      const speed = 3 + Math.random() * 3 + (this.combo * 0.3)
      const color = colors[Math.floor(Math.random() * colors.length)]
      const size = 8 + Math.random() * 8 + (this.combo * 0.5)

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

  private spawnScorePopup(obj: FallingObject, points: number = 1): void {
    // Show combo bonus for high combos, or points value for power-up multiplier
    const value = this.combo >= 5 ? this.combo * points : points
    this.scorePopups.push({
      x: obj.x,
      y: obj.y,
      value,
      life: 1,
      scale: 1
    })
  }

  private updateScorePopups(f: number): void {
    for (let i = this.scorePopups.length - 1; i >= 0; i--) {
      const popup = this.scorePopups[i]
      popup.y -= 2 * f // Float upward
      popup.life -= 0.02 * f
      // Bouncy scale animation
      popup.scale = 1 + Math.sin(popup.life * Math.PI * 3) * 0.2

      if (popup.life <= 0) {
        this.scorePopups.splice(i, 1)
      }
    }
  }

  private updateParticles(step: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      if (!p.active) continue

      p.x += p.vx * step
      p.y += p.vy * step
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

  private updatePowerUps(
    currentTime: number,
    collisionZoneTop: number,
    collisionZoneBottom: number,
    playerLeft: number,
    playerRight: number,
    canvasWidth: number,
    step: number
  ): PowerUpType | null {
    let collected: PowerUpType | null = null
    const screenBottom = this.config.canvasHeight + 50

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

      // Check collision
      if (!obj.caught && obj.y >= collisionZoneTop && obj.y < collisionZoneBottom) {
        const objNormX = obj.x / canvasWidth
        const objHalfWidth = (obj.size / 2) / canvasWidth
        const objLeft = objNormX - objHalfWidth
        const objRight = objNormX + objHalfWidth

        if (objRight > playerLeft && objLeft < playerRight) {
          obj.caught = true
          obj.active = false
          collected = obj.powerUpType

          // Activate the power-up
          this.activatePowerUp(obj.powerUpType, currentTime)

          // Spawn special particles for power-up collection
          this.spawnPowerUpParticles(obj)
        }
      }
    }

    return collected
  }

  private activatePowerUp(type: PowerUpType, currentTime: number): void {
    const duration = this.POWERUP_DURATIONS[type]
    this.activePowerUp = {
      type,
      endTime: currentTime + duration,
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
        particle.size = 10 + Math.random() * 10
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
          size: 10 + Math.random() * 10,
          active: true
        })
      }
    }
  }

  reset(): void {
    this.score = 0
    this.combo = 0
    this.maxCombo = 0
    this.level = 1
    this.lastLevelScore = 0
    this.objects = []
    this.powerUpObjects = []
    this.particles = []
    this.scorePopups = []
    this.lastSpawnTime = 0
    this.lastPowerUpSpawnTime = 0
    this.activePowerUp = { type: null, endTime: 0, active: false }

    // Reset difficulty
    this.config.fallSpeed = 3
    this.config.spawnInterval = 1200

    this.player = {
      x: 0.5,
      leftEdge: 0.4,
      rightEdge: 0.6,
      width: 0.2,
      headY: 0.4
    }
  }
}
