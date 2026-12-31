import { playClock } from '../../game/playClock'
import { POWER_UP_DURATIONS, type GameState } from './StarsState'
import type { BackgroundCloud, FallingObject, ObjectType, Particle, PowerUpObject, PowerUpState, PowerUpType, ScorePopup } from './types'
import type { BodyLayers } from '../../renderer/body'
import { drawGroundedPlayer } from '../../renderer/grounded'
import type { Scene } from '../../game/art'
import { t } from './text'
import { calm, flashAlpha, textScale } from '../../game/access'
import { BACK_RIGHT, createGlow, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, Shake, type Viewport } from '../../renderer/canvas'
import { drawHills, drawSprite, type SpriteName } from '../../renderer/sprites'

/** Where the player is drawn, matching the catch zones. */
export interface PlayerView {
  x: number // body middle, 0-1 of the view; drawn at this part of the screen width, like the catch zone
  /** Where the body middle is in the camera view, 0-1; `x` too, except in seated play (a lean moves `x` farther). */
  body: number
}

const OBJECT_SPRITES: Record<ObjectType, SpriteName> = {
  star: 'star',
  heart: 'heart',
  cloud: 'storm',
  x: 'x'
}

const POWER_UP_SPRITES: Record<PowerUpType, SpriteName> = {
  magnet: 'pu-magnet',
  shield: 'pu-shield',
  slowmo: 'pu-slowmo',
  double: 'pu-double'
}

const POWER_UP_COLORS: Record<PowerUpType, string> = {
  magnet: '#FF5A5F',
  shield: '#4FA3FF',
  slowmo: '#B57BFF',
  double: '#FFB020'
}

const RAINBOW = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF']

/** The sprites have transparent padding; this makes them match the old hitbox size. */
const SPRITE_SCALE = 1.25

/** A HUD font of `px` pixels, bigger with "Bigger text" (this HUD does not use beginHud). */
function font(px: number): string {
  return `800 ${Math.round(px * textScale())}px ${FONT_FAMILY}`
}
/** Rainbow text steps to the next color this often: slower than 3 changes a second. */
const RAINBOW_STEP_MS = 400
/** The clock turns red and pulses for the last ms of a timed round. */
const HURRY_MS = 10000
/**
 * A screen narrower than this (a phone held upright): the level, the combo and the power-up
 * move down one line, so the score row (with its "2x") does not run into the level, and the
 * combo does not cover the best score below the score.
 */
const NARROW = 600

const FLASH_DURATION = 200
const MILESTONE_DURATION = 600

export class StarsRenderer {
  private ctx: CanvasRenderingContext2D
  private body: BodyLayers | null = null
  private aspect = (): number => 4 / 3
  private width = 0
  private height = 0

  private cloudSprite: HTMLCanvasElement | null = null
  private clouds: BackgroundCloud[] = []
  private readonly powerUpGlows = {
    magnet: createGlow('rgba(255, 90, 95, 0.75)'),
    shield: createGlow('rgba(79, 163, 255, 0.75)'),
    slowmo: createGlow('rgba(181, 123, 255, 0.75)'),
    double: createGlow('rgba(255, 176, 32, 0.75)')
  }

  private readonly shake = new Shake()
  private readonly clock = new FrameClock()
  private catchFlashes: { x: number; y: number; startTime: number; color: string }[] = []
  private milestone = { score: 0, startTime: -Infinity }
  /** The left inset of the screen (a phone notch), in CSS pixels. */
  private safeLeft = 0

  /** `scene`: the sky picture behind the game. */
  constructor(ctx: CanvasRenderingContext2D, private readonly scene: Scene) {
    this.ctx = ctx
  }

  /** `aspect` gives the width / height of the players' layer (the camera view). */
  setBody(body: BodyLayers, aspect: () => number): void {
    this.body = body
    this.aspect = aspect
  }

  resize(view: Viewport): void {
    this.width = view.width
    this.height = view.height
    this.safeLeft = view.safe.left

    this.scene.setLayer(view, (ctx, width, height) => {
      if (this.scene.paint(ctx, 0, 0, width, height, 0.7)) return
      const sky = ctx.createLinearGradient(0, 0, 0, height)
      sky.addColorStop(0, '#5EC8F2')
      sky.addColorStop(0.65, '#A9E2F8')
      sky.addColorStop(1, '#E3F6FD')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, width, height)

      // Warm sun glow in the top corner
      const sunX = width * 0.85
      const sunY = height * 0.08
      const sun = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, Math.max(width, height) * 0.45)
      sun.addColorStop(0, 'rgba(255, 244, 200, 0.9)')
      sun.addColorStop(0.15, 'rgba(255, 236, 170, 0.45)')
      sun.addColorStop(1, 'rgba(255, 236, 170, 0)')
      ctx.fillStyle = sun
      ctx.fillRect(0, 0, width, height)

      const hillsHeight = Math.min(height * 0.2, width * 0.35)
      drawHills(ctx, width, height, hillsHeight)
    }, { margin: 20, opaque: true })

    this.cloudSprite ??= this.createCloudSprite()
    this.initClouds()
  }


  triggerShake(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  triggerCatchFlash(x: number, y: number, color: string): void {
    this.catchFlashes.push({ x, y, startTime: playClock.now(), color })
    if (this.catchFlashes.length > 5) this.catchFlashes.shift()
  }

  triggerMilestone(score: number): void {
    this.milestone = { score, startTime: playClock.now() }
  }

  render(state: GameState, view: PlayerView, highScore: number): void {
    const now = playClock.now()
    const f = this.clock.tick(now)
    const ctx = this.ctx
    const power = state.activePowerUp

    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)

    const background = this.scene.layer
    if (background) drawLayer(ctx, background, -20, -20)
    this.drawClouds(f)

    if (power.type === 'slowmo') {
      ctx.fillStyle = 'rgba(140, 90, 220, 0.12)'
      ctx.fillRect(0, 0, this.width, this.height)
    }

    this.drawPlayer(view, power, state.roundMs === null ? '#FFECAC' : '#98ACFF')
    for (let i = 0; i < 2; i++) {
      const hand = state.points[i]
      if (!hand.visible) continue
      ctx.beginPath()
      ctx.arc(hand.x, hand.y, hand.radius, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(43, 45, 91, 0.65)'
      ctx.lineWidth = 5
      ctx.stroke()
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 2.5
      ctx.stroke()
    }
    this.drawObjects(state.objects, now)
    this.drawPowerUpObjects(state.powerUpObjects, now)
    this.drawCatchFlashes(now)
    this.drawParticles(state.particles)
    this.drawScorePopups(state.scorePopups, now)

    this.drawScore(state.score, power.type === 'double')
    this.drawHighScore(highScore)
    // The line of the best score, below the score row
    const drop = this.width < NARROW ? 68 * textScale() : 0
    this.drawLevel(state.level, drop)
    this.drawCombo(state.combo, now, drop)
    this.drawActivePowerUp(power, state.elapsed, drop)
    if (state.roundMs !== null) this.drawClock(state.timeLeft, state.roundMs, now)
    this.drawMilestone(now)

    ctx.restore()
  }

  private createCloudSprite(): HTMLCanvasElement {
    const sprite = document.createElement('canvas')
    sprite.width = 200
    sprite.height = 110
    const ctx = sprite.getContext('2d')!
    const puffs: [number, number, number][] = [[60, 70, 38], [100, 50, 46], [145, 68, 36], [100, 78, 34]]
    for (const [x, y, r] of puffs) {
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.2, x, y, r)
      g.addColorStop(0, '#FFFFFF')
      g.addColorStop(1, '#EAF4FB')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    return sprite
  }

  private initClouds(): void {
    if (this.clouds.length > 0) return
    const count = 5 + Math.floor(Math.random() * 3)
    for (let i = 0; i < count; i++) {
      // Farther clouds are smaller, slower and fainter: a cheap parallax
      const depth = Math.random()
      this.clouds.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height * 0.5,
        size: 90 + depth * 110,
        speed: 0.15 + depth * 0.45,
        opacity: 0.45 + depth * 0.4
      })
    }
  }

  private drawClouds(f: number): void {
    const sprite = this.cloudSprite
    if (!sprite) return
    const ctx = this.ctx
    for (const cloud of this.clouds) {
      cloud.x += cloud.speed * f
      if (cloud.x > this.width + cloud.size) {
        cloud.x = -cloud.size
        cloud.y = Math.random() * this.height * 0.45
      }
      ctx.globalAlpha = cloud.opacity
      ctx.drawImage(sprite, cloud.x - cloud.size / 2, cloud.y - cloud.size * 0.275, cloud.size, cloud.size * 0.55)
    }
    ctx.globalAlpha = 1
  }

  /**
   * The players' layer (the whole view) at screen height, so the body has the size and the
   * height that the catch zone uses (StarsState: head and torso in view heights times the
   * screen height). The catch zone puts the body middle at x times the screen width, so the
   * layer moves sideways until the drawn body middle is there too, at any x and on any screen.
   */
  private drawPlayer(view: PlayerView, power: PowerUpState, light: string): void {
    if (!this.body) return
    const glow = power.type ? POWER_UP_COLORS[power.type] : 'rgba(255, 255, 255, 0.85)'
    const centerX = view.x * this.width - (view.body - 0.5) * this.aspect() * this.height
    drawGroundedPlayer(this.ctx, this.body, centerX, 0, this.height, glow, { light, floor: 'standing' })
  }

  private drawObjects(objects: FallingObject[], now: number): void {
    const ctx = this.ctx
    for (const obj of objects) {
      if (!obj.active) continue

      if (obj.caught) {
        // Good catches already burst into particles; bad ones fade as they fall away
        if (obj.isGood) continue
        ctx.globalAlpha = 0.35
      } else if (obj.isGood) {
        this.drawTrail(obj)
      }

      const size = obj.size * SPRITE_SCALE
      const bob = obj.type === 'star' || obj.type === 'x' ? obj.rotation : Math.sin(now / 300 + obj.id) * 0.15
      drawSprite(ctx, OBJECT_SPRITES[obj.type], obj.x, obj.y, size, bob)
      ctx.globalAlpha = 1
    }
  }

  private drawTrail(obj: FallingObject): void {
    const ctx = this.ctx
    const colors = obj.type === 'star'
      ? ['#FFE066', '#FFB703', '#FFF3B0']
      : ['#FF8FB1', '#FF5D8F', '#FFC2D4']

    for (let i = 1; i <= 5; i++) {
      ctx.globalAlpha = 0.5 - i * 0.08
      ctx.fillStyle = colors[i % colors.length]
      ctx.beginPath()
      ctx.arc(obj.x + Math.sin(obj.rotation + i) * 8, obj.y - obj.size * 0.4 - i * 14, obj.size * 0.12 * (1 - i * 0.15), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawPowerUpObjects(objects: PowerUpObject[], now: number): void {
    const ctx = this.ctx
    for (const obj of objects) {
      if (!obj.active) continue
      const pulse = 1 + Math.sin(now / 160 + obj.id) * 0.08
      const size = obj.size * SPRITE_SCALE * pulse
      const glow = this.powerUpGlows[obj.powerUpType]
      ctx.globalCompositeOperation = 'lighter'
      ctx.drawImage(glow, obj.x - size, obj.y - size, size * 2, size * 2)
      ctx.globalCompositeOperation = 'source-over'
      drawSprite(ctx, POWER_UP_SPRITES[obj.powerUpType], obj.x, obj.y, size, Math.sin(obj.rotation) * 0.2)
    }
  }

  private drawCatchFlashes(now: number): void {
    const ctx = this.ctx
    for (let i = this.catchFlashes.length - 1; i >= 0; i--) {
      const flash = this.catchFlashes[i]
      const progress = (now - flash.startTime) / FLASH_DURATION
      if (progress >= 1) {
        this.catchFlashes.splice(i, 1)
        continue
      }
      ctx.globalAlpha = flashAlpha(1 - progress)
      ctx.strokeStyle = flash.color
      ctx.lineWidth = Math.max(4, this.height * 0.01) * (1 - progress)
      ctx.beginPath()
      ctx.arc(flash.x, flash.y, this.height * 0.045 * (1 + progress), 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  private drawParticles(particles: Particle[]): void {
    const ctx = this.ctx
    for (const p of particles) {
      if (!p.active) continue
      ctx.globalAlpha = p.life
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size * p.life * 0.5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawScorePopups(popups: ScorePopup[], now: number): void {
    const ctx = this.ctx
    ctx.font = font(32)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const popup of popups) {
      ctx.globalAlpha = Math.max(0, popup.life)
      ctx.save()
      ctx.translate(popup.x, popup.y)
      ctx.scale(popup.scale, popup.scale)
      const fill = popup.rainbow ? RAINBOW[Math.floor(now / RAINBOW_STEP_MS) % RAINBOW.length] : '#FFD23F'
      drawOutlinedText(ctx, `+${popup.value}`, 0, 0, fill, 5)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  private drawScore(score: number, isDoublePoints: boolean): void {
    const ctx = this.ctx
    const text = score.toString()
    ctx.font = font(60)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    // Star and number as one group, centered on the screen, but right of the Back button (a phone)
    const iconSize = 56 * textScale()
    const gap = 8
    const width = ctx.measureText(text).width
    const left = Math.max(this.width / 2 - (iconSize + gap + width) / 2, this.safeLeft + BACK_RIGHT)
    drawSprite(ctx, 'star', left + iconSize / 2, 18 + iconSize * 0.54, iconSize)
    drawOutlinedText(ctx, text, left + iconSize + gap, 18, isDoublePoints ? '#FFD23F' : 'white', 8)

    if (isDoublePoints) {
      ctx.font = font(20)
      drawOutlinedText(ctx, '2x', left + iconSize + gap * 2 + width, 18 + 12 * textScale(), '#FFB020', 5)
    }
  }

  private drawHighScore(highScore: number): void {
    // Nothing to beat yet on the first round
    if (highScore <= 0) return
    const ctx = this.ctx
    ctx.font = font(20)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    drawOutlinedText(ctx, t('best', { n: highScore }), this.width / 2, 18 + 68 * textScale(), 'rgba(255, 255, 255, 0.95)', 4)
  }

  /** The parts on the right (level, combo, power-up) are `drop` pixels lower on a narrow screen. */
  private drawLevel(level: number, drop: number): void {
    const ctx = this.ctx
    ctx.font = font(20)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    drawOutlinedText(ctx, t('level', { n: level }), this.width - 20, 26 + drop, '#E7D4FF', 5)
  }

  private drawCombo(combo: number, now: number, drop: number): void {
    if (combo < 2) return
    const ctx = this.ctx
    const scale = 1 + Math.sin(now / 100) * 0.08
    const fill = combo >= 5 ? RAINBOW[Math.floor(now / RAINBOW_STEP_MS) % RAINBOW.length] : '#FF8FB1'
    ctx.font = font(40)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    ctx.save()
    ctx.translate(this.width - 20, 60 + drop)
    ctx.scale(scale, scale)
    drawOutlinedText(ctx, t('combo', { n: combo }), 0, 0, fill, 6)
    ctx.restore()
  }

  private drawActivePowerUp(power: PowerUpState, now: number, drop: number): void {
    if (!power.active || !power.type) return
    const ctx = this.ctx
    const x = this.width - 50
    const y = 150 + drop
    const radius = 32

    ctx.fillStyle = 'rgba(43, 45, 91, 0.55)'
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fill()

    const duration = POWER_UP_DURATIONS[power.type]
    if (duration !== Infinity) {
      const progress = Math.max(0, (power.endTime - now) / duration)
      ctx.strokeStyle = POWER_UP_COLORS[power.type]
      ctx.lineWidth = 5
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress)
      ctx.stroke()
    }
    drawSprite(ctx, POWER_UP_SPRITES[power.type], x, y, radius * 2.1)
  }

  /** Timed round: a pie in the top-left corner that empties, with the seconds left. */
  private drawClock(remaining: number, roundMs: number, now: number): void {
    const ctx = this.ctx
    const x = 52
    const y = 118
    const hurry = remaining < HURRY_MS
    const r = 30 * (hurry ? 1 + Math.max(0, Math.sin(now / 160)) * 0.1 : 1)
    ctx.fillStyle = 'rgba(43, 45, 91, 0.75)'
    ctx.beginPath()
    ctx.arc(x, y, r + 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = hurry ? '#FF5D5D' : '#FFD23F'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + (remaining / roundMs) * Math.PI * 2)
    ctx.closePath()
    ctx.fill()
    ctx.font = font(24)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, String(Math.ceil(remaining / 1000)), x, y + 1, 'white', 5)
  }

  private drawMilestone(now: number): void {
    const progress = (now - this.milestone.startTime) / MILESTONE_DURATION
    if (progress < 0 || progress >= 1) return
    const ctx = this.ctx
    ctx.globalAlpha = flashAlpha(1 - progress)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.fillRect(0, 0, this.width, this.height)
    ctx.globalAlpha = 1 - progress
    ctx.save()
    ctx.translate(this.width / 2, this.height / 2)
    // The number grows in; with calm effects it stays at its size
    const scale = calm() ? 1.2 : 0.6 + Math.min(1, progress * 4) * 0.6
    ctx.scale(scale, scale)
    ctx.font = font(120)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawOutlinedText(ctx, this.milestone.score.toString(), 0, 0, '#FFD23F', 12)
    ctx.restore()
    ctx.globalAlpha = 1
  }
}
