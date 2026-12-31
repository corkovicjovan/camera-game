export type ObjectType = 'star' | 'heart' | 'cloud' | 'x'

export interface FallingObject {
  id: number
  type: ObjectType
  x: number          // Continuous X position (0-1 normalized, or pixels)
  y: number
  speed: number
  size: number
  rotation: number
  isGood: boolean
  caught?: boolean   // Track if already caught to avoid double-counting
  active: boolean    // Object pooling - false = available for reuse
}

export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  color: string
  size: number
  active: boolean  // Object pooling - false = available for reuse
}

export interface ScorePopup {
  x: number
  y: number
  value: number      // the points this catch added to the score
  rainbow: boolean   // drawn in party colors, for a combo of 5 or more
  life: number
  scale: number
}

export interface BackgroundCloud {
  x: number
  y: number
  size: number
  speed: number
  opacity: number
}

// Player state with continuous position and bounds
export interface PlayerState {
  x: number           // Center X position (0-1 normalized)
  leftEdge: number    // Left edge of body (0-1)
  rightEdge: number   // Right edge of body (0-1)
  width: number       // Body width (0-1)
  headY: number       // Head Y position (0-1 normalized, 0=top)
  torso: number       // Shoulder to hip height (0-1 of the view height): the body size
}

export interface GameConfig {
  spawnInterval: number      // ms between spawns
  fallSpeed: number          // base pixels per 60 Hz frame at 720p
  objectSize: number         // base size in pixels
  goodObjectChance: number   // 0-1 probability of good objects
  canvasWidth: number
  canvasHeight: number
}

export type PowerUpType = 'magnet' | 'shield' | 'slowmo' | 'double'

export interface PowerUpState {
  type: PowerUpType | null
  endTime: number
  active: boolean
}

export interface PowerUpObject extends FallingObject {
  powerUpType: PowerUpType
}

