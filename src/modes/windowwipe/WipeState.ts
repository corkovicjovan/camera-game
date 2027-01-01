import { playClock } from '../../game/playClock'
import { aimBodyPoints, BP, newBodyPoints, type BodyPoints } from '../../game/bodyPoints'
import { easeHitPoints } from '../../game/hitPoints'
import { atLevel, type Level } from '../../game/level'
import type { TrackedPerson } from '../../pose/PoseDetector'
import { coverRect } from '../../renderer/body'
import { Fog, type Dirt } from './Fog'
import { LEVELS, type Tuning } from './levels'
import { MAX_PEOPLE } from './meta'
import { PICTURES, type Picture } from './pictures'

/** Pictures in one round. There is no fail: the round ends when all are found. */
export const PICTURES_PER_ROUND = 5
export { MAX_PEOPLE }

/** "I can see something!" at this clean share. */
const HALFWAY = 0.35
/**
 * Help for small kids: past the stall share, a picture that gets no cleaner for a while shows
 * by itself; and any picture shows by itself after some wiping (see levels.ts). A gain
 * smaller than STALL_GAIN does not count.
 */
const STALL_GAIN = 0.02
/** Phase lengths, ms. */
const CLEAR_MS = 1300
const REVEAL_MS = 3400
const FOG_MS = 1300
const MEASURE_MS = 250
/** A player counts as gone after this long without a pose; the help timers then wait. */
const LOST_MS = 600
/** Brush of the forearm, in hand brushes: it wipes a narrower band. */
const ARM_BRUSH = 0.5
const HEAD = { lift: 0, size: 1 }

/**
 * wipe: the players clean the window. clearing: the rest of the dirt melts away. reveal: the
 * picture shows. fogging: new dirt covers the window, then the next picture is behind it.
 */
export type Phase = 'wipe' | 'clearing' | 'reveal' | 'fogging' | 'done'

export interface WipeEvents {
  /** A new dirty window to wipe; `first` for the first picture of the round. */
  start(dirt: Dirt, first: boolean): void
  halfway(): void
  /** Clean enough: the rest of the dirt melts away. */
  clear(): void
  reveal(picture: Picture): void
  /** New dirt comes. */
  cover(dirt: Dirt): void
  /** A hand wiped this far this frame, px per 60 Hz frame. */
  rub(speed: number): void
}

export interface Wiper {
  points: BodyPoints
  seenAt: number
}

export class WipeState {
  width = 0
  height = 0
  phase: Phase = 'wipe'
  /** Game ms in this phase. */
  phaseTime = 0
  /** Pictures found this round. */
  found = 0
  /** Index in PICTURES of the picture behind the window. */
  picture = 0
  dirt: Dirt = 'fog'
  /** Clean share of the window at the last measure. */
  share = 0
  readonly fog = new Fog()
  readonly wipers: Wiper[] = Array.from({ length: MAX_PEOPLE }, () => ({ points: newBodyPoints(), seenAt: -Infinity }))
  /** Hand brush radius, px. */
  brush = 30

  private order: number[] = []
  private wipeTime = 0
  private measureTimer = 0
  private saidHalfway = false
  /** False until the first wipe frame of a picture, whose last hand spots are old. */
  private primed = false
  /** The clean share at the last real gain, and the wipe time then. */
  private gainShare = 0
  private gainAt = 0
  private lastTick = playClock.now()
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)

  constructor(private readonly events: WipeEvents) {}

  /** This clean share shows the picture: corners far from the kid need not be wiped. */
  get goal(): number {
    return this.tuning.goal
  }

  /** How much of the dirt shows: it melts while clearing and rolls in while fogging. */
  get dirtAlpha(): number {
    if (this.phase === 'clearing') return 1 - Math.min(1, this.phaseTime / CLEAR_MS)
    if (this.phase === 'reveal' || this.phase === 'done') return 0
    if (this.phase === 'fogging') return Math.min(1, this.phaseTime / FOG_MS)
    return 1
  }

  /** 0 to 1 through the reveal, for the effects. */
  get revealProgress(): number {
    return this.phase === 'reveal' ? Math.min(1, this.phaseTime / REVEAL_MS) : 0
  }

  isPresent(i: number, now: number): boolean {
    return now - this.wipers[i].seenAt < LOST_MS
  }

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
    const fresh = this.fog.empty
    this.fog.resize(width, height)
    if (fresh) this.fog.fill(this.dirt)
    for (const w of this.wipers) for (const pt of w.points) pt.visible = false
  }

  /** A new round at the age preset `level`. */
  reset(level: Level): void {
    this.tuning = atLevel(LEVELS, level)
    this.order = PICTURES.map((_, i) => i)
    for (let i = this.order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[this.order[i], this.order[j]] = [this.order[j], this.order[i]]
    }
    this.found = 0
    this.picture = this.order[0]
    this.dirt = 'fog'
    if (!this.fog.empty) this.fog.fill(this.dirt)
    this.enter('wipe')
    this.startPicture()
  }

  setPlayers(players: readonly (TrackedPerson | null)[], aspect: number, now: number): void {
    const rect = coverRect(this.width, this.height, aspect)
    this.brush = Math.max(26, rect.height * this.tuning.handBrush)
    for (let i = 0; i < MAX_PEOPLE; i++) {
      const person = players[i]
      if (person && aimBodyPoints(this.wipers[i].points, person, rect, this.brush, HEAD)) this.wipers[i].seenAt = now
    }
  }

  /** Eases the drawn points toward the camera positions; runs every display frame. */
  trackPoints(now: number): void {
    const dt = Math.min(now - this.lastTick, 50)
    this.lastTick = now
    for (let i = 0; i < MAX_PEOPLE; i++) easeHitPoints(this.wipers[i].points, dt, this.isPresent(i, now))
  }

  update(deltaTime: number, now: number): void {
    this.phaseTime += deltaTime
    switch (this.phase) {
      case 'wipe':
        this.updateWipe(deltaTime, now)
        break
      case 'clearing':
        if (this.phaseTime >= CLEAR_MS) {
          this.enter('reveal')
          this.events.reveal(PICTURES[this.picture])
        }
        break
      case 'reveal':
        if (this.phaseTime < REVEAL_MS) break
        this.found++
        if (this.found >= PICTURES_PER_ROUND) {
          this.enter('done')
          break
        }
        this.dirt = this.dirt === 'fog' ? 'mud' : 'fog'
        this.fog.fill(this.dirt)
        this.enter('fogging')
        this.events.cover(this.dirt)
        break
      case 'fogging':
        if (this.phaseTime < FOG_MS) break
        this.picture = this.order[this.found % this.order.length]
        this.enter('wipe')
        this.startPicture()
        break
      case 'done':
        break
    }
    // Hands that move during the other phases do not draw a line from their old spot
    for (const w of this.wipers) {
      for (const pt of w.points) {
        pt.lastX = pt.x
        pt.lastY = pt.y
      }
    }
  }

  private enter(phase: Phase): void {
    this.phase = phase
    this.phaseTime = 0
  }

  private startPicture(): void {
    this.wipeTime = 0
    this.measureTimer = 0
    this.share = 0
    this.gainShare = 0
    this.gainAt = 0
    this.saidHalfway = false
    this.primed = false
  }

  private updateWipe(deltaTime: number, now: number): void {
    if (!this.primed) {
      this.primed = true
      this.events.start(this.dirt, this.found === 0)
      return
    }
    let anyone = false
    let fastest = 0
    const frames = deltaTime / (1000 / 60)
    for (let i = 0; i < MAX_PEOPLE; i++) {
      if (!this.isPresent(i, now)) continue
      anyone = true
      const pts = this.wipers[i].points
      for (const [hand, elbow] of [[BP.leftHand, BP.leftElbow], [BP.rightHand, BP.rightElbow]] as const) {
        const h = pts[hand]
        if (!h.visible) continue
        this.fog.wipe(h.lastX, h.lastY, h.x, h.y, this.brush)
        if (frames > 0) fastest = Math.max(fastest, Math.hypot(h.x - h.lastX, h.y - h.lastY) / frames)
        // The forearm wipes too: big arm circles clean a lot
        const e = pts[elbow]
        if (e.visible) this.fog.wipe(e.x, e.y, h.x, h.y, this.brush * ARM_BRUSH)
      }
    }
    if (fastest > 0) this.events.rub(fastest)
    // The help timers wait while nobody is in view
    if (!anyone) return
    this.wipeTime += deltaTime

    this.measureTimer += deltaTime
    if (this.measureTimer < MEASURE_MS) return
    this.measureTimer = 0
    this.share = this.fog.cleanShare()
    if (this.share >= this.gainShare + STALL_GAIN) {
      this.gainShare = this.share
      this.gainAt = this.wipeTime
    }
    if (!this.saidHalfway && this.share >= HALFWAY) {
      this.saidHalfway = true
      this.events.halfway()
    }
    const { goal, stallShare, stallMs, helpMs } = this.tuning
    const stalled = this.share >= stallShare && this.wipeTime - this.gainAt >= stallMs
    if (this.share >= goal || stalled || this.wipeTime >= helpMs) {
      this.enter('clearing')
      this.events.clear()
    }
  }
}
