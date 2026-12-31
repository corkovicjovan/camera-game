import { playClock } from '../../game/playClock'
import { aimHitPoints, easeHitPoints, newHitPoints, type HitPoints } from '../../game/hitPoints'
import { atLevel, type Level } from '../../game/level'
import { clamp, segmentDistanceSq } from '../../game/math'
import { FRAME_MS } from '../../game/types'
import { LM, MIN_VISIBILITY, type TrackedPerson } from '../../pose/PoseDetector'
import { coverRect } from '../../renderer/body'
import { DIR_VECTORS, makeChart, type Chart, type Note, type Part } from './chart'
import { LEVELS, type Tuning } from './levels'

/** The cut windows, the cut speed, the swipe angle and the block size are in levels.ts. */
const PERFECT_POINTS = 10
const GOOD_POINTS = 6
/** Every this many cuts in a row raise the multiplier by one, up to MAX_MULTIPLIER. */
const MULTIPLIER_EVERY = 8
const MAX_MULTIPLIER = 4
/** The player counts as gone after this long without a pose. */
const LOST_MS = 600
/** The landing spot of a block, in torso lengths from the middle of the shoulders. */
const SIDE_REACH = 0.95
const ROW_STEP = 0.45
const ROW_LIFT = -0.1
/** Room for the score at the top and the Back button at the bottom, px. */
const HUD_TOP = 90
const HUD_BOTTOM = 70
/**
 * Seated, the hips can hide behind a table or the wheelchair, and a guessed hip makes a wrong
 * torso length. Then the torso is this many shoulder widths (a child's torso is about 1.5).
 */
const TORSO_PER_SHOULDER = 1.5
/** Hands as on the head spot of hitPoints; the head is not used. */
const HEAD = { lift: 0, size: 1 }

export type Judgement = 'perfect' | 'good'

export interface Block {
  note: Note
  /** 'coming' until it is cut or it flew past. */
  state: 'coming' | 'cut' | 'missed'
  judgement: Judgement | null
  /** Song ms of the last wrong touch, for the wobble. */
  bumpAt: number
  /** Bit per hand that touched it last frame, so a touch counts once. */
  touching: number
}

/** What happened during an update, for sounds, voice and effects. */
export interface BeatEvents {
  cut(block: Block, x: number, y: number, size: number, points: number, combo: number): void
  miss(block: Block): void
  wrongHand(block: Block): void
  wrongWay(block: Block): void
  part(part: Part): void
  beat(beat: number, delay: number): void
}

/** Where a block is drawn now: screen px, its size, and how far it came (0 far away, 1 here). */
export interface BlockSpot {
  x: number
  y: number
  size: number
  progress: number
}

export class BeatState {
  width = 0
  height = 0
  chart: Chart = makeChart()
  blocks: Block[] = []
  score = 0
  combo = 0
  bestCombo = 0
  cuts = 0
  perfects = 0
  /** Song time in ms since the music started; the first beat is at `startDelay`. */
  songMs = 0
  started = false
  /** The part playing now (index into chart.parts, -1 for the warm-up), and the song ms it started. */
  part = -1
  partAt = -Infinity
  /** Left and right hand (the head of HitPoints is not used). */
  readonly hands: HitPoints = newHitPoints()
  /** Middle of the shoulders and the torso length, px, eased. */
  shoulderX = 0
  shoulderY = 0
  torso = 0
  private targetX = 0
  private targetY = 0
  private targetTorso = 0
  private seenAt = -Infinity
  private lastNow = 0
  private lastTick = playClock.now()
  /** First block that is not settled yet. */
  private cursor = 0
  private nextBeat = 0
  private readonly at: BlockSpot = { x: 0, y: 0, size: 0, progress: 0 }
  /** The numbers of the age preset, see levels.ts; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)
  /** "I play sitting down", for this round; set in reset(). */
  private seated = false

  constructor(private readonly events: BeatEvents, private readonly beatMs: number, private readonly startDelay: number) {
    this.reset(1)
  }

  get beat(): number {
    return (this.songMs - this.startDelay) / this.beatMs
  }

  get finished(): boolean {
    return this.beat >= this.chart.endBeat
  }

  get multiplier(): number {
    return Math.min(MAX_MULTIPLIER, 1 + Math.floor(this.combo / MULTIPLIER_EVERY))
  }

  /** Share of the song played, 0-1. */
  get progress(): number {
    return clamp(this.beat / this.chart.endBeat, 0, 1)
  }

  isPresent(now: number): boolean {
    return now - this.seenAt < LOST_MS
  }

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
    for (const pt of this.hands) pt.visible = false
  }

  /** A new round at the age preset `level`; `seated` for a kid who plays sitting down. */
  reset(level: Level, seated = false): void {
    this.tuning = atLevel(LEVELS, level)
    this.seated = seated
    this.chart = makeChart()
    this.blocks = this.chart.notes.map((note) => ({ note, state: 'coming', judgement: null, bumpAt: -Infinity, touching: 0 }))
    this.score = 0
    this.combo = 0
    this.bestCombo = 0
    this.cuts = 0
    this.perfects = 0
    this.songMs = 0
    this.started = false
    this.part = -1
    this.partAt = -Infinity
    this.cursor = 0
    this.nextBeat = 0
  }

  setPlayer(person: TrackedPerson | null, aspect: number, now: number): void {
    if (!person) return
    const rect = coverRect(this.width, this.height, aspect)
    const lm = person.landmarks
    const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder]
    const lh = lm[LM.leftHip], rh = lm[LM.rightHip]
    const sx = rect.x + ((ls.x + rs.x) / 2) * rect.width
    const sy = rect.y + ((ls.y + rs.y) / 2) * rect.height
    const hx = rect.x + ((lh.x + rh.x) / 2) * rect.width
    const hy = rect.y + ((lh.y + rh.y) / 2) * rect.height
    this.targetX = sx
    this.targetY = sy
    const hipsSeen = lh.visibility >= MIN_VISIBILITY && rh.visibility >= MIN_VISIBILITY
    const torso = this.seated && !hipsSeen
      ? Math.hypot((rs.x - ls.x) * rect.width, (rs.y - ls.y) * rect.height) * TORSO_PER_SHOULDER
      : Math.hypot(hx - sx, hy - sy)
    this.targetTorso = Math.max(40, torso)
    if (this.torso === 0) {
      this.shoulderX = sx
      this.shoulderY = sy
      this.torso = this.targetTorso
    }
    if (aimHitPoints(this.hands, person, rect, this.handRadius, HEAD)) this.seenAt = now
  }

  /** Hand radius in px: grows with the body on screen. */
  get handRadius(): number {
    return Math.max(16, this.torso * 0.17)
  }

  /** Eases the hands and the body anchor; runs every display frame. */
  track(now: number): void {
    const dt = Math.min(now - this.lastTick, 50)
    this.lastTick = now
    easeHitPoints(this.hands, dt, this.isPresent(now))
    if (this.torso > 0) {
      // The landing spots follow the body slowly, so a lean does not throw the blocks around
      const k = 1 - Math.exp(-dt / 250)
      this.shoulderX += (this.targetX - this.shoulderX) * k
      this.shoulderY += (this.targetY - this.shoulderY) * k
      this.torso += (this.targetTorso - this.torso) * k
    }
  }

  /** Block size at full size, px. */
  get blockSize(): number {
    const t = this.torso || this.height * 0.2
    const scale = this.tuning.blockSize
    return clamp(t * 0.6 * scale, 56 * scale, Math.min(this.width, this.height) * 0.2 * scale)
  }

  /** Where blocks come from: far behind the player, above the head. */
  get origin(): { x: number; y: number } {
    return { x: this.width / 2 + ((this.shoulderX || this.width / 2) - this.width / 2) * 0.4, y: Math.max(HUD_TOP * 0.6, this.height * 0.2) }
  }

  /** The landing spot of a note, px, kept inside the screen. */
  landing(note: Note): { x: number; y: number } {
    const t = this.torso || this.height * 0.2
    const cx = this.shoulderX || this.width / 2
    const cy = this.shoulderY || this.height * 0.45
    const half = this.blockSize / 2 + 8
    const side = note.hand === 0 ? -1 : 1
    return {
      x: clamp(cx + side * SIDE_REACH * t, half, this.width - half),
      y: clamp(cy + (note.row * ROW_STEP + ROW_LIFT) * t, HUD_TOP + half, this.height - HUD_BOTTOM - half)
    }
  }

  /** Where a coming block is drawn at `beat`. Past its beat it stays at the landing spot. */
  spot(block: Block, beat: number, out: BlockSpot): BlockSpot {
    const { note } = block
    const p = clamp(1 - (note.beat - beat) / note.approach, 0, 1)
    // Slow far away, fast when close, like flying toward the camera
    const k = p * p
    const o = this.origin
    const land = this.landing(note)
    out.progress = p
    out.x = o.x + (land.x - o.x) * k
    out.y = o.y + (land.y - o.y) * k
    out.size = this.blockSize * (0.18 + 0.82 * k)
    return out
  }

  update(deltaTime: number, now: number): void {
    if (!this.started) {
      // The shell starts the music in the same frame as the first update
      this.started = true
      this.songMs = 0
    } else {
      const step = now - this.lastNow
      // A long gap means the tab was hidden; the music was paused too
      this.songMs += step > 500 ? deltaTime : step
    }
    this.lastNow = now
    const beat = this.beat

    // Drums on the beat, scheduled a little ahead
    while (this.nextBeat <= this.chart.endBeat) {
      const at = this.startDelay + this.nextBeat * this.beatMs
      if (at > this.songMs + 120) break
      if (at >= this.songMs - 20) this.events.beat(this.nextBeat, Math.max(0, at - this.songMs) / 1000)
      this.nextBeat++
    }

    const next = this.chart.parts[this.part + 1]
    if (next && beat >= next.beat - 3) {
      this.part++
      this.partAt = this.songMs
      this.events.part(next)
    }

    this.checkCuts(beat, deltaTime)

    for (let i = this.cursor; i < this.blocks.length; i++) {
      const b = this.blocks[i]
      if (b.note.beat - b.note.approach > beat) break
      if (b.state === 'coming' && beat > b.note.beat + this.tuning.lateBeats) {
        b.state = 'missed'
        this.combo = 0
        this.events.miss(b)
      }
    }
    while (this.cursor < this.blocks.length && this.blocks[this.cursor].state !== 'coming') this.cursor++
  }

  private checkCuts(beat: number, deltaTime: number): void {
    const frames = Math.max(1, deltaTime / FRAME_MS)
    const minSpeed = (this.tuning.cutSpeed * this.torso * FRAME_MS) / 1000
    for (let i = this.cursor; i < this.blocks.length; i++) {
      const b = this.blocks[i]
      if (b.note.beat - this.tuning.earlyBeats > beat) break
      if (b.state !== 'coming') continue
      const spot = this.spot(b, beat, this.at)
      let touching = 0
      for (let h = 0; h < 2; h++) {
        const pt = this.hands[h]
        if (!pt.visible) continue
        const reach = spot.size * 0.5 + pt.radius * 0.8
        if (segmentDistanceSq(spot.x, spot.y, pt.lastX, pt.lastY, pt.x, pt.y) > reach * reach) continue
        touching |= 1 << h
        // The swipe: this frame's move, or the smoothed speed when the pose came between frames
        let vx = (pt.x - pt.lastX) / frames
        let vy = (pt.y - pt.lastY) / frames
        if (Math.hypot(pt.vx, pt.vy) > Math.hypot(vx, vy)) {
          vx = pt.vx
          vy = pt.vy
        }
        const speed = Math.hypot(vx, vy)
        if (speed < minSpeed) continue
        const dir = DIR_VECTORS[b.note.dir]
        const along = (vx * dir.x + vy * dir.y) / speed
        if (h === b.note.hand && along >= this.tuning.dirTolerance) {
          this.cut(b, spot, beat)
          break
        }
        if (b.touching & (1 << h)) continue
        b.bumpAt = this.songMs
        if (h !== b.note.hand) this.events.wrongHand(b)
        else this.events.wrongWay(b)
      }
      b.touching = touching
    }
    for (const pt of this.hands) {
      pt.lastX = pt.x
      pt.lastY = pt.y
    }
  }

  private cut(b: Block, spot: BlockSpot, beat: number): void {
    const judgement: Judgement = Math.abs(beat - b.note.beat) <= this.tuning.perfectBeats ? 'perfect' : 'good'
    b.state = 'cut'
    b.judgement = judgement
    this.combo++
    this.bestCombo = Math.max(this.bestCombo, this.combo)
    this.cuts++
    if (judgement === 'perfect') this.perfects++
    const points = (judgement === 'perfect' ? PERFECT_POINTS : GOOD_POINTS) * this.multiplier
    this.score += points
    this.events.cut(b, spot.x, spot.y, spot.size, points, this.combo)
  }
}
