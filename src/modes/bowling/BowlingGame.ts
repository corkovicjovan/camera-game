import { atLevel, type Level } from '../../game/level'
import { clamp } from '../../game/math'
import { torsoLength, type BodyProfile } from '../../pose/calibration'
import { LM, type TrackedPerson } from '../../pose/PoseDetector'
import { LEVELS, type Tuning } from './levels'
import { AIM_RANGE, BALL_R, Lane, MAX_SPEED, MIN_SPEED, type LaneEvents } from './physics'
import { position, total } from './scoring'
import { SwingDetector, type Throw } from './swing'

export type Phase = 'aim' | 'roll' | 'result' | 'over'
export type Outcome = 'strike' | 'spare' | 'gutter' | 'miss' | 'pins'

/** A new turn ignores swings this long, so a follow-through is not the next throw. */
const AIM_GRACE_MS = 700
/** A bowler in view who cannot swing gets a gentle roll after this much aim time. */
const AUTO_ROLL_MS = 20000
/** A longer gap between poses is not aim time (as in SwingDetector). */
const AIM_GAP_MS = 400
/** Wait out the walk back. Allow a little sway, but not a slow step across the frame. */
const SETTLE_MS = 500
const SETTLE_X = 0.015
/** Let a grown-up skip the frame if the bowler has left. */
const SKIP_AFTER_MS = 1500
/** The longest a roll can take, a safety net for pins that never settle. */
const MAX_ROLL_MS = 9000
/** How long the result shows, by outcome. */
export const RESULT_MS: Record<Outcome, number> = { strike: 2600, spare: 2200, gutter: 1600, miss: 1500, pins: 1500 }
const OVER_MS = 1800
/** Body moves this far across the camera frame (0-1) to aim from the middle to the edge. */
const AIM_STEP = 0.1
/** The standing spot follows the body slowly between turns, in 1/ms. */
const HOME_RATE = 0.0004
/** Seated: a lean of the shoulders this many torso lengths aims from the middle to the edge. */
const AIM_LEAN = 0.4

export interface Player {
  rolls: number[]
  seen: boolean
  centerX: number     // body middle (seated: shoulder middle), camera frame 0-1
  homeX: number       // where the player stands normally; aim is the step away from it
  gutterBefore: boolean
  landmarks: TrackedPerson['landmarks'] | null
  /** Body sizes from the calibration; null: average sizes. */
  body: BodyProfile | null
}

export interface GameEvents extends LaneEvents {
  turn(player: number, frame: number, roll: number): void
  release(player: number, speed: number, auto: boolean): void
  result(player: number, outcome: Outcome, pins: number): void
  bumpersUp(): void
}

export class BowlingGame {
  readonly lane: Lane
  readonly players: Player[]
  readonly swing = new SwingDetector()
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  tuning: Tuning = atLevel(LEVELS, 1)
  phase: Phase = 'aim'
  /** Whose turn it is: 0 Blue (left), 1 Pink (right). A solo game has only player 0. */
  active = 0
  frame = 0
  roll = 0
  phaseStart = 0
  clock = 0
  /** Where the ball goes at the head pin row; the step away from the home spot sets it. */
  aimX = 0
  outcome: Outcome = 'pins'
  lastPins = 0
  /** The last swing, for the debug view. */
  lastThrow: Throw | null = null
  /** Pins standing at the start of this roll. */
  private before = 10
  /** At least one fresh observation is required to advance the aim clock. */
  private bowlerSeen = false
  private interrupted = false
  private settling: { x: number; since: number } | null = null
  private sincePose = 0
  /** Seated play (set in reset): a lean of the shoulders aims instead of a step. */
  private seated = false

  constructor(private readonly events: GameEvents, count: 1 | 2) {
    this.lane = new Lane(events)
    this.players = Array.from({ length: count }, () => ({
      rolls: [], seen: false, centerX: 0.5, homeX: 0.5, gutterBefore: false, landmarks: null, body: null
    }))
  }

  /** A new game at the age preset `level`. */
  reset(level: Level, seated = false): void {
    this.tuning = atLevel(LEVELS, level)
    this.seated = seated
    this.swing.seated = seated
    this.lane.ballR = BALL_R * this.tuning.ballSize
    for (const p of this.players) {
      p.rolls.length = 0
      p.gutterBefore = false
    }
    this.clock = 0
    this.active = 0
    this.startTurn(true)
  }

  /** Body sizes per player, from the calibration, in player order. */
  setBodies(bodies: readonly (BodyProfile | null)[]): void {
    this.players.forEach((p, i) => { p.body = bodies[i] ?? null })
    this.swing.configure(this.players[this.active].body)
  }

  /** The 2-player winner: 0 Blue, 1 Pink, 2 a tie. */
  get winner(): 0 | 1 | 2 {
    const [a, b] = this.scores()
    return a === b ? 2 : a > b ? 0 : 1
  }

  scores(): number[] {
    return this.players.map((p) => total(p.rolls, this.tuning.frames))
  }

  /** Time in the current phase, ms. */
  get phaseTime(): number {
    return this.clock - this.phaseStart
  }

  /** Poses by player number (pose/players); null for a player out of view, who may wait for their turn. */
  setPeople(people: readonly (TrackedPerson | null)[], aspect: number, now: number, dt: number): void {
    for (let i = 0; i < this.players.length; i++) {
      const person = people[i]
      const p = this.players[i]
      if (!person) {
        p.landmarks = null
        continue
      }
      p.landmarks = person.landmarks
      const lm = person.landmarks
      p.centerX = this.seated ? (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2 : person.bounds.rawCenterX
      const aiming = i === this.active && this.phase === 'aim'
      if (!p.seen) {
        p.seen = true
        // Tracking can also be reset during a paused turn, with no gap on the play clock.
        if (aiming && this.phaseTime > 0) this.interrupted = true
        else p.homeX = p.centerX
      }
      // The active player's spot holds still while aiming, so a step moves the ball
      if (!aiming) p.homeX += (p.centerX - p.homeX) * Math.min(1, dt * HOME_RATE)
    }

    const me = this.players[this.active]
    if (this.phase !== 'aim') return
    this.bowlerSeen = me.landmarks !== null
    if (!me.landmarks) {
      this.interrupted = true
      return
    }
    // Coming back at a new spot is not a step to aim or the end of an old swing.
    if (this.interrupted || this.sincePose > AIM_GAP_MS || dt > AIM_GAP_MS) {
      this.settling = { x: me.centerX, since: now }
      this.aimX = 0
      this.lane.aim(0)
      this.swing.reset()
    }
    // Compare with the start of the quiet stretch, not just the previous camera frame.
    // A kid who keeps moving can still swing or get the gentle automatic roll, straight ahead.
    if (this.settling) {
      if (Math.abs(me.centerX - this.settling.x) > SETTLE_X) {
        this.settling.x = me.centerX
        this.settling.since = now
      } else if (now - this.settling.since >= SETTLE_MS) {
        me.homeX = me.centerX
        this.settling = null
      }
    }
    const shot = this.swing.update(me.landmarks, aspect, now)
    if (!this.settling && !this.swing.wound) {
      // Seated, the shoulders lean instead of a step, with more gain: a lean is a short move
      const away = this.seated
        ? ((me.centerX - me.homeX) * aspect) / (torsoLength(me.landmarks, aspect) * AIM_LEAN)
        : (me.centerX - me.homeX) / AIM_STEP
      const target = clamp(away, -1, 1) * AIM_RANGE
      this.aimX += (target - this.aimX) * 0.35
      this.lane.aim(this.aimX)
    }
    if (shot && this.phaseTime > AIM_GRACE_MS) {
      this.lastThrow = shot
      this.throwBall(MIN_SPEED + shot.power * (MAX_SPEED - MIN_SPEED), false)
    }
  }

  get canSkip(): boolean {
    return this.players.length === 2 && this.phase === 'aim' && !this.bowlerSeen && this.sincePose >= SKIP_AFTER_MS
  }

  /** Leave already earned pins in place. Only unplayed rolls of this frame score zero. */
  skipTurn(): void {
    if (!this.canSkip) return
    const rolls = this.players[this.active].rolls
    while (position(rolls, this.tuning.frames).frame === this.frame) rolls.push(0)
    this.next()
  }

  update(deltaTime: number): void {
    // The shell can stop sending poses altogether. Only commit aim time on a new
    // observation of this bowler; neither absence nor the gap on return can roll a ball.
    if (this.phase === 'aim') {
      this.sincePose += deltaTime
      if (!this.bowlerSeen) return
      this.bowlerSeen = false
      if (!this.interrupted && this.sincePose <= AIM_GAP_MS) this.clock += this.sincePose
      this.interrupted = false
      this.sincePose = 0
      if (this.phaseTime > AUTO_ROLL_MS) this.throwBall(MIN_SPEED + 1, true)
      return
    }
    this.clock += deltaTime
    switch (this.phase) {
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

  private throwBall(speed: number, auto: boolean): void {
    this.lane.release(speed)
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

  /** After the result: the same player rolls again, the next player's frame, or the end. */
  private next(): void {
    const me = this.players[this.active]
    const { frames } = this.tuning
    const pos = position(me.rolls, frames)
    if (pos.frame === this.frame && pos.frame < frames) {
      this.roll = pos.roll
      // Last frame: a strike or a spare sets all ten pins again
      if (this.lane.standingCount() === 0) this.lane.rack()
      else this.lane.sweep()
      this.beginRoll(false)
      return
    }
    const at = this.players.map((p) => position(p.rolls, frames).frame)
    const behind = Math.min(...at)
    if (behind >= frames) {
      this.lane.sweep()
      this.setPhase('over')
      return
    }
    // Blue and Pink take turns frame by frame; Blue starts each frame
    this.active = at.indexOf(behind)
    this.startTurn(false)
  }

  private startTurn(first: boolean): void {
    const pos = position(this.players[this.active].rolls, this.tuning.frames)
    this.frame = pos.frame
    this.roll = pos.roll
    this.lane.rack()
    this.beginRoll(first)
  }

  private beginRoll(first: boolean): void {
    const me = this.players[this.active]
    this.before = this.lane.standingCount()
    // Bumpers are up in the first frames, and on the roll after a gutter ball
    const bumpers = this.frame < this.tuning.bumperFrames || (this.tuning.gutterBumpers && me.gutterBefore)
    if (bumpers && !this.lane.bumpers && !first) this.events.bumpersUp()
    this.lane.bumpers = bumpers
    this.swing.configure(me.body)
    this.swing.reset()
    this.bowlerSeen = false
    this.interrupted = !first && !me.landmarks
    this.settling = null
    this.sincePose = 0
    // The aim starts where the player stands now
    me.homeX = me.centerX
    this.aimX = 0
    this.lane.aim(0)
    this.setPhase('aim')
    if (!first) this.events.turn(this.active, this.frame, this.roll)
  }
}
