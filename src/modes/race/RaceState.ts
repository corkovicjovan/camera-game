import { atLevel, type Level } from '../../game/level'
import { FRAME_MS } from '../../game/types'
import { LM, MIN_VISIBILITY, type Landmark, type TrackedPerson } from '../../pose/PoseDetector'
import type { Ghost } from './ghost'
import { LEVELS, type Tuning } from './levels'

/** Length of the race in meters. One step moves a racer about one meter. */
export const TRACK_M = 100
/** Most steps per second that still make the racer faster. */
const MAX_CADENCE = 4.4
/** A racer who steps at all moves at least this fast. */
const MIN_RUN_SPEED = 0.8
/** Speed after the finish line, while the racer slows down and waves. */
const COAST_SPEED = 1.6

/** Knee lift needed for a step, as a share of the torso length, and the lower mark that re-arms it. */
const KNEE_UP = 0.24
const KNEE_DOWN = 0.12
/** The standing knee height is the lowest knee seen lately; it creeps up by this much per second. */
const KNEE_BASE_DECAY_PER_S = 0.012
/** Wrist height under the shoulder, in torso lengths: above UP is a pump up, below DOWN re-arms it. */
const ARM_UP = 0.55
const ARM_DOWN = 0.75
/** Arm pumps count only when no knee step came for this long, so legs lead when the camera sees them. */
const ARM_FALLBACK_MS = 1000
/** The same leg (or arm) twice in a row counts only after this gap; a new side counts after STEP_GAP_MS. */
const SAME_SIDE_MS = 400
const STEP_GAP_MS = 110
/** Steps older than this no longer count for the step rate. */
const STEP_WINDOW_MS = 1500

/** Rise of the shoulders and hips over the standing pose, in torso lengths, that counts as a jump. */
const JUMP_RISE = 0.16
const JUMP_REARM = 0.07
/**
 * Seated jump: both wrists this many torso lengths above the shoulders (over the head). It
 * re-arms when both wrists are back under the shoulders.
 */
const HANDS_UP = 0.4
/** Time constant (ms) of the standing pose following the kid while they stand still, e.g. when they step closer. */
const BASE_FOLLOW_MS = 2200
/** Time constant (ms) for learning the standing pose during the countdown. */
const CALIBRATE_MS = 230
/** Longest gap between two pose frames that still counts as one stream. */
const MAX_POSE_GAP_MS = 250

/** A player counts as gone after this long without a pose. */
const LOST_MS = 600

/** Plain jump length; a jump near a hurdle stretches so its top is over the hurdle. */
const JUMP_MS = 650
const MIN_JUMP_MS = 480
const MAX_JUMP_MS = 1300
/** Tripping on a hurdle slows the racer for TRIP_MS (the share of speed kept is in levels.ts). */
export const TRIP_MS = 700

/** Slow motion when both racers are this close (m) near the finish. */
const PHOTO_GAP_M = 1.6
const PHOTO_ZONE_M = 2.5
const SLOW_SCALE = 0.3
/** Two finish times closer than this (s) are a photo finish. */
export const PHOTO_FINISH_S = 0.35
/** Both runners share first place within the same 50 ms window as the result card. */
const TIE_MS = 50
/** Time to the result after the first finish, in real play ms (including an empty lane). */
const LATE_MS = 12_000
/** Celebration time after the last finish, before the result panel. */
const CHEER_MS = 3000
/** Safety cap on the whole race. */
const MAX_RACE_MS = 150_000
/** Time trial: the run is saved as the racer's distance every this many ms of race time, for the ghost. */
export const TRACE_MS = 250

export interface Runner {
  // Standing pose, from the countdown, in camera frame units
  calibrated: boolean
  baseShoulder: number
  baseHip: number
  baseTorso: number
  baseFoot: number
  baseKnee: [number, number]
  /** Body center in the camera frame: target from the pose and the eased value for drawing. */
  centerX: number
  drawX: number
  seenAt: number
  /** frame.timestamp of the last pose, for time-based rates. */
  poseAt: number
  presence: number

  kneeUp: [boolean, boolean]
  armUp: [boolean, boolean]
  lastSide: number
  lastStepAt: number
  lastKneeStepAt: number
  /** Recent step times (real ms), a ring. */
  steps: number[]
  stepCount: number
  cadence: number
  legsSeen: boolean
  jumpUp: boolean
  jumpWanted: boolean

  distance: number
  speed: number
  /** Jump progress in race ms, and its length; airDur 0 means on the ground. */
  air: number
  airDur: number
  trippedUntil: number
  nextHurdle: number
  /** Race clock when each hurdle in this lane was knocked over, or -1. */
  knocked: number[]
  finishTime: number
  place: number
}

/** What happened during an update, for sounds and effects. */
export interface RaceEvents {
  step(player: 0 | 1, leg: boolean): void
  jump(player: 0 | 1): void
  clear(player: 0 | 1, hurdle: number): void
  trip(player: 0 | 1, hurdle: number): void
  finish(player: 0 | 1, place: number, seconds: number): void
  photo(): void
}

function runner(): Runner {
  return {
    calibrated: false, baseShoulder: 0.35, baseHip: 0.6, baseTorso: 0.25, baseFoot: 0.95,
    baseKnee: [NaN, NaN], centerX: 0.5, drawX: 0.5, seenAt: -Infinity, poseAt: 0, presence: 1,
    kneeUp: [false, false], armUp: [false, false], lastSide: -1, lastStepAt: -Infinity,
    lastKneeStepAt: -Infinity, steps: [0, 0, 0, 0, 0], stepCount: 0, cadence: 0, legsSeen: false,
    jumpUp: false, jumpWanted: false,
    distance: 0, speed: 0, air: 0, airDur: 0, trippedUntil: 0, nextHurdle: 0, knocked: [],
    finishTime: NaN, place: 0
  }
}

function visible(p: Landmark): boolean {
  return p.visibility > MIN_VISIBILITY && p.y < 0.98
}

export class RaceState {
  readonly runners: [Runner, Runner] = [runner(), runner()]
  /** Hurdle distances in meters, the same for both lanes. */
  readonly hurdles: number[] = []
  /** Race time in ms (slows down during slow motion, stops while a player is away). */
  clock = 0
  started = false
  /** 1 = normal speed; below 1 during the photo-finish slow motion. */
  timeScale = 1
  slowMotion = false
  photoFinish = false
  private finished = 0
  private firstFinishAt = 0 // race clock, for the photo finish
  private lateAt = Infinity // unscaled play time, even with an empty lane
  private lastUpdate = 0
  private doneAt = 0
  /** Racers in this race: 2, or 1 in the time trial. */
  private readonly count: number
  /** Time trial: Blue's distance every TRACE_MS of this run. */
  readonly trace: number[] = []
  /** Time trial: the best run so far, or null before the first finished run. */
  ghost: Ghost | null = null
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  tuning: Tuning = atLevel(LEVELS, 1)
  /**
   * "I play sitting down", set in reset(): steps come from arm pumps only and a jump is both
   * hands up over the head, since a seated kid cannot lift the knees or rise.
   */
  seated = false

  /** `solo`: the time trial, Blue alone against the clock and the ghost of the best run. */
  constructor(private readonly events: RaceEvents, readonly solo = false) {
    this.count = solo ? 1 : 2
  }

  /** The ghost's distance now, in meters. */
  get ghostDistance(): number {
    const g = this.ghost?.trace
    if (!g || g.length === 0) return 0
    const at = this.clock / TRACE_MS
    const k = Math.floor(at)
    if (k >= g.length - 1) return g[g.length - 1]
    return g[k] + (g[k + 1] - g[k]) * (at - k)
  }

  /** A new race at the age preset `level`; `seated`: see `seated`. */
  reset(level: Level, seated = false): void {
    this.tuning = atLevel(LEVELS, level)
    this.seated = seated
    this.clock = 0
    this.started = false
    this.timeScale = 1
    this.slowMotion = false
    this.photoFinish = false
    this.finished = 0
    this.firstFinishAt = 0
    this.lateAt = Infinity
    this.lastUpdate = 0
    this.doneAt = 0
    this.hurdles.length = 0
    this.trace.length = 0
    // Fair: both lanes get the same hurdles, a little different every race
    const { firstHurdleM, hurdleGapM } = this.tuning
    for (let d = firstHurdleM + Math.random() * 3; d < TRACK_M - 9; d += hurdleGapM + Math.random() * 4) this.hurdles.push(d)
    for (const r of this.runners) {
      r.calibrated = false
      r.baseKnee[0] = r.baseKnee[1] = NaN
      r.kneeUp[0] = r.kneeUp[1] = false
      r.armUp[0] = r.armUp[1] = false
      r.lastSide = -1
      r.lastStepAt = r.lastKneeStepAt = -Infinity
      r.stepCount = 0
      r.cadence = 0
      r.jumpUp = false
      r.jumpWanted = false
      r.distance = 0
      r.speed = 0
      r.air = r.airDur = 0
      r.trippedUntil = 0
      r.nextHurdle = 0
      r.knocked.length = 0
      for (let h = 0; h < this.hurdles.length; h++) r.knocked.push(-1)
      r.finishTime = NaN
      r.place = 0
      r.presence = 1
    }
  }

  isPresent(i: number, now: number): boolean {
    return now - this.runners[i].seenAt < LOST_MS
  }

  /** 0-1 height of the racer's jump. */
  jumpHeight(r: Runner): number {
    return r.airDur > 0 ? Math.sin(Math.PI * Math.min(1, r.air / r.airDur)) : 0
  }

  isTripped(r: Runner): boolean {
    return r.trippedUntil > this.clock
  }

  /** Only racers still on the track need to be visible. */
  get activePlayers(): number[] {
    const active: number[] = []
    for (let i = 0; i < this.count; i++) if (Number.isNaN(this.runners[i].finishTime)) active.push(i)
    return active
  }

  /** After the first crossing the result is due even if both kids step away. */
  get hasFinisher(): boolean {
    return this.lateAt < Infinity
  }

  isDone(now: number): boolean {
    if (now >= this.lateAt) return true
    if (this.doneAt > 0) return now >= this.doneAt
    return this.clock > MAX_RACE_MS
  }

  /** Reads steps and jumps from the camera, by player number (pose/players). Before the race
   *  it learns how each kid stands. `time` is frame.timestamp (ms, the same clock as performance.now). */
  setPeople(people: readonly (TrackedPerson | null)[], time: number): void {
    for (let i = 0; i < this.count; i++) {
      const person = people[i]
      if (person) this.readPose(i as 0 | 1, person.landmarks, time)
    }
  }

  private readPose(i: 0 | 1, lm: readonly Landmark[], now: number): void {
    const r = this.runners[i]
    const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder]
    const lh = lm[LM.leftHip], rh = lm[LM.rightHip]
    const shoulder = (ls.y + rs.y) / 2
    const hip = (lh.y + rh.y) / 2
    const torso = hip - shoulder
    if (torso < 0.03) return
    r.centerX = (ls.x + rs.x + lh.x + rh.x) / 4
    // Keep the camera cutout centred, but no more steps, jumps or calibration after finishing.
    if (!Number.isNaN(r.finishTime)) return
    r.seenAt = now
    const dt = r.poseAt > 0 ? Math.min(MAX_POSE_GAP_MS, Math.max(0, now - r.poseAt)) : 0
    r.poseAt = now

    // Feet: the ankles when the camera sees them, else a guess from the torso
    const la = lm[LM.leftAnkle], ra = lm[LM.rightAnkle]
    const foot = visible(la) && visible(ra) ? Math.max(la.y, ra.y) + 0.02 : hip + torso * 1.8

    if (!this.started || !r.calibrated) {
      // Standing pose: average it while the kids wait for "Go"
      const k = r.calibrated ? 1 - Math.exp(-dt / CALIBRATE_MS) : 1
      if (!r.calibrated) r.drawX = r.centerX
      r.baseShoulder += (shoulder - r.baseShoulder) * k
      r.baseHip += (hip - r.baseHip) * k
      r.baseTorso += (torso - r.baseTorso) * k
      r.baseFoot += (foot - r.baseFoot) * k
      r.calibrated = true
    }

    // Jump: shoulders and hips both rise over the standing pose. Seated: both hands go up
    // over the head instead.
    const rise = ((r.baseShoulder - shoulder) + (r.baseHip - hip)) / 2 / r.baseTorso
    let up: boolean
    let down: boolean
    if (this.seated) {
      const lw = lm[LM.leftWrist], rw = lm[LM.rightWrist]
      const lift = (wrist: Landmark, side: Landmark) =>
        wrist.visibility < MIN_VISIBILITY ? -Infinity : (side.y - wrist.y) / torso
      const left = lift(lw, ls), right = lift(rw, rs)
      up = left > HANDS_UP && right > HANDS_UP
      down = left < 0 && right < 0
    } else {
      up = rise > JUMP_RISE
      down = rise < JUMP_REARM
    }
    if (!r.jumpUp && up) {
      r.jumpUp = true
      if (this.started) r.jumpWanted = true
    } else if (r.jumpUp && down) {
      r.jumpUp = false
    }
    if (this.started && Math.abs(rise) < JUMP_REARM) {
      const follow = 1 - Math.exp(-dt / BASE_FOLLOW_MS)
      r.baseShoulder += (shoulder - r.baseShoulder) * follow
      r.baseHip += (hip - r.baseHip) * follow
      r.baseTorso += (torso - r.baseTorso) * follow
      r.baseFoot += (foot - r.baseFoot) * follow
    }

    // Knees: height over the hip on the same side; the lowest one seen lately is "standing"
    // Seated: the knees do not count, a kid in a chair may jiggle them without running
    let legs = 0
    for (let leg = 0; leg < 2 && !this.seated; leg++) {
      const knee = lm[leg === 0 ? LM.leftKnee : LM.rightKnee]
      if (!visible(knee)) continue
      legs++
      const drop = (knee.y - (leg === 0 ? lh.y : rh.y)) / torso
      const base = r.baseKnee[leg]
      r.baseKnee[leg] = Number.isNaN(base) ? drop : Math.max(drop, base - (KNEE_BASE_DECAY_PER_S * dt) / 1000)
      const lift = r.baseKnee[leg] - drop
      if (!r.kneeUp[leg] && lift > KNEE_UP) {
        r.kneeUp[leg] = true
        if (this.countStep(r, leg, now)) {
          r.lastKneeStepAt = now
          if (this.started) this.events.step(i, true)
        }
      } else if (r.kneeUp[leg] && lift < KNEE_DOWN) {
        r.kneeUp[leg] = false
      }
    }
    r.legsSeen = legs === 2

    // Arm pumps: the fallback when the camera cannot see the legs, or the legs stand still.
    // Seated: the arms are the only steps, so they count at once.
    for (let arm = 0; arm < 2; arm++) {
      const wrist = lm[arm === 0 ? LM.leftWrist : LM.rightWrist]
      if (wrist.visibility < MIN_VISIBILITY) continue
      const below = (wrist.y - (arm === 0 ? ls.y : rs.y)) / torso
      if (!r.armUp[arm] && below < ARM_UP) {
        r.armUp[arm] = true
        if ((this.seated || now - r.lastKneeStepAt > ARM_FALLBACK_MS) && this.countStep(r, 2 + arm, now) && this.started) {
          this.events.step(i, false)
        }
      } else if (r.armUp[arm] && below > ARM_DOWN) {
        r.armUp[arm] = false
      }
    }
  }

  /** Counts a step on side 0-1 (legs) or 2-3 (arms) unless it came too soon. */
  private countStep(r: Runner, side: number, now: number): boolean {
    if (now - r.lastStepAt < STEP_GAP_MS) return false
    if (side === r.lastSide && now - r.lastStepAt < SAME_SIDE_MS) return false
    r.lastSide = side
    r.lastStepAt = now
    if (!this.started) return true
    r.steps[r.stepCount % r.steps.length] = now
    r.stepCount++
    return true
  }

  /** Steps per second over the last moments, falling off when the steps stop. */
  private cadence(r: Runner, now: number): number {
    const ring = r.steps.length
    let count = 0
    let oldest = now
    for (let k = 0; k < Math.min(r.stepCount, ring); k++) {
      const t = r.steps[k]
      if (now - t > STEP_WINDOW_MS) continue
      count++
      if (t < oldest) oldest = t
    }
    if (count < 2) return count === 1 ? 1000 / STEP_WINDOW_MS : 0
    const newest = r.lastStepAt
    let rate = ((count - 1) * 1000) / Math.max(1, newest - oldest)
    // A pause since the last step lowers the rate right away
    const since = now - newest
    if (since > 0) rate = Math.min(rate, (count * 1000) / (newest - oldest + since))
    return Math.min(rate, MAX_CADENCE)
  }

  update(deltaTime: number, now: number, lastRender = this.lastUpdate): void {
    // A pause and its countdown render without playing. Exclude only that gap if the shell's
    // clock advanced; slow frames (capped deltaTime) and missing poses still use real time.
    if (this.hasFinisher && lastRender > this.lastUpdate) {
      const paused = lastRender - this.lastUpdate
      this.lateAt += paused
      if (this.doneAt) this.doneAt += paused
    }
    this.lastUpdate = now
    const f = deltaTime / FRAME_MS
    this.started = true

    // A missing player pauses the race gently; the shell asks them to come back
    let pace = 1
    for (let i = 0; i < this.count; i++) {
      const r = this.runners[i]
      if (!Number.isNaN(r.finishTime)) continue
      const target = this.isPresent(i, now) ? 1 : 0
      r.presence += (target - r.presence) * Math.min(1, 0.12 * f)
      if (Math.abs(target - r.presence) < 0.01) r.presence = target
      pace = Math.min(pace, r.presence)
    }

    if (!this.solo) this.updateSlowMotion()
    this.timeScale += ((this.slowMotion ? SLOW_SCALE : 1) - this.timeScale) * Math.min(1, 0.15 * f)
    const dt = deltaTime * pace * this.timeScale
    const before = this.clock
    this.clock += dt

    for (let i = 0; i < this.count; i++) this.move(i as 0 | 1, dt, before, now)

    if (this.finished < this.count) this.awardPlaces(now)

    // Time trial: keep the run for the ghost, until the finish line
    const blue = this.runners[0]
    if (this.solo && Number.isNaN(blue.finishTime)) {
      while (this.trace.length * TRACE_MS <= this.clock) this.trace.push(Math.min(TRACK_M, blue.distance))
    }
  }

  private updateSlowMotion(): void {
    const [a, b] = this.runners
    const lead = Math.max(a.distance, b.distance)
    const close = Math.abs(a.distance - b.distance) < PHOTO_GAP_M && a.speed > 0.5 && b.speed > 0.5
    if (this.finished === 0) {
      this.slowMotion = close && lead > TRACK_M - PHOTO_ZONE_M
    } else if (this.finished === 1) {
      // Keep the slow motion until the second racer crosses, but not for long
      this.slowMotion = this.slowMotion && this.clock - this.firstFinishAt < 1800
    } else {
      this.slowMotion = false
    }
  }

  private move(i: 0 | 1, dt: number, before: number, now: number): void {
    const r = this.runners[i]
    const done = !Number.isNaN(r.finishTime)

    r.cadence = this.cadence(r, now)
    let target = r.cadence * this.tuning.strideM
    if (target > 0) target = Math.max(target, MIN_RUN_SPEED)
    if (done) target = COAST_SPEED
    if (this.isTripped(r)) target *= this.tuning.tripKeep
    // Speed up quickly, slow down a bit more gently
    const tau = target > r.speed ? 350 : 650
    r.speed += (target - r.speed) * (1 - Math.exp(-dt / tau))

    // Jump: a jump close to a hurdle lasts until the racer is past it
    if (r.jumpWanted) {
      r.jumpWanted = false
      if (r.airDur === 0 && !done) {
        let dur = JUMP_MS
        const hurdle = this.hurdles[r.nextHurdle]
        if (hurdle !== undefined) {
          const ahead = hurdle - r.distance
          const v = Math.max(r.speed, 1.2)
          if (ahead > 0 && ahead < v * 1.2 + 1.2) {
            dur = Math.min(MAX_JUMP_MS, Math.max(MIN_JUMP_MS, (2 * ahead * 1000) / v + 150))
          }
        }
        r.air = 0
        r.airDur = dur
        this.events.jump(i)
      }
    }
    if (r.airDur > 0) {
      r.air += dt
      if (r.air >= r.airDur) r.air = r.airDur = 0
    }

    const last = r.distance
    r.distance += (r.speed * dt) / 1000

    // Hurdles: over them in the air, or a small trip
    while (r.nextHurdle < this.hurdles.length && r.distance >= this.hurdles[r.nextHurdle]) {
      const h = r.nextHurdle++
      if (this.jumpHeight(r) >= this.tuning.clearHeight) {
        this.events.clear(i, h)
      } else {
        r.knocked[h] = this.clock
        r.speed *= this.tuning.tripKeep
        r.trippedUntil = this.clock + TRIP_MS
        this.events.trip(i, h)
      }
    }

    if (!done && r.distance >= TRACK_M) {
      // Exact crossing time inside this frame, so close races are fair
      const k = r.distance > last ? (TRACK_M - last) / (r.distance - last) : 1
      r.finishTime = (before + dt * k) / 1000
      r.air = r.airDur = 0
    }
  }

  /** Both distances are final for this frame. Wait out the tie window before announcing a winner. */
  private awardPlaces(now: number): void {
    const [a, b] = this.runners
    if (Number.isNaN(a.finishTime) && Number.isNaN(b.finishTime)) return
    const first = Number.isNaN(b.finishTime) || a.finishTime <= b.finishTime ? 0 : 1
    const second = first === 0 ? 1 : 0
    const leader = this.runners[first]
    const other = this.runners[second]
    const both = !Number.isNaN(other.finishTime)
    const announceFirst = leader.place === 0
    // Start at the crossing, not when we announce it after the tie window.
    if (!this.hasFinisher) this.lateAt = now + LATE_MS
    this.firstFinishAt = leader.finishTime * 1000
    if (!this.solo && !both && (!announceFirst || this.clock - this.firstFinishAt < TIE_MS)) return
    if (announceFirst) {
      leader.place = 1
      this.finished++
      if (this.solo) this.trace.push(TRACK_M)
    }
    if (both) {
      const gap = other.finishTime * 1000 - this.firstFinishAt
      other.place = gap < TIE_MS ? 1 : 2
      this.finished++
      this.photoFinish = gap < PHOTO_FINISH_S * 1000
      if (this.photoFinish) this.events.photo()
    }
    if (this.finished === this.count) this.doneAt = now + CHEER_MS
    if (announceFirst) this.events.finish(first, leader.place, leader.finishTime)
    if (both) this.events.finish(second, other.place, other.finishTime)
  }

  /** Eases the drawn body centers toward the camera; runs every display frame. */
  track(deltaTime: number): void {
    const k = 1 - Math.exp(-deltaTime / 60)
    for (const r of this.runners) r.drawX += (r.centerX - r.drawX) * k
  }
}
