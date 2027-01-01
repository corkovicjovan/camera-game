import { playClock } from '../../game/playClock'
import type { BodyLayers } from '../../renderer/body'
import { drawPlayer } from '../../renderer/player'
import { Scene } from '../../game/art'
import { textScale } from '../../game/access'
import { BACK_BOTTOM, beginHud, createGlow, drawOutlinedText, FONT_FAMILY, INK, NO_INSETS, Shake, type Viewport } from '../../renderer/canvas'
import { drawHills, drawSprite, getSprite } from '../../renderer/sprites'
import { thingX, thingY, type ArcheryState } from './ArcheryState'
import { t } from './text'
import {
  APPLE_R, ARROW_LENGTH, FLETCH_COLORS, GRAVITY, HEDGE_Z, NEAR, SCARECROW_TOP,
  type Stuck, type Thing
} from './types'

/** Sprite image size per world unit of the object, from the Blender framing (see sprites_archery.py). */
const TARGET_SPRITE = 2.375  // per target radius
const BALLOON_SPRITE = 2.4   // per balloon radius
const APPLE_SPRITE = 2.5     // per apple radius
const SCARECROW_SPRITE = 2.39 // m
const SCARECROW_CENTER = 1.1  // m above the ground
/** Bow sprite: string tips and grip as fractions of the image size from its center. */
const BOW_TIP_X = 0.083
const BOW_TIP_Y = 0.44
const BOW_GRIP_X = -0.077

const SKY_TOP = '#4FB3F0'
const SKY_LOW = '#CFEFFF'
const GRASS_FAR = '#A6E08C'
const GRASS = '#8FD47A'
const GRASS_DARK = '#7EC96B'
const WOOD = '#9A6638'
const SHAFT = '#FFF4E0'
const HAY = '#E8C27A'
const HAY_DARK = '#C99B4E'
const SKIN = '#F5C9A0'

const SCORE_FONT = `800 54px ${FONT_FAMILY}`
const SMALL_FONT = `800 22px ${FONT_FAMILY}`
const POPUP_FONT = `800 34px ${FONT_FAMILY}`
const POPUP_BIG_FONT = `900 48px ${FONT_FAMILY}`
const BANNER_FONT = `900 84px ${FONT_FAMILY}`
const SIGN_FONT = `800 20px ${FONT_FAMILY}`
/** How long a message about a draw that did not shoot stays up, ms. */
const NOTICE_MS = 1600

const TREES: [number, number, number][] = []   // x, z, size
for (let z = 11; z < HEDGE_Z; z += 5.5) {
  TREES.push([-11 - ((z * 7) % 5), z, 0.9 + ((z * 3) % 4) * 0.15])
  TREES.push([11 + ((z * 5) % 6), z + 2.5, 0.9 + ((z * 11) % 4) * 0.15])
}
const SIGNS = [10, 20, 30, 40]
const SIGN_X = 5.8

const LEGS = [-0.55, 0.55]
const SIDES = [-1, 1]
const BALLOON_SPRITES = { red: 'archery-balloon-red', blue: 'archery-balloon-blue', gold: 'archery-balloon-gold' }
/** Confetti never gets bigger than this on screen, even right in front of the camera. */
const MAX_PARTICLE_PX = 16

const KIND_THING = 0
const KIND_TREE = 1
const KIND_SIGN = 2
const KIND_STUCK = 3
const KIND_FLIGHT = 4

interface Item {
  z: number
  kind: number
  index: number
}

export class ArcheryRenderer {
  private width = 0
  private height = 0
  /** The meadow picture above the horizon; the range itself is drawn in perspective below it. */
  private readonly scene = new Scene('archery-field')
  private view: Viewport = { width: 0, height: 0, dpr: 1, safe: NO_INSETS }
  /** A narrow screen: the hint line goes below the left HUD column, in CSS pixels. */
  private compactHudBottom: number | null = null
  /** The player box of drawSelfView, in CSS pixels; drawHud places it each frame. */
  private readonly selfBox = { x: 0, y: 0, w: 0, h: 0 }
  private readonly shake = new Shake()
  private readonly sparkle = createGlow('rgba(255, 230, 120, 0.9)', 128)
  private readonly items: Item[] = Array.from({ length: 64 }, () => ({ z: 0, kind: 0, index: 0 }))
  private count = 0
  // Result of project()
  private px = 0
  private py = 0
  private ps = 0
  // Camera copy for this frame
  private cx = 0
  private cy = 0
  private cz = 0
  private horizon = 0
  private focal = 1

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {}

  triggerShake(intensity: number, duration: number): void {
    this.shake.trigger(intensity, duration)
  }

  resize(view: Viewport, state: ArcheryState): void {
    this.view = view
    this.width = view.width
    this.height = view.height
    const horizon = state.horizonY
    this.scene.setLayer(view, (ctx, width, height) => {
      // The picture's far fence line, 60 % down, sits on the horizon
      if (this.scene.paint(ctx, 0, 0, width, horizon / 0.6, 0.6)) {
        ctx.fillStyle = GRASS
        ctx.fillRect(0, horizon, width, height - horizon)
      } else {
        paintSky(ctx, width, height, horizon)
      }
    })
  }

  render(state: ArcheryState, now: number, debug: boolean): void {
    const ctx = this.ctx
    this.shake.update(now)
    this.cx = state.camX
    this.cy = state.camY
    this.cz = state.camZ
    this.horizon = state.horizonY
    this.focal = state.focal

    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    ctx.fillStyle = SKY_TOP
    ctx.fillRect(-20, -20, this.width + 40, this.height + 40)
    const sky = this.scene.layer
    if (sky) ctx.drawImage(sky, 0, 0, this.width, this.height)
    this.drawGround()
    this.drawHedge()
    this.drawScene(state)
    this.drawParticles(state)
    this.drawPopups(state)
    ctx.restore()

    this.drawSlowmo(state)
    const showBow = state.slow < 0.5 && state.input.phase !== 'idle' && state.turn !== 'over'
    if (showBow) this.drawBow(state)
    if (showBow && (state.turn === 'aim' || state.turn === 'banner')) this.drawReticle(state)
    this.drawHud(state)
    this.drawSelfView(state)
    this.drawMessages(state, now)
    if (debug) this.drawDebug(state)
  }

  // ------------------------------------------------------------- projection

  /** Projects a world point into px, py with scale ps (px per meter). False when behind the camera. */
  private project(x: number, y: number, z: number): boolean {
    const zc = z - this.cz
    if (zc < NEAR) return false
    const s = this.focal / zc
    this.px = this.width / 2 + (x - this.cx) * s
    this.py = this.horizon - (y - this.cy) * s
    this.ps = s
    return true
  }

  private groundY(z: number): number {
    const zc = z - this.cz
    return zc < NEAR ? this.height + 10 : this.horizon + (this.cy * this.focal) / zc
  }

  // ------------------------------------------------------------- world

  private drawGround(): void {
    const ctx = this.ctx
    const w = this.width + 40
    ctx.fillStyle = GRASS
    ctx.fillRect(-20, this.horizon, w, this.height - this.horizon + 20)
    // Mowed stripes across the range
    ctx.fillStyle = GRASS_DARK
    for (let z = 0; z < HEDGE_Z; z += 8) {
      const near = this.groundY(z)
      const far = this.groundY(z + 4)
      if (near > far) ctx.fillRect(-20, far, w, near - far)
    }
    // Shooting line
    const a = this.groundY(1.6)
    const b = this.groundY(1.8)
    if (a > b) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.fillRect(-20, b, w, a - b)
    }
    // Haze near the horizon
    const haze = ctx.createLinearGradient(0, this.horizon, 0, this.horizon + this.height * 0.06)
    haze.addColorStop(0, GRASS_FAR)
    haze.addColorStop(1, 'rgba(166, 224, 140, 0)')
    ctx.fillStyle = haze
    ctx.fillRect(-20, this.horizon, w, this.height * 0.06)
  }

  private drawHedge(): void {
    if (!this.project(0, 2.2, HEDGE_Z)) return
    const ctx = this.ctx
    const top = this.py
    const s = this.ps
    const bottom = this.groundY(HEDGE_Z)
    ctx.fillStyle = HAY
    ctx.fillRect(-20, top, this.width + 40, bottom - top)
    ctx.fillStyle = HAY_DARK
    ctx.fillRect(-20, top + (bottom - top) * 0.48, this.width + 40, Math.max(1, s * 0.06))
    ctx.fillRect(-20, bottom - s * 0.1, this.width + 40, s * 0.1)
    const step = 1.6 * s
    const start = this.width / 2 - this.cx * s
    ctx.fillRect(-20, top, this.width + 40, Math.max(1, s * 0.05))
    for (let x = start - Math.ceil(start / step) * step; x < this.width; x += step) {
      ctx.fillRect(x, top, Math.max(1, s * 0.05), bottom - top)
    }
  }

  private add(z: number, kind: number, index: number): void {
    if (this.count >= this.items.length) return
    const item = this.items[this.count++]
    item.z = z
    item.kind = kind
    item.index = index
  }

  private drawScene(state: ArcheryState): void {
    this.count = 0
    for (let i = 0; i < TREES.length; i++) this.add(TREES[i][1], KIND_TREE, i)
    for (let i = 0; i < SIGNS.length * 2; i++) this.add(SIGNS[i >> 1], KIND_SIGN, i)
    for (let i = 0; i < state.things.length; i++) if (state.things[i].active) this.add(state.things[i].z, KIND_THING, i)
    for (let i = 0; i < state.stuck.length; i++) {
      const s = state.stuck[i]
      if (s.active && s.thing < 0) this.add(s.z, KIND_STUCK, i)
    }
    const f = state.flight
    if (f.active && state.turn === 'flight') this.add(f.oz + f.vz * f.t, KIND_FLIGHT, 0)

    // Far to near; insertion sort, the order barely changes between frames
    const items = this.items
    for (let i = 1; i < this.count; i++) {
      const item = items[i]
      let j = i - 1
      while (j >= 0 && items[j].z < item.z) {
        items[j + 1] = items[j]
        j--
      }
      items[j + 1] = item
    }

    for (let i = 0; i < this.count; i++) {
      const item = items[i]
      switch (item.kind) {
        case KIND_TREE: this.drawTree(TREES[item.index]); break
        case KIND_SIGN: this.drawSign(item.index); break
        case KIND_THING: this.drawThing(state, item.index); break
        case KIND_STUCK: this.drawStuck(state.stuck[item.index], 0, 0); break
        case KIND_FLIGHT: this.drawFlight(state); break
      }
    }
  }

  private shadow(x: number, z: number, radius: number): void {
    if (!this.project(x, 0, z)) return
    const ctx = this.ctx
    ctx.fillStyle = 'rgba(40, 80, 30, 0.25)'
    ctx.beginPath()
    ctx.ellipse(this.px, this.py, radius * this.ps, radius * this.ps * 0.25, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  private drawTree([x, z, size]: [number, number, number]): void {
    if (!this.project(x, 0, z)) return
    const ctx = this.ctx
    const s = this.ps * size
    const bx = this.px
    const by = this.py
    this.shadow(x, z, 1.6 * size)
    ctx.fillStyle = '#8A5A33'
    ctx.fillRect(bx - 0.18 * s, by - 2 * s, 0.36 * s, 2 * s)
    ctx.fillStyle = '#4FAE5A'
    ctx.beginPath()
    ctx.arc(bx, by - 3.1 * s, 1.5 * s, 0, Math.PI * 2)
    ctx.arc(bx - 0.9 * s, by - 2.4 * s, 1.05 * s, 0, Math.PI * 2)
    ctx.arc(bx + 0.9 * s, by - 2.4 * s, 1.05 * s, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#6CC970'
    ctx.beginPath()
    ctx.arc(bx - 0.4 * s, by - 3.5 * s, 0.75 * s, 0, Math.PI * 2)
    ctx.fill()
  }

  private drawSign(index: number): void {
    const z = SIGNS[index >> 1]
    const x = index & 1 ? SIGN_X : -SIGN_X
    if (!this.project(x, 0, z)) return
    const ctx = this.ctx
    const s = this.ps
    const bx = this.px
    const by = this.py
    ctx.fillStyle = WOOD
    ctx.fillRect(bx - 0.04 * s, by - 0.8 * s, 0.08 * s, 0.8 * s)
    ctx.fillStyle = 'white'
    ctx.strokeStyle = INK
    ctx.lineWidth = Math.max(1, 0.04 * s)
    ctx.beginPath()
    ctx.roundRect(bx - 0.32 * s, by - 1.12 * s, 0.64 * s, 0.36 * s, 0.08 * s)
    ctx.fill()
    ctx.stroke()
    if (s > 25) {
      ctx.fillStyle = INK
      ctx.font = SIGN_FONT
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.save()
      ctx.translate(bx, by - 0.94 * s)
      const k = Math.min(1.2, s / 55)
      ctx.scale(k, k)
      ctx.fillText(`${z}`, 0, 1)
      ctx.restore()
    }
  }

  private drawThing(state: ArcheryState, index: number): void {
    const thing = state.things[index]
    const t = state.worldT
    const x = thingX(thing, t)
    const y = thingY(thing, t)
    const ctx = this.ctx
    const since = t - thing.hitAt
    const wobble = since >= 0 && since < 0.6 ? Math.sin(since * 38) * 0.08 * (1 - since / 0.6) : 0

    if (thing.kind === 'target') {
      const r = thing.r
      if (thing.amp > 0) this.drawRail(thing)
      else this.shadow(x, thing.z, r * 0.9)
      // Easel legs, or a slider on the rail
      ctx.strokeStyle = WOOD
      const legBottom = thing.amp > 0 ? 0.55 : 0
      for (const lx of LEGS) {
        if (!this.project(x + lx * r, legBottom, thing.z + 0.1)) continue
        const ax = this.px
        const ay = this.py
        if (!this.project(x + lx * r * 0.4, y, thing.z + 0.05)) continue
        ctx.lineWidth = Math.max(1.5, 0.09 * this.ps)
        ctx.beginPath()
        ctx.moveTo(ax, ay)
        ctx.lineTo(this.px, this.py)
        ctx.stroke()
      }
      if (!this.project(x, y, thing.z)) return
      drawSprite(ctx, 'archery-target', this.px, this.py, TARGET_SPRITE * r * this.ps, wobble)
      this.drawStuckOn(state, index, x, y)
    } else if (thing.kind === 'balloon') {
      if (!this.project(x, y, thing.z)) return
      const s = this.ps
      const bx = this.px
      const by = this.py
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.lineWidth = Math.max(1, 0.025 * s)
      ctx.beginPath()
      ctx.moveTo(bx, by + thing.r * 1.05 * s)
      ctx.quadraticCurveTo(bx + 0.15 * s, by + thing.r * 2 * s, bx - 0.05 * s, by + thing.r * 3.2 * s)
      ctx.stroke()
      if (thing.color === 'gold') {
        const g = thing.r * 5 * s * (1 + 0.08 * Math.sin(t * 5))
        ctx.drawImage(this.sparkle, bx - g / 2, by - g / 2, g, g)
      }
      drawSprite(ctx, BALLOON_SPRITES[thing.color], bx, by + thing.r * 0.12 * s, BALLOON_SPRITE * thing.r * s,
        Math.sin(t * 1.1 + thing.phase) * 0.06)
      // The gold balloon is worth more: a star on it, so it does not read by its color alone
      if (thing.color === 'gold') drawStarMark(ctx, bx, by, thing.r * 0.5 * s)
    } else {
      this.shadow(x, thing.z, 0.7)
      if (!this.project(x, SCARECROW_CENTER, thing.z)) return
      const s = this.ps
      drawSprite(ctx, 'archery-scarecrow', this.px, this.py, SCARECROW_SPRITE * s, wobble)
      this.drawStuckOn(state, index, x, 0)
      if (thing.apple && this.project(x, SCARECROW_TOP + APPLE_R * 0.85, thing.z - 0.05)) {
        const g = APPLE_R * 4 * s
        ctx.globalAlpha = 0.6
        ctx.drawImage(this.sparkle, this.px - g / 2, this.py - g / 2, g, g)
        ctx.globalAlpha = 1
        drawSprite(ctx, 'archery-apple', this.px, this.py, APPLE_SPRITE * APPLE_R * this.ps)
      }
    }
  }

  private drawRail(thing: Thing): void {
    const ctx = this.ctx
    const half = thing.amp + thing.r * 1.2
    if (!this.project(thing.x - half, 0.5, thing.z + 0.15)) return
    const ax = this.px
    const ay = this.py
    const s = this.ps
    if (!this.project(thing.x + half, 0.5, thing.z + 0.15)) return
    const bx = this.px
    const ground = this.groundY(thing.z + 0.15)
    ctx.fillStyle = 'rgba(40, 80, 30, 0.22)'
    ctx.fillRect(ax, ground - 0.05 * s, bx - ax, 0.1 * s)
    ctx.fillStyle = '#7E74A0'
    ctx.fillRect(ax - 0.06 * s, ay, 0.12 * s, ground - ay)
    ctx.fillRect(bx - 0.06 * s, ay, 0.12 * s, ground - ay)
    ctx.fillStyle = '#F6F7FB'
    ctx.fillRect(ax, ay - 0.06 * s, bx - ax, 0.12 * s)
    ctx.fillStyle = '#7E74A0'
    ctx.fillRect(ax, ay + 0.04 * s, bx - ax, 0.04 * s)
  }

  private drawStuckOn(state: ArcheryState, index: number, x: number, y: number): void {
    for (const s of state.stuck) {
      if (s.active && s.thing === index) this.drawStuck(s, x, y)
    }
  }

  private drawStuck(s: Stuck, ox: number, oy: number): void {
    this.drawArrow(ox + s.x, oy + s.y, s.z - 0.02, s.dx, s.dy, s.dz, FLETCH_COLORS[s.color], true)
  }

  private drawFlight(state: ArcheryState): void {
    const f = state.flight
    const ctx = this.ctx
    // Trail: earlier points of the same closed-form flight
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'white'
    for (let k = 1; k <= 6; k++) {
      const t0 = Math.max(0, f.t - k * 0.025)
      const t1 = Math.max(0, f.t - (k - 1) * 0.025)
      if (!this.flightPoint(f, t0)) continue
      const ax = this.px
      const ay = this.py
      const s = this.ps
      if (!this.flightPoint(f, t1)) continue
      ctx.globalAlpha = 0.5 * (1 - k / 7)
      ctx.lineWidth = Math.max(1.5, 0.05 * Math.min(s, this.ps))
      ctx.beginPath()
      ctx.moveTo(ax, ay)
      ctx.lineTo(this.px, this.py)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    const t = f.t
    const x = f.ox + f.vx * t + 0.5 * f.wind * t * t
    const y = f.oy + f.vy * t - 0.5 * GRAVITY * t * t
    const z = f.oz + f.vz * t
    const dx = f.vx + f.wind * t
    const dy = f.vy - GRAVITY * t
    const len = Math.hypot(dx, dy, f.vz)
    this.drawArrow(x, y, z, dx / len, dy / len, f.vz / len, FLETCH_COLORS[f.color], false)
  }

  private flightPoint(f: ArcheryState['flight'], t: number): boolean {
    return this.project(f.ox + f.vx * t + 0.5 * f.wind * t * t, f.oy + f.vy * t - 0.5 * GRAVITY * t * t, f.oz + f.vz * t)
  }

  /** Arrow from its tip back along -d: shaft, head and two fletching fins. */
  private drawArrow(x: number, y: number, z: number, dx: number, dy: number, dz: number, fletch: string, stuck: boolean): void {
    const L = ARROW_LENGTH
    if (!this.project(x - dx * L, y - dy * L, z - dz * L)) return
    const tx = this.px
    const ty = this.py
    const ts = this.ps
    if (!this.project(x, y, z)) return
    const hx = this.px
    const hy = this.py
    const hs = this.ps
    const ctx = this.ctx
    let ex = hx - tx
    let ey = hy - ty
    const elen = Math.hypot(ex, ey)
    if (elen < 0.01) {
      ex = 0
      ey = -1
    } else {
      ex /= elen
      ey /= elen
    }
    const width = Math.max(2, 0.04 * (ts + hs) / 2)
    ctx.lineCap = 'round'
    ctx.strokeStyle = INK
    ctx.lineWidth = width + 2
    ctx.beginPath()
    ctx.moveTo(tx, ty)
    ctx.lineTo(hx, hy)
    ctx.stroke()
    ctx.strokeStyle = SHAFT
    ctx.lineWidth = width
    ctx.stroke()
    if (!stuck) {
      const head = Math.max(4, 0.09 * hs)
      ctx.fillStyle = '#B9C2D6'
      ctx.beginPath()
      ctx.moveTo(hx + ex * head, hy + ey * head)
      ctx.lineTo(hx - ey * head * 0.5, hy + ex * head * 0.5)
      ctx.lineTo(hx + ey * head * 0.5, hy - ex * head * 0.5)
      ctx.closePath()
      ctx.fill()
    }
    // Fins at the tail, across the shaft as seen on screen
    // Fins follow the arrow's length on screen, so an arrow seen from behind stays small
    const fl = Math.min(0.2 * ts, Math.max(4, elen * 0.3))
    const fw = Math.min(0.08 * ts, Math.max(3, elen * 0.12))
    ctx.fillStyle = fletch
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.5
    for (const side of SIDES) {
      ctx.beginPath()
      ctx.moveTo(tx, ty)
      ctx.lineTo(tx + ex * fl, ty + ey * fl)
      ctx.lineTo(tx + ex * fl * 0.3 - ey * fw * side, ty + ey * fl * 0.3 + ex * fw * side)
      ctx.lineTo(tx - ey * fw * side, ty + ex * fw * side)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
  }

  private drawParticles(state: ArcheryState): void {
    const ctx = this.ctx
    for (const p of state.particles) {
      if (!p.active || !this.project(p.x, p.y, p.z)) continue
      const size = Math.min(MAX_PARTICLE_PX, Math.max(2, p.size * this.ps))
      ctx.globalAlpha = Math.min(1, p.life * 1.5)
      ctx.fillStyle = p.color
      ctx.fillRect(this.px - size / 2, this.py - size / 2, size, size * 0.7)
    }
    ctx.globalAlpha = 1
  }

  private drawPopups(state: ArcheryState): void {
    const ctx = this.ctx
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of state.popups) {
      if (!p.active || !this.project(p.x, p.y, p.z)) continue
      const rise = (1 - p.life) * 60
      const pop = p.life > 0.85 ? 1 + (p.life - 0.85) * 3 : 1
      ctx.globalAlpha = Math.min(1, p.life * 3)
      ctx.font = p.big ? POPUP_BIG_FONT : POPUP_FONT
      ctx.save()
      ctx.translate(this.px, Math.max(40, this.py - rise))
      ctx.scale(pop, pop)
      drawOutlinedText(ctx, p.text, 0, 0, p.color, 7)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  // ------------------------------------------------------------- overlays

  private drawSlowmo(state: ArcheryState): void {
    const slow = state.slow
    if (slow < 0.02) return
    const ctx = this.ctx
    const bar = slow * this.height * 0.09
    ctx.fillStyle = 'rgba(20, 20, 50, 0.9)'
    ctx.fillRect(0, 0, this.width, bar)
    ctx.fillRect(0, this.height - bar, this.width, bar)
    ctx.globalAlpha = 0.1 * slow
    ctx.fillStyle = '#FFDC78'
    ctx.fillRect(0, bar, this.width, this.height - bar * 2)
    ctx.globalAlpha = 1
  }

  /** First-person bow on the bow-hand side, pointing at the reticle, string pulled by the draw. */
  private drawBow(state: ArcheryState): void {
    const ctx = this.ctx
    const W = this.width
    const H = this.height
    const side = state.input.side
    const drawing = state.input.phase === 'drawing' && state.turn === 'aim'
    const draw = drawing ? state.draw : 0
    const gx = W / 2 + side * W * 0.22 + (state.reticleX - W / 2) * 0.22
    const gy = H * 0.6 + (state.reticleY - H * 0.45) * 0.2
    const size = H * 0.56
    const tilt = side * 0.22 + ((state.reticleX - W / 2) / W) * 0.35
    // Mirror on the right so the string is always on the inside
    const m = -side
    const cos = Math.cos(tilt)
    const sin = Math.sin(tilt)
    const tipDx = (BOW_TIP_X - BOW_GRIP_X) * size * m
    const tipDy = BOW_TIP_Y * size
    const topX = gx + cos * tipDx + sin * tipDy
    const topY = gy + sin * tipDx - cos * tipDy
    const botX = gx + cos * tipDx - sin * tipDy
    const botY = gy + sin * tipDx + cos * tipDy
    const restX = (topX + botX) / 2
    const restY = (topY + botY) / 2
    const chinX = W / 2 + side * W * 0.07
    const chinY = H * 0.93
    const pull = draw * 0.85
    const nx = restX + (chinX - restX) * pull
    const ny = restY + (chinY - restY) * pull

    ctx.save()
    ctx.translate(gx, gy)
    ctx.rotate(tilt)
    ctx.scale(m, 1)
    ctx.drawImage(getSprite('archery-bow'), -size / 2 - BOW_GRIP_X * size, -size / 2, size, size)
    ctx.restore()

    // String
    const full = draw > 0.95
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = full ? '#FFD23F' : 'white'
    ctx.lineWidth = full ? 4 : 3
    ctx.beginPath()
    ctx.moveTo(topX, topY)
    ctx.lineTo(nx, ny)
    ctx.lineTo(botX, botY)
    ctx.stroke()

    if (drawing) {
      // Arrow from the nock toward the reticle, a little past the grip
      let dx = state.reticleX - nx
      let dy = state.reticleY - ny
      const dl = Math.hypot(dx, dy) || 1
      dx /= dl
      dy /= dl
      const length = Math.max(Math.hypot(gx - nx, gy - ny) + H * 0.1, H * 0.2)
      const ax = nx + dx * length
      const ay = ny + dy * length
      const w0 = H * 0.012
      const w1 = H * 0.006
      ctx.fillStyle = SHAFT
      ctx.strokeStyle = INK
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(nx - dy * w0, ny + dx * w0)
      ctx.lineTo(ax - dy * w1, ay + dx * w1)
      ctx.lineTo(ax + dy * w1, ay - dx * w1)
      ctx.lineTo(nx + dy * w0, ny - dx * w0)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      const head = H * 0.03
      ctx.fillStyle = '#B9C2D6'
      ctx.beginPath()
      ctx.moveTo(ax + dx * head, ay + dy * head)
      ctx.lineTo(ax - dy * head * 0.45, ay + dx * head * 0.45)
      ctx.lineTo(ax + dy * head * 0.45, ay - dx * head * 0.45)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      const fl = H * 0.07
      const fw = H * 0.028
      ctx.fillStyle = FLETCH_COLORS[state.shots % FLETCH_COLORS.length]
      for (const s of SIDES) {
        ctx.beginPath()
        ctx.moveTo(nx + dx * H * 0.01, ny + dy * H * 0.01)
        ctx.lineTo(nx + dx * fl, ny + dy * fl)
        ctx.lineTo(nx + dx * fl * 0.35 - dy * fw * s, ny + dy * fl * 0.35 + dx * fw * s)
        ctx.lineTo(nx - dy * fw * s * 0.8, ny + dx * fw * s * 0.8)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
      // Pull hand on the string
      this.glove(nx, ny, H * 0.04)
    }
    // Bow hand on the grip
    this.glove(gx, gy, H * 0.042)
  }

  private glove(x: number, y: number, r: number): void {
    const ctx = this.ctx
    ctx.fillStyle = SKIN
    ctx.strokeStyle = INK
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }

  private drawReticle(state: ArcheryState): void {
    const ctx = this.ctx
    const x = state.reticleX
    const y = state.reticleY
    const k = this.height / 800
    const drawing = state.input.phase === 'drawing' && state.turn === 'aim'
    const r = 26 * k + (drawing ? state.reticleShake * 0.35 : 6 * k)
    ctx.lineCap = 'round'
    if (!drawing) {
      ctx.setLineDash([8 * k, 8 * k])
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
      ctx.lineWidth = 4 * k
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      return
    }
    const draw = state.draw
    const color = draw >= 0.95 ? '#3DDC97' : draw >= 0.5 ? '#FFD23F' : '#FF5D5D'
    // Cross hair with a gap, dark outline under white
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? INK : 'white'
      ctx.lineWidth = (pass === 0 ? 7 : 3.5) * k
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.moveTo(x - r - 12 * k, y)
      ctx.lineTo(x - r * 0.45, y)
      ctx.moveTo(x + r * 0.45, y)
      ctx.lineTo(x + r + 12 * k, y)
      ctx.moveTo(x, y - r - 12 * k)
      ctx.lineTo(x, y - r * 0.45)
      ctx.moveTo(x, y + r * 0.45)
      ctx.lineTo(x, y + r + 12 * k)
      ctx.stroke()
    }
    ctx.fillStyle = color
    ctx.strokeStyle = INK
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(x, y, 5 * k, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    // Power ring
    const pr = r + 22 * k
    ctx.lineWidth = 10 * k
    ctx.strokeStyle = 'rgba(43, 45, 91, 0.45)'
    ctx.beginPath()
    ctx.arc(x, y, pr, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.arc(x, y, pr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * draw)
    ctx.stroke()
    // Held still at a strong draw: tell the player to let go
    if (state.input.letGo) {
      const pulse = 0.5 + 0.5 * Math.sin(playClock.now() / 120)
      ctx.strokeStyle = '#3DDC97'
      ctx.lineWidth = (4 + 3 * pulse) * k
      ctx.beginPath()
      ctx.arc(x, y, pr + (12 + 4 * pulse) * k, 0, Math.PI * 2)
      ctx.stroke()
      ctx.font = POPUP_FONT
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      drawOutlinedText(ctx, t('letGo'), x, y + pr + 46 * k, '#3DDC97', 7)
    }
  }

  private drawHud(state: ArcheryState): void {
    const ctx = this.ctx
    const { width: W, compact, scale } = beginHud(ctx, this.view)
    const { safe } = this.view
    // The left column (score, time bar, wind) starts below the Back button
    const top = BACK_BOTTOM / scale
    // A narrow screen: a shorter time bar, so the player box fits right of the column
    const bw = compact ? 90 : 170
    this.placeSelfView(compact ? safe.left + (24 + bw + 46) * scale : null)
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    ctx.font = SCORE_FONT
    drawOutlinedText(ctx, `${state.score}`, 24, top + 46, 'white', 8)

    // Time bar
    const left = state.timeLeft
    const frac = left / state.tuning.roundMs
    ctx.fillStyle = 'rgba(43, 45, 91, 0.55)'
    ctx.beginPath()
    ctx.roundRect(24, top + 60, bw, 20, 10)
    ctx.fill()
    ctx.fillStyle = frac > 0.33 ? '#3DDC97' : frac > 0.15 ? '#FFD23F' : '#FF5D5D'
    ctx.beginPath()
    ctx.roundRect(24, top + 60, Math.max(20, bw * frac), 20, 10)
    ctx.fill()
    ctx.font = SMALL_FONT
    drawOutlinedText(ctx, `${Math.ceil(left / 1000)}`, 24 + bw + 10, top + 78, 'white', 5)

    // Round and arrows left, in the middle of the top edge. A narrow screen has no room there:
    // they go under the player box in the top right corner, and show "3/10" for the words
    const box = this.selfBox
    const rx = compact ? (box.x + box.w / 2 - safe.left) / scale : W / 2
    // The round text starts 16 units below its line, so the row starts 8 units under the box
    const dy = compact ? (box.y + box.h - safe.top) / scale + 8 - 16 : 0
    const round = Math.min(state.round + 1, state.tuning.rounds)
    ctx.textAlign = 'center'
    const { rounds, arrows } = state.tuning
    drawOutlinedText(ctx, compact ? `${round}/${rounds}` : t('hud.round', { n: round, total: rounds }), rx, 34 + dy, 'white', 5)
    ctx.save()
    ctx.translate(0, dy)
    for (let i = 0; i < arrows; i++) {
      const ax = rx + (i - (arrows - 1) / 2) * 34
      const on = i < state.arrowsLeft
      ctx.globalAlpha = on ? 1 : 0.3
      ctx.strokeStyle = INK
      ctx.lineWidth = 7
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(ax, 76)
      ctx.lineTo(ax, 48)
      ctx.stroke()
      ctx.strokeStyle = SHAFT
      ctx.lineWidth = 3.5
      ctx.stroke()
      ctx.fillStyle = FLETCH_COLORS[i % FLETCH_COLORS.length]
      ctx.beginPath()
      ctx.moveTo(ax, 64)
      ctx.lineTo(ax - 8, 80)
      ctx.lineTo(ax, 76)
      ctx.lineTo(ax + 8, 80)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#B9C2D6'
      ctx.beginPath()
      ctx.moveTo(ax, 40)
      ctx.lineTo(ax - 6, 50)
      ctx.lineTo(ax + 6, 50)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
    ctx.globalAlpha = 1
    this.drawWind(state, 24 + bw / 2, top + 108)
    ctx.restore()
    this.compactHudBottom = compact ? safe.top + Math.max(top + 130, dy + 84) * scale : null
  }

  /**
   * The player box in the top right corner. On a narrow screen it gets smaller, so it stays
   * right of the score, time and wind column, which ends at `columnRight` (CSS pixels).
   */
  private placeSelfView(columnRight: number | null): void {
    const { width, safe } = this.view
    const aspect = this.cameraAspect()
    let h = Math.round(this.height * 0.22)
    let w = Math.round(h * aspect)
    if (columnRight !== null) {
      const room = width - safe.right - 16 - (columnRight + 8)
      if (w > room) {
        w = Math.round(room)
        h = Math.round(w / aspect)
      }
    }
    const box = this.selfBox
    box.w = w
    box.h = h
    box.x = width - safe.right - w - 16
    box.y = safe.top + 16
  }

  /** Little flag and an arrow showing which way and how hard the wind pushes. */
  private drawWind(state: ArcheryState, x: number, y: number): void {
    const ctx = this.ctx
    const wind = state.wind
    ctx.font = SMALL_FONT
    ctx.textAlign = 'center'
    if (wind === 0) {
      drawOutlinedText(ctx, t('wind.none'), x, y + 8, 'white', 5)
      return
    }
    const dir = Math.sign(wind)
    const len = 30 + Math.abs(wind) * 45
    const time = playClock.now() / 1000
    const x0 = x - (dir * len) / 2
    const x1 = x + (dir * len) / 2
    ctx.strokeStyle = INK
    ctx.lineWidth = 12
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.lineTo(x1, y)
    ctx.stroke()
    ctx.strokeStyle = '#8FE3FF'
    ctx.lineWidth = 6
    ctx.stroke()
    ctx.fillStyle = '#8FE3FF'
    ctx.strokeStyle = INK
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x1 + dir * 16, y)
    ctx.lineTo(x1 - dir * 2, y - 13)
    ctx.lineTo(x1 - dir * 2, y + 13)
    ctx.closePath()
    ctx.stroke()
    ctx.fill()
    // Moving dashes along the arrow, so it reads as blowing
    ctx.fillStyle = 'white'
    for (let i = 0; i < 3; i++) {
      const p = (time * (0.8 + Math.abs(wind)) + i / 3) % 1
      ctx.globalAlpha = Math.sin(p * Math.PI)
      ctx.fillRect(x0 + dir * len * p - 4, y - 1.5, 8, 3)
    }
    ctx.globalAlpha = 1
    ctx.textAlign = 'center'
    drawOutlinedText(ctx, t('wind'), x, y + 36, 'white', 5)
  }

  /** The player from the camera in a small window, with the bow and pull hands marked. */
  private drawSelfView(state: ArcheryState): void {
    const ctx = this.ctx
    const { x: px, y: py, w: pw, h: ph } = this.selfBox
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(px, py, pw, ph, 16)
    ctx.fillStyle = 'rgba(43, 45, 91, 0.35)'
    ctx.fill()
    ctx.clip()
    drawPlayer(ctx, this.body, px + pw / 2, py, ph, 'rgba(255, 255, 255, 0.8)', { light: '#FFE8A9' })
    const input = state.input
    if (input.seen && input.phase !== 'idle') {
      const bx = px + input.bowX * pw
      const by = py + input.bowY * ph
      const hx = px + input.pullX * pw
      const hy = py + input.pullY * ph
      if (input.phase === 'drawing') {
        ctx.strokeStyle = state.draw >= 0.95 ? '#3DDC97' : '#FFD23F'
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.moveTo(bx, by)
        ctx.lineTo(hx, hy)
        ctx.stroke()
      }
      ctx.lineWidth = 2.5
      ctx.strokeStyle = INK
      ctx.fillStyle = '#FFD23F'
      ctx.beginPath()
      ctx.arc(bx, by, 8, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#FF5DC8'
      ctx.beginPath()
      ctx.arc(hx, hy, 8, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(px, py, pw, ph, 16)
    ctx.stroke()
  }

  private drawMessages(state: ArcheryState, now: number): void {
    const ctx = this.ctx
    const W = this.width
    const H = this.height
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    let hint = ''
    const input = state.input
    if (now - input.noticeAt < NOTICE_MS && state.turn !== 'over') hint = input.notice
    else if (state.turn === 'aim' && input.seen) {
      if (input.phase === 'idle') hint = t('hint.armOut')
      else if (input.phase === 'ready') hint = state.shots === 0 ? t('hint.otherHand') : ''
      else if (state.draw < 0.3) hint = t('hint.pull')
    }
    if (hint) {
      const bob = Math.sin(playClock.now() / 260) * 4
      ctx.font = `900 ${Math.round(40 * textScale())}px ${FONT_FAMILY}`
      // Above the round banner while it shows
      // A narrow screen: the full-width line goes below the score, time and wind column
      const y = state.turn === 'banner' ? H * 0.32 - 76 : Math.max(H * 0.24, (this.compactHudBottom ?? 0) + 24)
      // A narrow screen (phone in portrait) shrinks the line until it fits
      const fit = Math.min(1, (W - 32) / ctx.measureText(hint).width)
      ctx.save()
      ctx.translate(W / 2, y + bob)
      ctx.scale(fit, fit)
      drawOutlinedText(ctx, hint, 0, 0, '#FFD23F', 8)
      ctx.restore()
    }

    const bigAge = state.clock - state.bigHitAt
    if (bigAge >= 0 && bigAge < 1600) {
      const pop = bigAge < 200 ? 0.5 + (bigAge / 200) * 0.7 : bigAge < 300 ? 1.2 - ((bigAge - 200) / 100) * 0.2 : 1
      ctx.globalAlpha = bigAge > 1300 ? 1 - (bigAge - 1300) / 300 : 1
      ctx.save()
      ctx.translate(W / 2, H * 0.24)
      ctx.font = BANNER_FONT
      const fit = bannerFit(ctx, state.bigHitText, W)
      ctx.scale(pop * fit, pop * fit)
      ctx.rotate(-0.05)
      drawOutlinedText(ctx, state.bigHitText, 0, 0, '#FFD23F', 12)
      ctx.restore()
      ctx.globalAlpha = 1
    }

    if (state.turn === 'banner') {
      const age = state.clock - state.turnAt
      const pop = age < 220 ? 0.4 + (age / 220) * 0.6 : 1
      const text = t('banner.round', { n: state.round + 1 })
      ctx.save()
      ctx.translate(W / 2, H * 0.32)
      ctx.font = BANNER_FONT
      const fit = bannerFit(ctx, text, W)
      ctx.scale(pop * fit, pop * fit)
      drawOutlinedText(ctx, text, 0, 0, 'white', 12)
      ctx.restore()
    } else if (state.turn === 'over') {
      ctx.save()
      ctx.translate(W / 2, H * 0.32)
      ctx.font = BANNER_FONT
      const fit = bannerFit(ctx, state.overText, W)
      ctx.scale(fit, fit)
      drawOutlinedText(ctx, state.overText, 0, 0, '#FFD23F', 12)
      ctx.restore()
    }
  }

  private drawDebug(state: ArcheryState): void {
    const ctx = this.ctx
    const i = state.input
    ctx.font = SMALL_FONT
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    // i18n-ignore
    drawOutlinedText(ctx, `${i.phase} side ${i.side} draw ${i.draw.toFixed(2)}${i.letGo ? ' let go' : ''} aim ${i.aimX.toFixed(2)},${i.aimY.toFixed(2)}`, 24, this.height - 90, 'white', 4)
  }
}

/** The scale at which a banner line (BANNER_FONT, set on `ctx`) fits a screen `width` wide (a phone held upright). */
function bannerFit(ctx: CanvasRenderingContext2D, text: string, width: number): number {
  return Math.min(1, (width - 40) / ctx.measureText(text).width)
}

/** A white five-point star with an ink outline around (x, y), `r` to its tips. */
function drawStarMark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const d = i % 2 === 0 ? r : r * 0.45
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  ctx.closePath()
  ctx.fillStyle = 'white'
  ctx.fill()
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(1.5, r * 0.18)
  ctx.strokeStyle = INK
  ctx.stroke()
}

function paintSky(ctx: CanvasRenderingContext2D, width: number, height: number, horizon: number): void {
  const h = horizon
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, SKY_TOP)
  sky.addColorStop(1, SKY_LOW)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, h + 2)
  ctx.fillStyle = GRASS
  ctx.fillRect(0, h, width, height - h)
  // Sun
  const sun = ctx.createRadialGradient(width * 0.2, h * 0.28, 0, width * 0.2, h * 0.28, h * 0.4)
  sun.addColorStop(0, 'rgba(255, 250, 220, 1)')
  sun.addColorStop(0.18, 'rgba(255, 240, 170, 1)')
  sun.addColorStop(0.2, 'rgba(255, 240, 170, 0.5)')
  sun.addColorStop(1, 'rgba(255, 240, 170, 0)')
  ctx.fillStyle = sun
  ctx.fillRect(0, 0, width, h)
  // Clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  for (const [cx, cy, s] of [[0.42, 0.22, 1], [0.7, 0.14, 1.3], [0.9, 0.34, 0.8], [0.08, 0.5, 0.7]]) {
    const x = cx * width
    const y = cy * h
    const r = s * h * 0.07
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.arc(x + r * 1.1, y + r * 0.2, r * 0.8, 0, Math.PI * 2)
    ctx.arc(x - r * 1.1, y + r * 0.25, r * 0.7, 0, Math.PI * 2)
    ctx.arc(x + r * 0.3, y - r * 0.5, r * 0.75, 0, Math.PI * 2)
    ctx.fill()
  }
  drawHills(ctx, width, h + 4, height * 0.13)
}
