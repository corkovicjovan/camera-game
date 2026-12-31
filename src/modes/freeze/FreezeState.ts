import type { GameFrame } from '../types'
import { LM, MIN_VISIBILITY, type Landmark } from '../../pose/PoseDetector'
import { atLevel, type Level } from '../../game/level'
import { LEVELS, type Tuning } from './levels'

/** Hearts per player; moving during a freeze costs one (not at Little, see levels.ts). */
export const LIVES = 3
/** The game ends after this many freezes, or when every player is out of hearts. */
export const ROUNDS = 10
export { MAX_PLAYERS } from './meta'
/** Points for holding a freeze. */
export const FREEZE_POINTS = 25
/** Dancing earns one point per this much time of real moving. */
const DANCE_POINT_MS = 250
/** Music speed of the first round, beats per minute (the shell's music tempo), and the step per round. */
const BASE_TEMPO = 112
const TEMPO_STEP = 4
const MAX_TEMPO = 150

/**
 * Motion is the mean speed of the TOP_POINTS fastest body points, in torso lengths per
 * second, so dancing arms count fully and a still body does not water them down.
 */
const POINTS = [
  LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftElbow, LM.rightElbow, LM.leftWrist, LM.rightWrist,
  LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle
]
const TOP_POINTS = 3
/** Fastest point speed counted, so a tracking jump does not count as a huge move. */
const MAX_SPEED = 8
/** Smoothing time of the motion, ms. */
const MOTION_MS = 120
/** Frames further apart than this do not give a speed (the person was missing). */
const MAX_FRAME_GAP_MS = 250
/** Motion at or above this counts as dancing. */
export const DANCE_MOTION = 1.2
/** How fast the wobble meter falls while the player is still, per second. */
const WOBBLE_RECOVER = 0.6
/** Show "Dance!" over a player who has not danced for this long. */
export const LAZY_MS = 2000
/** A person missing this long is out of view: not judged and not drawn. */
export const AWAY_MS = 400
/** The game ends early when every player seen in this time is out of hearts. */
const ALIVE_WINDOW_MS = 5000
/** Time after a freeze to show who moved. */
export const RESULT_MS = 2000

export type Phase = 'wait' | 'dance' | 'freeze' | 'result' | 'over'

export interface Player {
  /** Tracker number of the person (TrackedPerson.id) now in this player's place. */
  id: number
  /** Player number (pose/players), also the color and name: 0 Blue, 1 Pink, 2 Green, 3 Orange, in Party mode also 4 Purple, 5 Yellow. */
  slot: number
  lives: number
  score: number
  /** Freezes held. */
  held: number
  /** Torso lengths per second, smoothed. */
  motion: number
  /** 0-1 during a freeze; at 1 the player moved. */
  wobble: number
  /** Moved during this freeze. */
  caught: boolean
  caughtAt: number
  /** Time without dancing in this dance phase. */
  lazyMs: number
  /** Dancing time not yet turned into points. */
  danceMs: number
  lastSeen: number
  /** Top of the head, in view coordinates (0-1, mirrored like landmarks). */
  readonly head: { x: number; y: number }
  /** Middle of the upper body, in view coordinates: where "MOVED!" stamps down. */
  readonly chest: { x: number; y: number }
  /** Shoulders to hips, in view heights. */
  torso: number
  /** Box around the seen body points, in view coordinates. */
  readonly box: { left: number; right: number; top: number; bottom: number }
  readonly prev: Float32Array
  readonly prevSeen: Uint8Array
  prevAt: number
}

export interface FreezeEvents {
  /** A dance phase starts; the music should play at `tempo`. */
  dance(round: number, tempo: number, until: number): void
  /** The music must stop now. */
  freeze(round: number): void
  /** A player moved during the freeze and lost a heart. */
  caught(player: Player): void
  /** The freeze is over. */
  roundEnd(held: Player[], caught: Player[]): void
  /** A player has not danced for LAZY_MS. */
  lazy(player: Player): void
}

/** Rules of Freeze Dance: who dances, who moved during the freeze, hearts, points, rounds. */
export class FreezeState {
  readonly players: Player[] = []
  phase: Phase = 'wait'
  /** Index of the current round, from 0. */
  round = 0
  phaseStart = 0
  phaseEnd = 0
  /** During a freeze: judging starts here, after a short time to react to the music stop. */
  judgeFrom = 0
  /** Caught and held players of the last freeze, for the round-end banner. */
  lastCaught: Player[] = []
  lastHeld: Player[] = []
  /** The numbers of the age preset, see levels.ts; set in reset(). Still motion is its stillMotion. */
  tuning: Tuning = atLevel(LEVELS, 1)
  private readonly speeds = new Float32Array(TOP_POINTS)

  constructor(private readonly events: FreezeEvents) {}

  /** A new game at the age preset `level`. */
  reset(level: Level): void {
    this.tuning = atLevel(LEVELS, level)
    this.players.length = 0
    this.phase = 'wait'
    this.round = 0
    this.lastCaught = []
    this.lastHeld = []
  }

  get solo(): boolean {
    return this.players.length <= 1
  }

  /** In view and still in the game. */
  active(player: Player, now: number): boolean {
    return player.lives > 0 && now - player.lastSeen < AWAY_MS
  }

  present(player: Player, now: number): boolean {
    return now - player.lastSeen < AWAY_MS
  }

  onPose(frame: GameFrame, now: number, aspect: number): void {
    frame.players.forEach((person, slot) => {
      if (!person) return
      const lm = person.landmarks
      const centerX = (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2
      // Half out of the picture: the points are guesses
      if (centerX < 0 || centerX > 1) return
      const id = person.id ?? -1
      const player = this.players.find((p) => p.slot === slot) ?? this.join(slot, id, centerX, now)
      if (!player) return
      if (player.id !== id) {
        // The player came back with a new tracker number: no speed across the gap
        player.id = id
        player.prevAt = 0
      }
      this.measure(player, lm, frame.timestamp, aspect)
      player.lastSeen = now
    })
  }

  /** No speed from the last pose to the next one. */
  forgetMoves(): void {
    for (const p of this.players) {
      p.prevAt = 0
      p.motion = 0
    }
  }

  /** Somebody in a new player place joins the game. */
  private join(slot: number, id: number, x: number, now: number): Player | null {
    // Joining in the middle of a freeze would be judged without warning: wait for the music
    if (this.phase === 'freeze') return null
    const player: Player = {
      id, slot, lives: LIVES, score: 0, held: 0, motion: 0, wobble: 0, caught: false, caughtAt: 0,
      lazyMs: 0, danceMs: 0, lastSeen: now, head: { x, y: 0.3 }, chest: { x, y: 0.5 }, torso: 0.25,
      box: { left: x, right: x, top: 0.3, bottom: 0.9 },
      prev: new Float32Array(POINTS.length * 2), prevSeen: new Uint8Array(POINTS.length), prevAt: 0
    }
    this.players.push(player)
    this.players.sort((a, b) => a.slot - b.slot)
    return player
  }

  /** Body point speed since the last frame, the head and the body box. */
  private measure(p: Player, lm: readonly Landmark[], t: number, aspect: number): void {
    const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder], lh = lm[LM.leftHip], rh = lm[LM.rightHip]
    // Distances in view heights: x is scaled by the view aspect
    const torso = Math.max(0.08, Math.hypot(((ls.x + rs.x - lh.x - rh.x) / 2) * aspect, (ls.y + rs.y - lh.y - rh.y) / 2))
    p.torso = torso
    const dt = (t - p.prevAt) / 1000
    const fresh = p.prevAt > 0 && dt > 0 && dt * 1000 < MAX_FRAME_GAP_MS
    const speeds = this.speeds
    speeds.fill(0)
    const box = p.box
    box.left = box.top = Infinity
    box.right = box.bottom = -Infinity
    for (let k = 0; k < POINTS.length; k++) {
      const q = lm[POINTS[k]]
      const seen = q.visibility >= MIN_VISIBILITY
      if (seen) {
        if (fresh && p.prevSeen[k]) {
          const d = Math.hypot((q.x - p.prev[k * 2]) * aspect, q.y - p.prev[k * 2 + 1])
          let speed = Math.min(MAX_SPEED, d / torso / dt)
          // Keep the fastest few, largest first
          for (let j = 0; j < TOP_POINTS; j++) {
            if (speed > speeds[j]) {
              const swap = speeds[j]
              speeds[j] = speed
              speed = swap
            }
          }
        }
        box.left = Math.min(box.left, q.x)
        box.right = Math.max(box.right, q.x)
        box.top = Math.min(box.top, q.y)
        box.bottom = Math.max(box.bottom, q.y)
      }
      p.prev[k * 2] = q.x
      p.prev[k * 2 + 1] = q.y
      p.prevSeen[k] = seen ? 1 : 0
    }
    if (fresh) {
      let sum = 0
      for (let j = 0; j < TOP_POINTS; j++) sum += speeds[j]
      p.motion += (sum / TOP_POINTS - p.motion) * (1 - Math.exp((-dt * 1000) / MOTION_MS))
    }
    p.prevAt = t
    // The nose is about half a torso below the top of the head
    const nose = lm[LM.nose]
    p.head.x = nose.x
    p.head.y = nose.y - torso * 0.45
    // A third of the way from the shoulders down to the hips
    p.chest.x = ((ls.x + rs.x) * 2 + lh.x + rh.x) / 6
    p.chest.y = ((ls.y + rs.y) * 2 + lh.y + rh.y) / 6
    if (box.left > box.right) {
      box.left = box.right = nose.x
      box.top = box.bottom = nose.y
    }
    box.top = Math.min(box.top, p.head.y)
  }

  update(deltaTime: number, now: number): void {
    switch (this.phase) {
      case 'wait':
        this.startDance(now)
        break
      case 'dance':
        this.updateDance(deltaTime, now)
        if (now >= this.phaseEnd) this.startFreeze(now)
        break
      case 'freeze':
        if (now >= this.judgeFrom) this.judge(deltaTime, now)
        if (now >= this.phaseEnd) this.endFreeze(now)
        break
      case 'result':
        if (now < this.phaseEnd) break
        if (this.finished(now)) {
          this.phase = 'over'
        } else {
          this.startDance(now)
        }
        break
      case 'over':
        break
    }
  }

  /** Music speed of the current round. */
  get tempo(): number {
    return Math.min(MAX_TEMPO, BASE_TEMPO + this.round * TEMPO_STEP)
  }

  private startDance(now: number): void {
    const r = this.round
    // Rounds get faster: shorter dances, so the stop comes sooner
    const shortest = Math.max(2500, 5000 - r * 250)
    const longest = Math.max(4000, 9000 - r * 500)
    this.phase = 'dance'
    this.phaseStart = now
    this.phaseEnd = now + shortest + Math.random() * (longest - shortest)
    for (const p of this.players) {
      p.caught = false
      p.wobble = 0
      p.lazyMs = 0
    }
    this.events.dance(r, this.tempo, this.phaseEnd)
  }

  private updateDance(deltaTime: number, now: number): void {
    for (const p of this.players) {
      if (!this.present(p, now)) continue
      if (p.motion >= DANCE_MOTION) {
        p.lazyMs = 0
        // Out players dance along, but only players in the game score
        if (p.lives === 0) continue
        p.danceMs += deltaTime
        const points = Math.floor(p.danceMs / DANCE_POINT_MS)
        p.score += points
        p.danceMs -= points * DANCE_POINT_MS
      } else {
        const before = p.lazyMs
        p.lazyMs += deltaTime
        if (before < LAZY_MS && p.lazyMs >= LAZY_MS && p.lives > 0) this.events.lazy(p)
      }
    }
  }

  private startFreeze(now: number): void {
    const r = this.round
    // Later rounds: less time to react, and a longer freeze to hold
    const { graceMs, minGraceMs, holdMs, maxHoldMs } = this.tuning
    const grace = Math.max(minGraceMs, graceMs - r * 50)
    const hold = Math.min(maxHoldMs, holdMs + r * 150)
    this.phase = 'freeze'
    this.phaseStart = now
    this.judgeFrom = now + grace
    this.phaseEnd = this.judgeFrom + hold
    for (const p of this.players) p.wobble = 0
    this.events.freeze(r)
  }

  /** The wobble meter rises while a player moves and falls while they hold still. */
  private judge(deltaTime: number, now: number): void {
    const { wobbleRate, wobbleStep, stillMotion, loseHearts } = this.tuning
    const rate = wobbleRate + this.round * wobbleStep
    const seconds = deltaTime / 1000
    for (const p of this.players) {
      if (p.caught || !this.active(p, now)) continue
      const over = p.motion - stillMotion
      p.wobble = over > 0 ? p.wobble + over * rate * seconds : Math.max(0, p.wobble - WOBBLE_RECOVER * seconds)
      if (p.wobble < 1) continue
      p.wobble = 1
      p.caught = true
      p.caughtAt = now
      if (loseHearts) p.lives--
      p.danceMs = 0
      this.events.caught(p)
    }
  }

  private endFreeze(now: number): void {
    const held: Player[] = []
    const caught: Player[] = []
    for (const p of this.players) {
      if (p.caught) {
        caught.push(p)
      } else if (this.active(p, now)) {
        p.held++
        p.score += FREEZE_POINTS
        held.push(p)
      }
    }
    this.lastHeld = held
    this.lastCaught = caught
    this.round++
    this.phase = 'result'
    this.phaseStart = now
    this.phaseEnd = now + RESULT_MS
    this.events.roundEnd(held, caught)
  }

  private finished(now: number): boolean {
    if (this.round >= ROUNDS) return true
    // Everyone still around is out of hearts. A player who walked away does not keep the game going.
    return this.players.length > 0 && !this.players.some((p) => p.lives > 0 && now - p.lastSeen < ALIVE_WINDOW_MS)
  }
}
