import { atLevel, type Level } from '../../game/level'
import { particles } from '../../game/access'
import { FRAME_MS } from '../../game/types'
import { HAND, type TrackedHand } from '../../pose/HandDetector'
import type { Landmark } from '../../pose/PoseDetector'
import { coverRect, type Rect } from '../../renderer/body'
import { LEVELS, type Tuning } from './levels'
import type { PuppetSounds } from './sounds'
import { CHARACTERS, SNACKS, type Particle, type Popup, type Puppet, type Snack, type SnackKind } from './types'
import type { Bubble } from './text'

export const ROUND_MS = 70000
/** Yucky socks come only after this much play. */
const YUCKY_FROM_MS = 8000
/** Combo breaks after this long without a snack. */
const COMBO_MS = 4000

/** Head radius per palm length (wrist to middle knuckle), and its limits in screen heights. */
const HEAD_PER_PALM = 1.15
const HEAD_MIN = 0.07
const HEAD_MAX = 0.19
/** Mouth: open above ARM arms a chomp, closing below SHUT bites. */
const ARM = 0.45
const SHUT = 0.2
/** The calibrated closed/open distances (palm lengths) start here and stay this far apart. */
const CLOSED_START = 0.35
const OPEN_START = 1.0
const MIN_RANGE = 0.55
/** How fast the calibration forgets an extreme, per second. */
const CALIBRATION_RELAX = 0.08
/** Most hand roll the puppet shows; the rest is taken as the way the hand is held. */
const MAX_LEAN = 0.4
const NEUTRAL_MS = 700
const FADE_MS = 280
const HAPPY_MS = 700
export const YUCK_MS = 1800
export const BUBBLE_MS = 1100
export const POPUP_MS = 900
const PARTICLES = 160

function wrap(angle: number): number {
  return angle - Math.round(angle / (Math.PI * 2)) * Math.PI * 2
}

/** Game logic of Puppet Show: hands become puppets that chomp the snacks floating by. */
export class PuppetState {
  score = 0
  eatenCount = 0
  combo = 0
  bestCombo = 0
  /** Game time of the round, ms; 0 before it starts. */
  time = 0
  over = false
  readonly puppets: Puppet[] = []
  readonly snacks: Snack[] = []
  readonly popups: Popup[] = []
  readonly particles: Particle[] = Array.from({ length: PARTICLES }, () => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, size: 0, color: '', spark: false
  }))
  /** Last display time a snack was eaten, for the combo. */
  lastEatAt = -Infinity
  comboAt = -Infinity
  width = 0
  height = 0

  private aspect = 4 / 3
  private hands: readonly TrackedHand[] = []
  private nextSpawn = 0
  private lastStep = 0
  /** The character each hand side had last, so a hand found again gets its puppet back. */
  private readonly lastCharacter: Record<'Left' | 'Right', number> = { Right: 0, Left: 1 }
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)

  constructor(private readonly sounds: PuppetSounds) {}

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
  }

  setAspect(aspect: number): void {
    this.aspect = aspect
  }

  setHands(hands: readonly TrackedHand[] | undefined): void {
    this.hands = hands ?? []
  }

  /** A new round at the age preset `level`. */
  reset(level: Level): void {
    this.tuning = atLevel(LEVELS, level)
    this.score = this.eatenCount = this.combo = this.bestCombo = 0
    this.time = 0
    this.over = false
    this.snacks.length = 0
    this.popups.length = 0
    for (const p of this.particles) p.active = false
    this.nextSpawn = 600
    this.lastEatAt = this.comboAt = -Infinity
    for (const puppet of this.puppets) {
      puppet.eaten = 0
      puppet.grow = 1
    }
  }

  get playing(): boolean {
    return this.time > 0 && !this.over
  }

  /** Points per snack now: x2 from 4 in a row, x3 from 8. */
  get multiplier(): number {
    return this.combo >= 8 ? 3 : this.combo >= 4 ? 2 : 1
  }

  /** Game time; true when the round is over. */
  update(deltaTime: number, now: number): boolean {
    if (this.over) return true
    this.time += deltaTime
    const f = deltaTime / FRAME_MS
    if (now - this.lastEatAt > COMBO_MS) this.combo = 0

    this.nextSpawn -= deltaTime
    if (this.nextSpawn <= 0 && this.time < ROUND_MS - 1500) {
      const progress = this.time / ROUND_MS
      const { spawnStartMs, spawnEndMs } = this.tuning
      this.nextSpawn = spawnStartMs + (spawnEndMs - spawnStartMs) * progress
      if (this.snacks.filter(s => s.active).length < this.tuning.maxSnacks) this.spawn()
    }

    const gravity = this.height * this.tuning.gravity
    for (const s of this.snacks) {
      if (!s.active) continue
      s.x += s.vx * deltaTime
      if (s.floating) {
        s.phase += deltaTime * 0.003
        s.y = s.baseY + Math.sin(s.phase) * this.height * 0.025
      } else {
        s.vy += gravity * deltaTime
        s.y += s.vy * deltaTime
      }
      s.rot += s.spin * f
      const margin = s.r * 2.5
      if (s.x < -margin || s.x > this.width + margin || s.y > this.height + margin) s.active = false
    }
    let live = 0
    for (const s of this.snacks) if (s.active) this.snacks[live++] = s
    this.snacks.length = live

    if (this.time >= ROUND_MS) {
      this.over = true
      return true
    }
    return false
  }

  private spawn(): void {
    const kind = this.pickKind()
    const h = this.height
    const r = h * (kind.gold ? 0.07 : 0.06)
    // Most snacks fly toward a puppet's mouth, so even small hands get chances
    const target = this.puppets.length > 0 && Math.random() < 0.65
      ? this.puppets[Math.floor(Math.random() * this.puppets.length)]
      : null
    const y = Math.min(h * 0.72, Math.max(h * 0.22, target ? target.y + (Math.random() - 0.5) * h * 0.12 : h * (0.25 + Math.random() * 0.45)))
    const speed = (0.1 + Math.random() * 0.05) * this.tuning.speed * (1 + 0.45 * (this.time / ROUND_MS)) * this.width / 1000
    const floating = Math.random() < 0.7
    const snack: Snack = {
      kind, active: true, x: 0, y, vx: 0, vy: 0, baseY: y, floating, r,
      rot: (Math.random() - 0.5) * 0.6, spin: (Math.random() - 0.5) * 0.03, phase: Math.random() * Math.PI * 2,
      mouthOf: null, mouthAt: -Infinity
    }
    if (floating) {
      const fromLeft = target ? target.x > this.width / 2 : Math.random() < 0.5
      snack.x = fromLeft ? -r * 2 : this.width + r * 2
      snack.vx = fromLeft ? speed : -speed
    } else {
      // Tossed up from behind the stage, peaking at the target height
      const gravity = h * this.tuning.gravity
      snack.x = target ? target.x + (Math.random() - 0.5) * this.width * 0.15 : this.width * (0.2 + Math.random() * 0.6)
      snack.x = Math.min(this.width * 0.85, Math.max(this.width * 0.15, snack.x))
      snack.y = h + r
      snack.vy = -Math.sqrt(2 * gravity * (snack.y - y))
      snack.vx = (Math.random() - 0.5) * speed * 0.6
      this.sounds.toss()
    }
    this.snacks.push(snack)
  }

  private pickKind(): SnackKind {
    const cat = this.puppets.some(p => p.character.feature === 'cat')
    const weightOf = (k: SnackKind): number =>
      k.yucky && (!this.tuning.socks || this.time < YUCKY_FROM_MS) ? 0 : k.favorite && cat ? k.weight * 2 : k.weight
    let roll = Math.random() * SNACKS.reduce((sum, k) => sum + weightOf(k), 0)
    for (const kind of SNACKS) {
      roll -= weightOf(kind)
      if (roll < 0) return kind
    }
    return SNACKS[0]
  }

  // ------------------------------------------------------------- puppets

  /**
   * Every display frame, also before the round: turns the latest hands into puppets,
   * moves mouths, eyes and blinks, and lets puppets bite.
   */
  step(now: number): void {
    const dt = Math.min(50, this.lastStep ? now - this.lastStep : FRAME_MS)
    this.lastStep = now
    const rect = coverRect(this.width, this.height, this.aspect)

    for (const puppet of this.puppets) puppet.seen = false
    for (const hand of this.hands) {
      let puppet = this.puppets.find(p => p.handId === hand.id)
      if (!puppet) {
        puppet = this.addPuppet(hand, now)
        this.puppets.push(puppet)
      }
      puppet.seen = true
      this.pose(puppet, hand.landmarks, rect, dt)
    }

    for (const puppet of this.puppets) {
      puppet.shown = Math.max(0, Math.min(1, puppet.shown + (puppet.seen ? dt : -dt) / FADE_MS))
      puppet.grow += (1 + Math.min(0.35, puppet.eaten * 0.03) - puppet.grow) * Math.min(1, dt / 400)
      this.mouth(puppet, now)
      this.eyes(puppet, now, dt)
    }
    // Puppets whose hands are gone sink away, then leave
    for (let i = this.puppets.length - 1; i >= 0; i--) {
      if (!this.puppets[i].seen && this.puppets[i].shown === 0) this.puppets.splice(i, 1)
    }
    this.stepEffects(dt, now)
  }

  private addPuppet(hand: TrackedHand, now: number): Puppet {
    const used = new Set(this.puppets.map(p => p.character))
    let index = this.lastCharacter[hand.handedness]
    if (used.has(CHARACTERS[index])) {
      index = CHARACTERS.findIndex(c => !used.has(c))
      if (index < 0) index = hand.id % CHARACTERS.length
    }
    this.lastCharacter[hand.handedness] = index
    const character = CHARACTERS[index]
    this.sounds.hello(character.pitch)
    return {
      handId: hand.id, character, side: hand.handedness, seen: true, shown: 0,
      x: 0, y: 0, r: 0, ax: 1, ay: 0, ux: 0, uy: -1,
      wristX: 0, wristY: 0, armX: 0, armY: 0,
      open: 0, closedAt: CLOSED_START, openAt: OPEN_START, neutral: 0, armed: false,
      eaten: 0, grow: 1, happyAt: -Infinity, yuckAt: -Infinity, chompAt: -Infinity, talkAt: -Infinity,
      blinkAt: now + 1000 + Math.random() * 2000, lookX: 0.6, lookY: 0,
      bubble: null, bubbleAt: -Infinity
    }
  }

  /**
   * Hand to puppet. The head sits between the knuckles and the mouth; its snout points
   * from the wrist to the mouth; its top is on the side of the fingers (the thumb is the
   * lower jaw). This works for a side view (thumb below the fingers, like a sock puppet)
   * and for a palm facing the camera, since the part of the roll that does not change
   * (how the hand is held) is taken out slowly.
   */
  private pose(p: Puppet, lm: readonly Landmark[], rect: Rect, dt: number): void {
    const sx = (q: Landmark) => rect.x + q.x * rect.width
    const sy = (q: Landmark) => rect.y + q.y * rect.height
    const w = lm[HAND.wrist]
    const k = lm[HAND.middleKnuckle]
    const t = lm[HAND.thumbTip]
    const i = lm[HAND.indexTip]
    const m = lm[HAND.middleTip]
    const wx = sx(w), wy = sy(w)
    const kx = sx(k), ky = sy(k)
    const tx = sx(t), ty = sy(t)
    const fx = (sx(i) + sx(m)) / 2, fy = (sy(i) + sy(m)) / 2
    const palm = Math.max(1, Math.hypot(kx - wx, ky - wy))

    // Mouth: thumb tip to the index and middle tips, in palm lengths, against this hand's range
    const d = (Math.hypot(tx - sx(i), ty - sy(i)) + Math.hypot(tx - sx(m), ty - sy(m))) / 2 / palm
    const relax = Math.min(1, (CALIBRATION_RELAX * dt) / 1000)
    p.closedAt = d < p.closedAt ? d : p.closedAt + (d - p.closedAt) * relax
    p.openAt = d > p.openAt ? d : p.openAt + (d - p.openAt) * relax
    p.openAt = Math.max(p.openAt, p.closedAt + MIN_RANGE)
    const raw = Math.min(1, Math.max(0, (d - p.closedAt) / (p.openAt - p.closedAt)))
    // A small dead zone at both ends, so a closed mouth closes all the way
    const target = Math.min(1, Math.max(0, (raw - 0.1) / 0.8))
    p.open += (target - p.open) * Math.min(1, dt / 40)

    // Snout direction: wrist to the middle of the mouth
    const mx = (tx + fx) / 2, my = (ty + fy) / 2
    let ax = mx - wx, ay = my - wy
    const len = Math.hypot(ax, ay) || 1
    ax /= len
    ay /= len
    // Top of the head: across the snout, on the side of the fingers (thumb to fingers,
    // thumb knuckle to index knuckle, so it also works with the mouth shut)
    const vx = fx - tx + sx(lm[HAND.indexKnuckle]) - sx(lm[HAND.thumbKnuckle])
    const vy = fy - ty + sy(lm[HAND.indexKnuckle]) - sy(lm[HAND.thumbKnuckle])
    let side = -ay * vx + ax * vy
    if (Math.abs(side) < 0.05 * Math.hypot(vx, vy)) side = -ay * p.ux + ax * p.uy
    const sign = side >= 0 ? 1 : -1
    let ux = -ay * sign, uy = ax * sign

    // Roll: 0 when the top points up. Show at most MAX_LEAN of it; the rest is how the hand is held
    const roll = Math.atan2(ux, -uy)
    const neutral = roll - Math.max(-MAX_LEAN, Math.min(MAX_LEAN, roll))
    p.neutral = wrap(p.neutral + wrap(neutral - p.neutral) * (1 - Math.exp(-dt / NEUTRAL_MS)))
    const c = Math.cos(-p.neutral), s = Math.sin(-p.neutral)
    ;[ax, ay] = [ax * c - ay * s, ax * s + ay * c]
    ;[ux, uy] = [ux * c - uy * s, ux * s + uy * c]
    p.ax = ax
    p.ay = ay
    p.ux = ux
    p.uy = uy

    p.r = Math.min(HEAD_MAX * this.height, Math.max(HEAD_MIN * this.height, palm * HEAD_PER_PALM))
    p.x = (kx + mx) / 2
    p.y = (ky + my) / 2
    p.wristX = wx
    p.wristY = wy
    // The forearm goes on from the wrist, away from the knuckles
    p.armX = wx + (wx - kx) * 1.5
    p.armY = wy + (wy - ky) * 1.5
  }

  /** Centre of the mouth on screen and how close a snack must be to get bitten. */
  mouthZone(p: Puppet): { x: number; y: number; radius: number } {
    const r = p.r * p.grow
    return {
      x: p.x + p.ax * r * 0.6 - p.ux * r * 0.1,
      y: p.y + p.ay * r * 0.6 - p.uy * r * 0.1,
      radius: r * this.tuning.mouthReach
    }
  }

  private mouth(p: Puppet, now: number): void {
    if (!p.seen) return
    if (p.open > ARM) {
      p.armed = true
      // Snacks inside the open mouth, so a bite a moment later still counts
      if (this.playing) {
        const zone = this.mouthZone(p)
        for (const s of this.snacks) {
          if (Math.hypot(s.x - zone.x, s.y - zone.y) < zone.radius + s.r * 0.5) {
            s.mouthOf = p
            s.mouthAt = now
          }
        }
      }
    } else if (p.armed && p.open < SHUT) {
      p.armed = false
      p.chompAt = now
      this.sounds.chomp()
      if (!this.bite(p, now)) this.talk(p, now)
    }
  }

  /** Eats every snack in the mouth (or that was in it a moment ago). True when one was eaten. */
  private bite(p: Puppet, now: number): boolean {
    if (!this.playing) return false
    const zone = this.mouthZone(p)
    let ate = false
    for (const s of this.snacks) {
      if (!s.active) continue
      const inside = Math.hypot(s.x - zone.x, s.y - zone.y) < zone.radius + s.r * 0.5
      if (!inside && !(s.mouthOf === p && now - s.mouthAt < this.tuning.biteGraceMs)) continue
      s.active = false
      ate = true
      this.eat(p, s, zone, now)
    }
    return ate
  }

  private eat(p: Puppet, s: Snack, zone: { x: number; y: number }, now: number): void {
    this.crumbs(zone.x, zone.y, s.kind.crumb, s.kind.gold ? 18 : 10, s.kind.gold === true)
    if (s.kind.yucky) {
      p.yuckAt = now
      this.say(p, 'say.bleh', now)
      this.combo = 0
      this.sounds.yuck()
      return
    }
    if (now - this.lastEatAt > COMBO_MS) this.combo = 0
    const before = this.multiplier
    this.combo++
    this.bestCombo = Math.max(this.bestCombo, this.combo)
    this.lastEatAt = now
    const favorite = s.kind.favorite === p.character.feature
    const points = s.kind.points * (favorite ? 2 : 1) * this.multiplier
    this.score += points
    this.eatenCount++
    p.eaten++
    p.happyAt = now
    this.popups.push({
      x: zone.x, y: zone.y - p.r * 0.6, text: `+${points}`,
      color: s.kind.gold ? '#FFD23F' : favorite ? '#FF7EB6' : 'white', at: now, big: s.kind.gold === true || points >= 4
    })
    this.sounds.yum(p.character.pitch, this.combo)
    if (s.kind.gold) {
      this.sounds.gold()
      this.say(p, 'say.wow', now)
    } else if (favorite) {
      this.say(p, 'say.yumYum', now)
    } else if (this.combo % 3 === 0) {
      this.say(p, this.combo >= 6 ? 'say.yummy' : 'say.yum', now)
    }
    if (this.multiplier > before) {
      this.comboAt = now
      this.sounds.combo(this.multiplier)
    }
  }

  /** Opening and closing without food: the puppet babbles. */
  private talk(p: Puppet, now: number): void {
    this.sounds.babble(p.character.pitch)
    p.talkAt = now
    if (now - p.bubbleAt > BUBBLE_MS + 300) {
      const words = p.character.words
      this.say(p, words[Math.floor(Math.random() * words.length)], now)
    }
  }

  private say(p: Puppet, text: Bubble, now: number): void {
    p.bubble = text
    p.bubbleAt = now
  }

  /** Blinks, and eyes that follow the nearest snack. */
  private eyes(p: Puppet, now: number, dt: number): void {
    if (now > p.blinkAt + 140) p.blinkAt = now + 1800 + Math.random() * 3200
    let best: Snack | null = null
    let bestDistance = Infinity
    for (const s of this.snacks) {
      const distance = Math.hypot(s.x - p.x, s.y - p.y)
      if (distance < bestDistance) {
        bestDistance = distance
        best = s
      }
    }
    // In the head's own frame: x toward the snout, y down
    let lx = 0.7, ly = 0.1
    if (best) {
      const dx = (best.x - p.x) / (bestDistance || 1)
      const dy = (best.y - p.y) / (bestDistance || 1)
      lx = dx * p.ax + dy * p.ay
      ly = -(dx * p.ux + dy * p.uy)
    }
    const k = Math.min(1, dt / 120)
    p.lookX += (lx - p.lookX) * k
    p.lookY += (ly - p.lookY) * k
  }

  isHappy(p: Puppet, now: number): boolean {
    return now - p.happyAt < HAPPY_MS
  }

  // ------------------------------------------------------------- effects

  private crumbs(x: number, y: number, color: string, count: number, sparks: boolean): void {
    count = particles(count)
    let made = 0
    for (const p of this.particles) {
      if (p.active) continue
      const angle = Math.random() * Math.PI * 2
      const speed = 0.08 + Math.random() * 0.25
      p.active = true
      p.x = x
      p.y = y
      p.vx = Math.cos(angle) * speed
      p.vy = Math.sin(angle) * speed - 0.1
      p.life = 1
      p.size = this.height * (0.006 + Math.random() * 0.008)
      p.spark = sparks && made % 2 === 0
      p.color = p.spark ? '#FFF6B0' : color
      if (++made >= count) break
    }
  }

  private stepEffects(dt: number, now: number): void {
    for (const p of this.particles) {
      if (!p.active) continue
      p.vy += 0.0006 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.life -= dt / 700
      if (p.life <= 0) p.active = false
    }
    let live = 0
    for (const popup of this.popups) if (now - popup.at < POPUP_MS) this.popups[live++] = popup
    this.popups.length = live
  }
}
