import { atLevel, type Level } from '../../game/level'
import { clamp } from '../../game/math'
import { RunInput } from '../../game/runInput'
import { LM, MIN_VISIBILITY, type TrackedPerson } from '../../pose/PoseDetector'
import { loadBests, saveBests } from './bests'
import { LEVELS, type Tuning } from './levels'

export type EventId = 'longjump' | 'javelin'
export type Phase = 'ready' | 'run' | 'air' | 'result' | 'ceremony'

export interface SportEvent {
  id: EventId
  /** Meters from the start to the take-off board or the throw line. */
  runway: number
  /** The jump or throw counts in the last meters before the line. */
  zone: number
  /** Distances for bronze, silver and gold. */
  medals: readonly [number, number, number]
  /** Decimals shown. */
  digits: number
}

export const EVENTS: readonly SportEvent[] = [
  { id: 'longjump', runway: 20, zone: 4, medals: [2.5, 4, 5.5], digits: 2 },
  { id: 'javelin', runway: 18, zone: 6, medals: [15, 28, 40], digits: 1 }
]
export const ATTEMPTS = 2

const READY_MS = 2200
const RESULT_MS = 3000
const CEREMONY_MS = 4200
/** A jump takes off this much of the speed into length. The run speed, the jog and the loss of an
 *  early jump or throw are in levels.ts; the most speed is MAX_CADENCE (runInput) times speedPerStep. */
const JUMP_PER_SPEED = 0.72
/** No jump at the board: a small hop. */
const HOP_PER_SPEED = 0.3
/** A throw: meters per run speed, meters for a full arm, and a base. */
const THROW_PER_SPEED = 2.6
const THROW_PER_ARM = 24
const THROW_BASE = 4
const LOB_PER_SPEED = 1.2
/** The throwing hand: from at most this low (torso lengths under the shoulder) to over the head... */
const THROW_FROM = 0.3
const THROW_TO = -0.55
const LOST_MS = 600

export interface SportsEvents {
  phase(phase: Phase, event: SportEvent, attempt: number): void
  zone(event: SportEvent): void
  step(): void
  takeoff(event: SportEvent, auto: boolean): void
  land(event: SportEvent, distance: number, medal: number, best: boolean): void
}

export class SportsState {
  phase: Phase = 'ready'
  /** Time in the phase, ms (stops while the player is away). */
  phaseTime = 0
  event = 0
  attempt = 0
  /** Distances by event and attempt. */
  readonly results: number[][] = EVENTS.map(() => [])
  bests = loadBests()
  /** New best set this round, per event. */
  readonly newBest: boolean[] = EVENTS.map(() => false)

  /** Athlete position along the runway (m), speed (m/s) and the step rate. */
  distance = 0
  speed = 0
  cadence = 0
  inZone = false
  /** Flight: where it left (m), how far it goes (m), its time and length (ms). */
  from = 0
  length = 0
  flightTime = 0
  flightMs = 1
  /** The last distance and whether it was an automatic hop or lob. */
  last = 0
  lastAuto = false
  /** Javelin throw power of the arm, 0-1. */
  power = 0
  presence = 1
  /** "I play sitting down", set in reset(). */
  seated = false

  readonly run: RunInput
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)
  private seenAt = -Infinity
  private actionWanted = false
  /** Lowest hand height (torso lengths under the shoulder) per hand lately, and when. */
  private readonly handLow = [{ at: -Infinity, below: 0 }, { at: -Infinity, below: 0 }]
  /** The first phase is announced at the first update, after the countdown. */
  private announced = false

  constructor(private readonly events: SportsEvents) {
    this.run = new RunInput({
      step: () => {
        if (this.phase === 'run') this.events.step()
      },
      jump: () => {
        if (EVENTS[this.event].id === 'longjump' && this.phase === 'run') this.actionWanted = true
      }
    })
  }

  get current(): SportEvent {
    return EVENTS[this.event]
  }

  get finished(): boolean {
    return this.phase === 'ceremony' && this.phaseTime >= CEREMONY_MS
  }

  /** 0-1 of the flight. */
  get flight(): number {
    return clamp(this.flightTime / this.flightMs, 0, 1)
  }

  /** Best distance of an event in this round. */
  roundBest(event: number): number {
    return Math.max(0, ...this.results[event])
  }

  /** Medal 0 (none) to 3 (gold) for a distance. */
  medal(event: number, distance: number): number {
    return EVENTS[event].medals.filter((m) => distance >= m).length
  }

  isPresent(now: number): boolean {
    return now - this.seenAt < LOST_MS
  }

  /**
   * A new round at the age preset `level`. `seated`: steps from arm pumps only and the long
   * jump with both hands up (RunInput.seated); the javelin throw already uses the arm.
   */
  reset(level: Level, seated = false): void {
    this.tuning = atLevel(LEVELS, level)
    this.seated = seated
    this.run.seated = seated
    this.bests = loadBests()
    for (const r of this.results) r.length = 0
    this.newBest.fill(false)
    this.event = 0
    this.attempt = 0
    this.presence = 1
    this.run.reset()
    this.announced = false
    this.setPhase('ready', false)
  }

  /** The next pose is a new standing pose, and no throw starts before it. */
  forgetMoves(): void {
    this.run.reset()
    for (const low of this.handLow) low.at = -Infinity
  }

  setPlayer(person: TrackedPerson | null, now: number): void {
    if (!person) return
    const lm = person.landmarks
    this.seenAt = now
    this.run.read(lm, now, this.phase !== 'run')
    if (this.phase !== 'run' || this.current.id !== 'javelin') return

    // The throw: a hand goes from low to over the head fast
    const shoulder = (lm[LM.leftShoulder].y + lm[LM.rightShoulder].y) / 2
    const torso = Math.max(0.03, (lm[LM.leftHip].y + lm[LM.rightHip].y) / 2 - shoulder)
    for (let h = 0; h < 2; h++) {
      const wrist = lm[h === 0 ? LM.leftWrist : LM.rightWrist]
      if (wrist.visibility < MIN_VISIBILITY) continue
      const below = (wrist.y - shoulder) / torso
      const low = this.handLow[h]
      if (below >= THROW_FROM) {
        low.at = now
        low.below = below
      } else if (below <= THROW_TO && now - low.at < this.tuning.throwWindowMs) {
        const rise = (low.below - below) / Math.max(0.1, (now - low.at) / 1000)
        this.power = clamp(rise / this.tuning.fullThrowSpeed, 0.2, 1)
        this.actionWanted = true
        low.at = -Infinity
      }
    }
  }

  update(deltaTime: number, now: number): void {
    if (!this.announced) {
      this.announced = true
      this.events.phase(this.phase, this.current, this.attempt)
    }
    const target = this.isPresent(now) ? 1 : 0
    this.presence += (target - this.presence) * Math.min(1, deltaTime / 150)
    if (Math.abs(target - this.presence) < 0.01) this.presence = target
    const dt = deltaTime * this.presence
    this.phaseTime += dt
    const event = this.current

    switch (this.phase) {
      case 'ready':
        if (this.phaseTime >= READY_MS) this.setPhase('run')
        break
      case 'run': {
        this.cadence = this.run.cadence(now)
        const want = Math.max(this.tuning.jog, this.cadence * this.tuning.speedPerStep)
        const tau = want > this.speed ? 450 : 900
        this.speed += (want - this.speed) * (1 - Math.exp(-dt / tau))
        this.distance += (this.speed * dt) / 1000
        const zone = this.distance >= event.runway - event.zone
        if (zone && !this.inZone) this.events.zone(event)
        this.inZone = zone
        if (this.actionWanted && zone) this.takeoff(false)
        else if (this.distance >= event.runway) this.takeoff(true)
        this.actionWanted = false
        break
      }
      case 'air':
        this.flightTime += dt
        if (event.id === 'longjump') this.distance = this.from + this.length * this.flight
        else this.speed *= Math.exp(-dt / 300)
        if (this.flightTime >= this.flightMs) this.land()
        break
      case 'result':
        if (this.phaseTime >= RESULT_MS) this.next()
        break
      case 'ceremony':
        break
    }
  }

  private takeoff(auto: boolean): void {
    const event = this.current
    this.from = Math.min(this.distance, event.runway)
    const gap = event.runway - this.from
    if (event.id === 'longjump') {
      const length = auto ? this.speed * HOP_PER_SPEED : this.speed * JUMP_PER_SPEED
      this.length = Math.max(0.6, length)
      this.last = Math.max(0.3, this.length - gap * this.tuning.gapLoss)
      // The flight lands at the measured distance past the board
      this.length = this.last + gap
      this.flightMs = Math.min(1400, 650 + this.length * 90)
    } else {
      const thrown = auto ? this.speed * LOB_PER_SPEED + THROW_BASE / 2
        : this.speed * THROW_PER_SPEED + this.power * THROW_PER_ARM + THROW_BASE
      this.last = Math.max(2, thrown - gap * this.tuning.gapLoss)
      this.length = this.last + gap
      this.flightMs = Math.min(2800, 1100 + this.length * 30)
    }
    this.lastAuto = auto
    this.flightTime = 0
    this.setPhase('air')
    this.events.takeoff(event, auto)
  }

  private land(): void {
    const e = this.event
    const event = this.current
    const scale = Math.pow(10, event.digits)
    const distance = Math.round(this.last * scale) / scale
    this.last = distance
    this.results[e].push(distance)
    const best = distance > this.bests[event.id]
    if (best) {
      this.bests[event.id] = distance
      this.newBest[e] = true
      saveBests(this.bests)
    }
    this.setPhase('result')
    this.events.land(event, distance, this.medal(e, distance), best)
  }

  private next(): void {
    if (this.attempt + 1 < ATTEMPTS) {
      this.attempt++
    } else if (this.event + 1 < EVENTS.length) {
      this.event++
      this.attempt = 0
    } else {
      this.setPhase('ceremony')
      return
    }
    this.setPhase('ready')
  }

  private setPhase(phase: Phase, announce: boolean = true): void {
    this.phase = phase
    this.phaseTime = 0
    if (phase === 'ready') {
      this.distance = 0
      this.speed = 0
      this.inZone = false
      this.actionWanted = false
      this.power = 0
    }
    if (announce) this.events.phase(phase, this.current, this.attempt)
  }
}
