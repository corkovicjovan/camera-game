import type { GameFrame } from '../types'
import { LM, MIN_VISIBILITY, type Landmark } from '../../pose/PoseDetector'
import { atLevel, type Level } from '../../game/level'
import { Seen } from '../../game/playClock'
import { LEVELS, type Tuning } from './levels'
import { Baseline, BodyFrame, doesMove, MOVE_IDS, MOVES, SEATED_MOVE_IDS, type MoveId } from './moves'

/** Hearts per player; a wrong move costs one (not on Easy, see levels.ts). */
export const LIVES = 3
/** The game ends after this many moves, or earlier when the last player is in (see `finished`). */
export const ROUNDS = 20
export { MAX_PLAYERS } from './meta'
/** The voice says the move in about this time; the time to do it (actMs) comes on top. */
export const CALL_MS = 1500
/** Time to show the ticks and the oopses after a move. */
export const RESULT_MS = 1700
/** Wait before the first call, after the shell's "Go!". */
const FIRST_CALL_MS = 700
/** Each round has this much less time to do the move, down to minActMs. */
const ACT_STEP_MS = 120
/** The game gets faster: the voice says so every this many rounds. */
export const SPEED_EVERY = 5
/** No trick before this round, so the kids learn the game first. */
const FIRST_TRICK_ROUND = 2
/** The hold time of a move falls back this many times faster than it grows when the move stops. */
const HOLD_DECAY = 2
/** Longest frame gap that counts for the hold time, ms. */
const MAX_HOLD_STEP_MS = 100
/** A person missing this long is out of view: not judged and not drawn. */
export const AWAY_MS = 400
/** A player not seen this long does not keep the game going. */
const ALIVE_WINDOW_MS = 5000

export type Phase = 'wait' | 'move' | 'result' | 'over'

/** The answer of a player to the current move: not yet, right (green tick) or wrong (oops). */
export type Mark = 'none' | 'right' | 'wrong'

export interface Player {
  /** Tracker number of the person (TrackedPerson.id) now in this player's place. */
  id: number
  /** Player number (pose/players), also the color and name: 0 Blue, 1 Pink, 2 Green, 3 Orange, in Party mode also 4 Purple, 5 Yellow. */
  slot: number
  lives: number
  /** Right answers in this game. */
  score: number
  /** Right answers in a row, and the longest row. */
  streak: number
  bestStreak: number
  mark: Mark
  markAt: number
  /** Ms the player held the current move. */
  held: number
  /** The first round the player is judged in: a player who joins during a move waits for the next. */
  fromRound: number
  /** The round in which the player lost the last heart, or -1. */
  outRound: number
  readonly seen: Seen
  /** Body middle when the move was called (BodyFrame.centerX), for the steps; NaN before the first frame of the move. */
  anchorX: number
  /** Body middle in the last frame. */
  x: number
  readonly base: Baseline
  /** Top of the head, in view coordinates (0-1, mirrored like landmarks). */
  readonly head: { x: number; y: number }
  /** Shoulders to hips, in view heights. */
  torso: number
  /** Box around the seen body points, in view coordinates. */
  readonly box: { left: number; right: number; top: number; bottom: number }
  lastFrame: number
}

export interface SimonEvents {
  /** The game calls a move; `simon`: with "Simon says". */
  call(move: MoveId, simon: boolean, round: number): void
  /** A player did a "Simon says" move: a green tick. */
  right(player: Player): void
  /** A player did a move that Simon did not say. */
  caught(player: Player): void
  /** A player lost the last heart. */
  out(player: Player): void
  /** The move is over. `round` is the number of moves done so far. */
  roundEnd(right: Player[], wrong: Player[], simon: boolean, round: number): void
}

/** Points of the body box, as in Freeze Dance. */
const BOX_POINTS = [
  LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftElbow, LM.rightElbow, LM.leftWrist, LM.rightWrist,
  LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle
]

/** Rules of Simon Says: the moves, who did them, hearts, points and rounds. */
export class SimonState {
  readonly players: Player[] = []
  phase: Phase = 'wait'
  /** Moves done so far; the current move is number `round + 1`. */
  round = 0
  move: MoveId = 'hands-up'
  /** The current move is a "Simon says" move; false: a trick. */
  simon = true
  phaseStart = 0
  phaseEnd = -1
  /** The players with a tick and with an oops after the last move. */
  lastRight: Player[] = []
  lastWrong: Player[] = []
  /** The numbers of the difficulty, see levels.ts; set in reset(). */
  tuning: Tuning = atLevel(LEVELS, 1)
  /** The kids play sitting down: moves of the upper body only. Set in reset(). */
  seated = false
  private recent: MoveId[] = []
  private readonly body = new BodyFrame()

  constructor(private readonly events: SimonEvents, private readonly random: () => number = Math.random) {}

  reset(level: Level, seated: boolean): void {
    this.tuning = atLevel(LEVELS, level)
    this.seated = seated
    this.players.length = 0
    this.phase = 'wait'
    this.phaseEnd = -1
    this.round = 0
    this.simon = true
    this.recent = []
    this.lastRight = []
    this.lastWrong = []
  }

  /** One player, or nobody yet: a streak game, not a contest. */
  get solo(): boolean {
    return this.players.length <= 1
  }

  present(player: Player, now: number): boolean {
    return now - player.seen.at < AWAY_MS
  }

  /** In the game and judged in the current round. */
  playing(player: Player): boolean {
    return player.lives > 0 && player.fromRound <= this.round
  }

  /** The time to do the current move, after the call. */
  get actMs(): number {
    const { actMs, minActMs } = this.tuning
    return Math.max(minActMs, actMs - this.round * ACT_STEP_MS)
  }

  onPose(frame: GameFrame, now: number, aspect: number): void {
    frame.players.forEach((person, slot) => {
      if (!person) return
      const lm = person.landmarks
      const centerX = (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x) / 2
      // Half out of the picture: the points are guesses
      if (centerX < 0 || centerX > 1) return
      const player = this.players.find((p) => p.slot === slot) ?? this.join(slot, person.id ?? -1, centerX)
      if (player.id !== (person.id ?? -1)) {
        // The player came back with a new tracker number (pose/players found the place again)
        player.id = person.id ?? -1
        player.lastFrame = 0
      }
      const body = this.body.measure(lm, aspect)
      if (player.seen.mark(now)) {
        // After a stop: the same step aside at the new place, and a new standing height
        player.anchorX += body.centerX - player.x
        if (body.legsStraight) player.base.reset()
      }
      player.x = body.centerX
      player.base.update(body, frame.timestamp)
      this.place(player, lm, body.unit)
      if (this.phase === 'move' && player.mark === 'none' && this.playing(player)) this.watch(player, frame.timestamp)
      player.lastFrame = frame.timestamp
    })
  }

  /** Somebody in a new player place joins: judged from the next move on. */
  private join(slot: number, id: number, x: number): Player {
    const player: Player = {
      id, slot, lives: LIVES, score: 0, streak: 0, bestStreak: 0, mark: 'none', markAt: 0, held: 0,
      fromRound: this.phase === 'move' ? this.round + 1 : this.round, outRound: -1, seen: new Seen(), anchorX: NaN, x: 0,
      base: new Baseline(), head: { x, y: 0.3 }, torso: 0.25, box: { left: x, right: x, top: 0.3, bottom: 0.9 }, lastFrame: 0
    }
    this.players.push(player)
    this.players.sort((a, b) => a.slot - b.slot)
    return player
  }

  /** The head, the torso and the body box, for drawing. */
  private place(p: Player, lm: readonly Landmark[], unit: number): void {
    p.torso = unit
    const nose = lm[LM.nose]
    p.head.x = nose.x
    p.head.y = nose.y - unit * 0.45
    const box = p.box
    box.left = box.top = Infinity
    box.right = box.bottom = -Infinity
    for (const i of BOX_POINTS) {
      const q = lm[i]
      if (q.visibility < MIN_VISIBILITY) continue
      box.left = Math.min(box.left, q.x)
      box.right = Math.max(box.right, q.x)
      box.top = Math.min(box.top, q.y)
      box.bottom = Math.max(box.bottom, q.y)
    }
    if (box.left > box.right) {
      box.left = box.right = nose.x
      box.top = box.bottom = nose.y
    }
    box.top = Math.min(box.top, p.head.y)
  }

  /** Counts the time the player holds the move; a held move gets its mark at once. */
  private watch(p: Player, t: number): void {
    const body = this.body
    if (Number.isNaN(p.anchorX)) p.anchorX = body.centerX
    const step = p.lastFrame > 0 ? Math.min(MAX_HOLD_STEP_MS, Math.max(0, t - p.lastFrame)) : 0
    if (!doesMove(this.move, body, p.base, p.anchorX)) {
      p.held = Math.max(0, p.held - step * HOLD_DECAY)
      return
    }
    p.held += step
    if (p.held < MOVES[this.move].holdMs * this.tuning.holdScale) return
    if (this.simon) {
      this.right(p, t)
      this.events.right(p)
    } else {
      this.wrong(p, t)
      this.events.caught(p)
    }
  }

  update(_deltaTime: number, now: number): void {
    switch (this.phase) {
      case 'wait':
        if (this.phaseEnd < 0) this.phaseEnd = now + FIRST_CALL_MS
        if (now >= this.phaseEnd) this.startMove(now)
        break
      case 'move':
        if (now >= this.phaseEnd || this.allDone(now)) this.endMove(now)
        break
      case 'result':
        if (now < this.phaseEnd) break
        if (this.finished(now)) this.phase = 'over'
        else this.startMove(now)
        break
      case 'over':
        break
    }
  }

  private startMove(now: number): void {
    this.move = this.pickMove()
    const { tricks, trickChance } = this.tuning
    // Never two tricks in a row: a trick after a trick is too mean
    this.simon = !(tricks && this.round >= FIRST_TRICK_ROUND && this.simon && this.random() < trickChance)
    this.phase = 'move'
    this.phaseStart = now
    this.phaseEnd = now + CALL_MS + this.actMs
    for (const p of this.players) {
      p.mark = 'none'
      p.held = 0
      p.anchorX = NaN
    }
    this.events.call(this.move, this.simon, this.round)
  }

  /** A random move, none of the last two again (a move held from before would count at once). */
  private pickMove(): MoveId {
    const pool = (this.seated ? SEATED_MOVE_IDS : MOVE_IDS).filter((id) => !this.recent.includes(id))
    const id = pool[Math.floor(this.random() * pool.length)]
    this.recent.push(id)
    if (this.recent.length > 2) this.recent.shift()
    return id
  }

  /** On a "Simon says" move: everyone in view who plays has a tick, so the next move can come. */
  private allDone(now: number): boolean {
    if (!this.simon) return false
    let judged = 0
    for (const p of this.players) {
      if (!this.playing(p) || !this.present(p, now)) continue
      if (p.mark === 'none') return false
      judged++
    }
    return judged > 0
  }

  private endMove(now: number): void {
    for (const p of this.players) {
      if (p.mark !== 'none' || !this.playing(p) || !this.present(p, now)) continue
      // Nothing held: wrong when Simon said it, right on a trick
      if (this.simon) this.wrong(p, now)
      else this.right(p, now)
    }
    this.lastRight = this.players.filter((p) => p.mark === 'right')
    this.lastWrong = this.players.filter((p) => p.mark === 'wrong')
    this.round++
    this.phase = 'result'
    this.phaseStart = now
    this.phaseEnd = now + RESULT_MS
    this.events.roundEnd(this.lastRight, this.lastWrong, this.simon, this.round)
  }

  private right(p: Player, now: number): void {
    p.mark = 'right'
    p.markAt = now
    p.score++
    p.streak++
    p.bestStreak = Math.max(p.bestStreak, p.streak)
  }

  private wrong(p: Player, now: number): void {
    p.mark = 'wrong'
    p.markAt = now
    p.streak = 0
    if (!this.tuning.loseHearts) return
    p.lives--
    if (p.lives > 0) return
    p.outRound = this.round
    this.events.out(p)
  }

  /** Still in the game and seen lately: a player who walked away does not keep the game going. */
  private still(now: number): Player[] {
    return this.players.filter((p) => p.lives > 0 && now - p.seen.at < ALIVE_WINDOW_MS)
  }

  private finished(now: number): boolean {
    if (this.round >= ROUNDS) return true
    if (!this.tuning.loseHearts || this.players.length === 0) return false
    // Alone: until the hearts are gone. With friends: until one player (or nobody) is left in.
    return this.solo ? this.players[0].lives === 0 : this.still(now).length <= 1
  }

  /**
   * The winners of a game with friends. With hearts: the players still in, or, when the last
   * ones went out on the same move, those. Without hearts (Easy): the most right moves. More
   * than one winner is a tie.
   */
  winners(now: number): Player[] {
    if (!this.tuning.loseHearts) {
      const top = Math.max(0, ...this.players.map((p) => p.score))
      return this.players.filter((p) => p.score === top)
    }
    const still = this.still(now)
    if (still.length > 0) return still
    const last = Math.max(...this.players.map((p) => p.outRound))
    return this.players.filter((p) => p.outRound === last)
  }
}
