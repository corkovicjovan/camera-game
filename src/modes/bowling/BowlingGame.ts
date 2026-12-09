import type { TrackedPerson } from '../../pose/PoseDetector'
import { AIM_RANGE, Lane, MAX_SPEED, MIN_SPEED, type LaneEvents } from './physics'
import { FRAMES, position, total } from './scoring'
import { FAST_SWING, SLOW_SWING, SwingDetector, type Throw } from './swing'

export type Phase = 'aim' | 'roll' | 'result' | 'over'
export type Outcome = 'strike' | 'spare' | 'gutter' | 'miss' | 'pins'

/** Bumpers are up in these first frames, and on the roll after a gutter ball. */
const BUMPER_FRAMES = 2
/** A new turn ignores swings this long, so a follow-through is not the next throw. */
const AIM_GRACE_MS = 700
/** Nobody swings for this long: the ball rolls by itself, gently and straight. */
const AUTO_ROLL_MS = 20000
/** The longest a roll can take, a safety net for pins that never settle. */
const MAX_ROLL_MS = 9000
/** How long the result shows, by outcome. */
export const RESULT_MS: Record<Outcome, number> = { strike: 2600, spare: 2200, gutter: 1600, miss: 1500, pins: 1500 }
const OVER_MS = 1800
/** Body moves this far across the camera frame (0-1) to aim from the middle to the edge. */
const AIM_STEP = 0.1
/** The standing spot follows the body slowly between turns, in 1/ms. */
const HOME_RATE = 0.0004

export interface Player {
  rolls: number[]
  seen: boolean
  centerX: number     // shoulder middle, camera frame 0-1
  homeX: number       // where the player stands normally; aim is the step away from it
  gutterBefore: boolean
  landmarks: TrackedPerson['landmarks'] | null
}

export interface GameEvents extends LaneEvents {
  turn(player: number, frame: number, roll: number): void
  release(player: number, speed: number, auto: boolean): void
  result(player: number, outcome: Outcome, pins: number): void
  bumpersUp(): void
}

export class BowlingGame {
  readonly lane: Lane
  readonly players: Player[] = [0, 1].map(() => ({
    rolls: [], seen: false, centerX: 0.5, homeX: 0.5, gutterBefore: false, landmarks: null
  }))
  readonly swing = new SwingDetector()
  phase: Phase = 'aim'
  /** Whose turn it is: 0 Blue (left), 1 Pink (right). */
  active = 0
  frame = 0
  roll = 0
  phaseStart = 0
  clock = 0
  aimX = 0
  outcome: Outcome = 'pins'
  lastPins = 0
  /** The last swing, for the debug view. */
  lastThrow: Throw | null = null
  /** Pins standing at the start of this roll. */
  private before = 10

  constructor(private readonly events: GameEvents) {
    this.lane = new Lane(events)
  }

  reset(): void {
    for (const p of this.players) {
      p.rolls.length = 0
      p.gutterBefore = false
    }
    this.clock = 0
    this.active = 0
    this.startTurn(true)
  }

  get winner(): 0 | 1 | 2 {
    const [a, b] = this.scores()
    return a === b ? 2 : a > b ? 0 : 1
  }

  scores(): [number, number] {
    return [total(this.players[0].rolls), total(this.players[1].rolls)]
  }

  /** Time in the current phase, ms. */
  get phaseTime(): number {
    return this.clock - this.phaseStart
  }

  setPeople(people: TrackedPerson[], aspect: number, now: number, dt: number): void {
    for (let i = 0; i < 2; i++) {
      const person = people[i]
      const p = this.players[i]
      if (!person) {
        p.landmarks = null
        continue
      }
      p.landmarks = person.landmarks
      p.centerX = person.bounds.rawCenterX
      if (!p.seen) {
        p.seen = true
        p.homeX = p.centerX
      }
      // The active player's spot holds still while aiming, so a step moves the ball
      const aiming = i === this.active && this.phase === 'aim'
      if (!aiming) p.homeX += (p.centerX - p.homeX) * Math.min(1, dt * HOME_RATE)
    }

    const me = this.players[this.active]
    if (this.phase !== 'aim' || !me.landmarks) return
    const shot = this.swing.update(me.landmarks, aspect, now)
    if (!this.swing.wound) {
      const target = clamp((me.centerX - me.homeX) / AIM_STEP, -1, 1) * AIM_RANGE
      this.aimX += (target - this.aimX) * 0.35
      this.lane.place(this.aimX)
    }
    if (shot && this.phaseTime > AIM_GRACE_MS) {
      this.lastThrow = shot
      const t = clamp((shot.speed - SLOW_SWING) / (FAST_SWING - SLOW_SWING), 0, 1)
      this.throwBall(MIN_SPEED + t * (MAX_SPEED - MIN_SPEED), shot.side * 0.85, false)
    }
  }

  update(deltaTime: number): void {
    this.clock += deltaTime
    switch (this.phase) {
      case 'aim':
        if (this.phaseTime > AUTO_ROLL_MS) this.throwBall(MIN_SPEED + 1, 0, true)
        break
      case 'roll':
        this.lane.update(deltaTime / 1000)
        if ((!this.lane.moving() && this.phaseTime > 1200) || this.phaseTime > MAX_ROLL_MS) this.endRoll()
        break
      case 'result':
        this.lane.update(deltaTime / 1000)
        if (this.phaseTime > RESULT_MS[this.outcome]) this.next()
        break
      case 'over':
        break
    }
  }

  /** True once the final scores have shown for a moment. */
  get finished(): boolean {
    return this.phase === 'over' && this.phaseTime > OVER_MS
  }

  private setPhase(phase: Phase): void {
    this.phase = phase
    this.phaseStart = this.clock
  }

  private throwBall(speed: number, side: number, auto: boolean): void {
    this.lane.release(speed, side)
    this.setPhase('roll')
    this.events.release(this.active, speed, auto)
  }

  private endRoll(): void {
    const me = this.players[this.active]
    const pins = this.lane.knocked()
    me.rolls.push(pins)
    const left = this.before - pins
    const fullRack = this.before === 10
    let outcome: Outcome = 'pins'
    if (left === 0) outcome = fullRack ? 'strike' : 'spare'
    else if (pins === 0) outcome = this.lane.ball.gutter ? 'gutter' : 'miss'
    me.gutterBefore = this.lane.ball.gutter
    this.outcome = outcome
    this.lastPins = pins
    this.setPhase('result')
    this.events.result(this.active, outcome, pins)
  }

  /** After the result: the same player rolls again, the other player's frame, or the end. */
  private next(): void {
    const me = this.players[this.active]
    const pos = position(me.rolls)
    if (pos.frame === this.frame && pos.frame < FRAMES) {
      this.roll = pos.roll
      // Last frame: a strike or a spare sets all ten pins again
      if (this.lane.standingCount() === 0) this.lane.rack()
      else this.lane.sweep()
      this.beginRoll(false)
      return
    }
    const blue = position(this.players[0].rolls).frame
    const pink = position(this.players[1].rolls).frame
    if (blue >= FRAMES && pink >= FRAMES) {
      this.lane.sweep()
      this.setPhase('over')
      return
    }
    // Blue and Pink take turns frame by frame; Blue starts each frame
    this.active = blue <= pink ? 0 : 1
    this.startTurn(false)
  }

  private startTurn(first: boolean): void {
    const pos = position(this.players[this.active].rolls)
    this.frame = pos.frame
    this.roll = pos.roll
    this.lane.rack()
    this.beginRoll(first)
  }

  private beginRoll(first: boolean): void {
    const me = this.players[this.active]
    this.before = this.lane.standingCount()
    const bumpers = this.frame < BUMPER_FRAMES || me.gutterBefore
    if (bumpers && !this.lane.bumpers && !first) this.events.bumpersUp()
    this.lane.bumpers = bumpers
    this.swing.reset()
    // The aim starts where the player stands now
    me.homeX = me.centerX
    this.aimX = 0
    this.lane.place(0)
    this.setPhase('aim')
    if (!first) this.events.turn(this.active, this.frame, this.roll)
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}
