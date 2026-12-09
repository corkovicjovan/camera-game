import { depthScreenY, HORIZON_Y, laneScreenX, type RunnerGameState } from '../game/RunnerGameState'
import type { RunnerObject, RunnerObjectType, RunnerParticle } from '../game/types'
import { drawBody, type BodyLayers } from './body'
import { createLayer, drawOutlinedText, FONT_FAMILY, Shake, type Viewport } from './canvas'
import { drawHills, drawSprite, type SpriteName } from './sprites'

const OBJECT_SPRITES: Record<RunnerObjectType, SpriteName> = {
  coin: 'coin',
  gem: 'gem',
  barrier: 'barrier',
  rock: 'rock'
}

/** Road edges at the bottom of the screen (0-1); they meet at the vanishing point. */
const ROAD_LEFT = 0.05
const ROAD_RIGHT = 0.95
/** Depth length of one road stripe; stripes scroll with the distance travelled. */
const STRIPE_DEPTH = 0.08

/** Collision zone in depth, mirrored from RunnerGameState for the debug view. */
const COLLISION_START = 0.55
const COLLISION_END = 0.75

const SCORE_FONT = `800 48px ${FONT_FAMILY}`
const SMALL_FONT = `800 20px ${FONT_FAMILY}`

/** The sprites have transparent padding; this makes them match the old hitbox size. */
const SPRITE_SCALE = 1.25

export class RunnerRenderer {
  private ctx: CanvasRenderingContext2D
  private body: BodyLayers | null = null
  private width = 0
  private height = 0
  private background: HTMLCanvasElement | null = null
  private readonly shake = new Shake()
  /** Reused every frame for depth sorting, so drawing allocates nothing. */
  private readonly drawList: RunnerObject[] = []

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx
  }

  setBody(body: BodyLayers): void {
    this.body = body
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height

    this.background = createLayer(view, (ctx, width, height) => {
      const horizon = height * HORIZON_Y

      const sky = ctx.createLinearGradient(0, 0, 0, horizon)
      sky.addColorStop(0, '#5EC8F2')
      sky.addColorStop(1, '#CDEFFC')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, width, horizon + 1)

      const grass = ctx.createLinearGradient(0, horizon, 0, height)
      grass.addColorStop(0, '#B7EBC6')
      grass.addColorStop(1, '#5FC788')
      ctx.fillStyle = grass
      ctx.fillRect(0, horizon, width, height - horizon)

      // Hills sit on the horizon, slightly overlapping the grass
      drawHills(ctx, width, horizon + height * 0.02, Math.min(height * 0.12, width * 0.3))

      // Road surface
      ctx.fillStyle = '#FFE3EC'
      ctx.beginPath()
      ctx.moveTo(width / 2, horizon)
      ctx.lineTo(width * ROAD_RIGHT, height)
      ctx.lineTo(width * ROAD_LEFT, height)
      ctx.closePath()
      ctx.fill()
    })
  }

  getBackButtonBounds(): { x: number; y: number; width: number; height: number } {
    return { x: 15, y: 70, width: 100, height: 40 } // Below lives
  }

  triggerShake(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  render(state: RunnerGameState, viewX: number, highScore: number): void {
    const now = performance.now()
    const ctx = this.ctx

    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)

    if (this.background) ctx.drawImage(this.background, -20, -20, this.width + 40, this.height + 40)
    this.drawRoad(state.distance)
    this.drawObjects(state.objects, now)
    this.drawParticles(state.particles)
    this.drawPlayer(state, viewX, now)
    this.drawHUD(state.score, state.config.lives, state.config.level, highScore)
    this.drawBackButton()

    ctx.restore()
  }

  /** Point on the road at horizontal road position u (0 = left edge, 1 = right edge) and depth z. */
  private roadX(u: number, z: number): number {
    const bottom = ROAD_LEFT + (ROAD_RIGHT - ROAD_LEFT) * u
    return (0.5 + (bottom - 0.5) * z) * this.width
  }

  /** Adds the road quad between u0..u1 and depths z0..z1 to the current path. */
  private roadQuad(u0: number, u1: number, z0: number, z1: number): void {
    const ctx = this.ctx
    const y0 = depthScreenY(z0) * this.height
    const y1 = depthScreenY(z1) * this.height
    ctx.moveTo(this.roadX(u0, z0), y0)
    ctx.lineTo(this.roadX(u1, z0), y0)
    ctx.lineTo(this.roadX(u1, z1), y1)
    ctx.lineTo(this.roadX(u0, z1), y1)
    ctx.closePath()
  }

  /** Stripes, curbs and lane dashes that scroll toward the player: the main sense of speed. */
  private drawRoad(distance: number): void {
    const ctx = this.ctx
    const offset = distance % (STRIPE_DEPTH * 2)
    const curb = 0.035

    // Light bands across the road
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.beginPath()
    for (let z = offset - STRIPE_DEPTH * 2; z < 1; z += STRIPE_DEPTH * 2) {
      const z0 = Math.max(0, z)
      const z1 = Math.min(1, z + STRIPE_DEPTH)
      if (z1 > z0) this.roadQuad(curb, 1 - curb, z0, z1)
    }
    ctx.fill()

    // Candy-striped curbs and lane dashes
    for (const [color, shift] of [['#FF5D8F', 0], ['#FFFFFF', STRIPE_DEPTH]] as const) {
      ctx.fillStyle = color
      ctx.beginPath()
      for (let z = offset + shift - STRIPE_DEPTH * 2; z < 1; z += STRIPE_DEPTH * 2) {
        const z0 = Math.max(0, z)
        const z1 = Math.min(1, z + STRIPE_DEPTH)
        if (z1 <= z0) continue
        this.roadQuad(0, curb, z0, z1)
        this.roadQuad(1 - curb, 1, z0, z1)
      }
      ctx.fill()
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
    ctx.beginPath()
    for (let z = offset - STRIPE_DEPTH * 2; z < 1; z += STRIPE_DEPTH * 2) {
      const z0 = Math.max(0, z)
      const z1 = Math.min(1, z + STRIPE_DEPTH * 0.6)
      if (z1 <= z0) continue
      this.roadQuad(1 / 3 - 0.006, 1 / 3 + 0.006, z0, z1)
      this.roadQuad(2 / 3 - 0.006, 2 / 3 + 0.006, z0, z1)
    }
    ctx.fill()
  }

  private drawObjects(objects: RunnerObject[], now: number): void {
    const ctx = this.ctx
    const list = this.drawList
    list.length = 0
    for (const obj of objects) {
      if (obj.active && !obj.collected) list.push(obj)
    }
    // Far objects first
    list.sort((a, b) => a.z - b.z)

    for (const obj of list) {
      const x = laneScreenX(obj.lane, obj.z) * this.width
      const y = depthScreenY(obj.z) * this.height
      const size = obj.size * (0.3 + obj.z * 0.7) * SPRITE_SCALE

      // Contact shadow on the road
      ctx.fillStyle = 'rgba(80, 40, 90, 0.18)'
      ctx.beginPath()
      ctx.ellipse(x, y + size * 0.34, size * 0.34, size * 0.08, 0, 0, Math.PI * 2)
      ctx.fill()

      if (obj.isCollectible) {
        // Collectibles float and spin
        const bob = Math.sin(now / 250 + obj.id) * size * 0.06
        const spin = obj.type === 'coin' ? Math.max(0.15, Math.abs(Math.cos(now / 220 + obj.id))) : 1
        drawSprite(ctx, OBJECT_SPRITES[obj.type], x, y - size * 0.08 + bob, size, 0, spin)
      } else {
        drawSprite(ctx, OBJECT_SPRITES[obj.type], x, y, size)
      }
    }
  }

  private drawPlayer(state: RunnerGameState, viewX: number, now: number): void {
    const ctx = this.ctx
    const player = state.player
    const x = viewX * this.width
    const ground = this.height * 0.78
    const lift = player.isJumping ? Math.sin(player.jumpProgress * Math.PI) * 100 : 0
    const bodyHeight = this.height * 0.35

    // Ground shadow shrinks while in the air
    const shadowScale = 1 - (lift / 100) * 0.5
    ctx.fillStyle = 'rgba(60, 30, 80, 0.22)'
    ctx.beginPath()
    ctx.ellipse(x, ground + bodyHeight * 0.28, bodyHeight * 0.22 * shadowScale, bodyHeight * 0.05 * shadowScale, 0, 0, Math.PI * 2)
    ctx.fill()

    if (!this.body) return
    const blink = player.isInvincible && Math.floor(now / 100) % 2 === 0
    const glow = player.isInvincible ? 'rgba(255, 90, 95, 0.9)' : player.isJumping ? 'rgba(255, 210, 63, 0.95)' : 'rgba(255, 255, 255, 0.85)'
    if (blink) ctx.globalAlpha = 0.5
    drawBody(ctx, this.body, x, ground - lift - bodyHeight * 0.7, bodyHeight, glow)
    ctx.globalAlpha = 1
  }

  private drawParticles(particles: RunnerParticle[]): void {
    const ctx = this.ctx
    for (const p of particles) {
      if (!p.active) continue
      ctx.globalAlpha = Math.max(0, p.life)
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawHUD(score: number, lives: number, level: number, highScore: number): void {
    const ctx = this.ctx
    const centerX = this.width / 2

    ctx.font = SCORE_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    drawOutlinedText(ctx, score.toString(), centerX + 18, 16, '#FFD23F', 7)
    drawSprite(ctx, 'coin', centerX - 38 - score.toString().length * 12, 40, 46)

    ctx.font = SMALL_FONT
    drawOutlinedText(ctx, `Best ${highScore}`, centerX, 70, 'rgba(255, 255, 255, 0.95)', 4)

    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = i < lives ? 1 : 0.25
      drawSprite(ctx, 'heart', 34 + i * 40, 36, 40)
    }
    ctx.globalAlpha = 1

    ctx.textAlign = 'right'
    drawOutlinedText(ctx, `Level ${level}`, this.width - 20, 24, '#E7D4FF', 5)
  }

  private drawBackButton(): void {
    const ctx = this.ctx
    const { x, y, width, height } = this.getBackButtonBounds()
    ctx.fillStyle = 'rgba(43, 45, 91, 0.55)'
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, 20)
    ctx.fill()
    ctx.fillStyle = 'white'
    ctx.font = `800 18px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('← Back', x + width / 2, y + height / 2 + 1)
  }

  /** Debug view (press D): player and object hitboxes, as used by RunnerGameState. */
  drawDebugCollision(state: RunnerGameState): void {
    const ctx = this.ctx
    const { width, height } = this
    const playerLeft = (state.playerX - state.playerBodyWidth / 2) * width
    const playerRight = (state.playerX + state.playerBodyWidth / 2) * width
    const boxTop = depthScreenY(COLLISION_START) * height
    const boxBottom = depthScreenY(COLLISION_END) * height

    ctx.strokeStyle = 'rgba(0, 255, 0, 0.8)'
    ctx.lineWidth = 3
    ctx.setLineDash([5, 5])
    ctx.strokeRect(playerLeft, boxTop, playerRight - playerLeft, boxBottom - boxTop)
    ctx.setLineDash([])

    for (const obj of state.objects) {
      if (!obj.active || obj.collected) continue
      if (obj.z < COLLISION_START || obj.z > COLLISION_END) continue
      const baseSize = obj.isCollectible ? 70 : 100
      const baseHalfWidth = obj.isCollectible ? 0.05 : 0.06
      const halfWidth = baseHalfWidth * (obj.size / baseSize)
      const objX = laneScreenX(obj.lane, obj.z)
      ctx.strokeStyle = obj.isCollectible ? 'rgba(255, 255, 0, 0.8)' : 'rgba(255, 0, 0, 0.8)'
      ctx.lineWidth = 2
      ctx.strokeRect((objX - halfWidth) * width, depthScreenY(obj.z) * height - 30, halfWidth * 2 * width, 60)
    }

    ctx.font = '14px monospace'
    ctx.fillStyle = 'lime'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(`Player X: ${state.playerX.toFixed(2)} (raw)`, 10, height - 60)
    ctx.fillText(`Width: ${state.playerBodyWidth.toFixed(2)}`, 10, height - 40)
    ctx.fillText(`Zone: ${COLLISION_START}-${COLLISION_END}`, 10, height - 20)
  }
}
