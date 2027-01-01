import { playClock } from '../../game/playClock'
import type { AudioManager } from '../../audio/AudioManager'
import { atLevel, type Level } from '../../game/level'
import { particles, textScale } from '../../game/access'
import { angleDiff } from '../../game/math'
import { LM, type Landmark } from '../../pose/PoseDetector'
import { L_THIGH, LIMB_JOINTS, matchPose, PART_COUNT, PoseAngles, R_THIGH, TORSO, type Tolerance } from '../../pose/poseMatch'
import type { BodyLayers, Rect } from '../../renderer/body'
import { drawGroundedPlayer } from '../../renderer/grounded'
import { Scene } from '../../game/art'
import { BACK_RIGHT, createGlow, drawLayer, drawOutlinedText, FONT_FAMILY, FrameClock, INK, Shake, type Viewport } from '../../renderer/canvas'
import type { RoundResult } from '../types'
import {
  HEAD, JOINT_COUNT, L_AN, L_EL, L_HIP, L_KN, L_SH, L_WR, R_AN, R_EL, R_HIP, R_KN, R_SH, R_WR,
  drawDancer, drawStickFigure, layoutFigure
} from './figure'
import { buildRoutine, OUTRO_BEATS, POSES, REST, SEATED_WEIGHTS, type DancePose, type Note, type Routine } from './poses'
import { LEVELS, type Tuning } from './levels'
import { DanceSounds } from './sounds'
import { lang, type Lang } from '../../i18n'
import { t } from './text'

// ---------------------------------------------------------------- tuning

/** Match (0-1) needed for each judgement. Forgiving: kids are still learning the moves. */
const PERFECT_AT = 0.8
const GOOD_AT = 0.6
const OK_AT = 0.4
/** A segment this well matched is drawn green. */
const SEGMENT_OK = 0.7
/** Average match during a hold that earns the hold bonus. */
const HOLD_OK = 0.55

/** Beats before the hit in which the best match counts; the beats after are windowAfter in levels.ts (later is looser: kids react late). */
const WINDOW_BEFORE = 0.45
/** From this many beats before the hit, a perfect match is judged at once. */
const EARLY_PERFECT = 0.2
/** Beats a card takes to slide from the right edge to the hit ring. */
const LEAD_BEATS = 4
/**
 * The dancer, its move name and the ghost on the player switch to the next move this many
 * beats before its hit. A full beat (about half a second) gives young kids time to copy it.
 */
const COACH_LEAD = 1
/** Without visible legs, a leg move can score at most Good. */
const LEGS_UNSEEN_MAX = 0.75
/** Angle error in degrees that still scores full, and the error that scores nothing: arms, then legs and torso. */
const ARM_TOLERANCE: Tolerance = { full: 22, zero: 70 }
const LEG_TOLERANCE: Tolerance = { full: 28, zero: 85 }

/** The tolerance of each part in radians, times `scale` (tolerance in levels.ts). */
function tolerances(scale: number): Tolerance[] {
  return Array.from({ length: PART_COUNT }, (_, i) => {
    const t = i < 4 ? ARM_TOLERANCE : LEG_TOLERANCE
    return { full: t.full * Math.PI / 180 * scale, zero: t.zero * Math.PI / 180 * scale }
  })
}

const COMBO_BONUS = 5
const COMBO_BONUS_MAX = 20
const HOLD_BONUS_PER_BEAT = 25
/** Pose time constant for the dancer and for drawing the player between pose updates (ms). */
const COACH_SMOOTHING_MS = 70
const VIEW_SMOOTHING_MS = 60
/** Drum notes are queued this far ahead on the audio clock. */
const DRUM_AHEAD_MS = 120

const LABEL_POP_MS = 350
const FEEDBACK_MS = 850
const CARD_POP_MS = 420
const MILESTONE_MS = 1100
const MILESTONE_EVERY = 10

interface Judgement {
  label: 'judge.perfect' | 'judge.good' | 'judge.ok' | 'judge.miss'
  /** Its count on the game-over panel. */
  detail: 'detail.perfect' | 'detail.good' | 'detail.ok' | null
  color: string
  points: number
  accuracy: number
}

const PERFECT = 0
const GOOD = 1
const OK = 2
const MISS = 3
const JUDGEMENTS: Judgement[] = [
  { label: 'judge.perfect', detail: 'detail.perfect', color: '#FFD23F', points: 100, accuracy: 1 },
  { label: 'judge.good', detail: 'detail.good', color: '#5BEA9B', points: 60, accuracy: 0.7 },
  { label: 'judge.ok', detail: 'detail.ok', color: '#7CC4FF', points: 30, accuracy: 0.4 },
  { label: 'judge.miss', detail: null, color: '#D9CCFF', points: 0, accuracy: 0 }
]
/** What the voice says on the game-over panel, by stars; the screen shows text.ts `headline.<stars>`. */
const HEADLINES = ['Keep dancing!', 'Nice moves!', 'Great dancing!', 'Dance star!'] as const
const HEADLINE_KEYS = ['headline.0', 'headline.1', 'headline.2', 'headline.3'] as const

const MATCHED = '#45E089'
const PARTY = ['#FF5D8F', '#FFD23F', '#4FD8FF', '#B57BFF', '#5BEA9B', '#FF9A3D']

/** Landmarks drawn on screen: the ghost hangs off these. */
const VIEW_LANDMARKS = [
  LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftElbow, LM.rightElbow, LM.leftWrist, LM.rightWrist,
  LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle
]

/** Ghost limb chain: [segment, start joint, end joint, minimum length as a fraction of the torso]. */
const GHOST_LIMBS: readonly (readonly [number, number, number, number])[] = [
  [0, L_SH, L_EL, 0.5], [1, L_EL, L_WR, 0.45], [2, R_SH, R_EL, 0.5], [3, R_EL, R_WR, 0.45],
  [4, L_HIP, L_KN, 0.65], [5, L_KN, L_AN, 0.6], [6, R_HIP, R_KN, 0.65], [7, R_KN, R_AN, 0.6]
]
/** Ghost hands, then feet: drawn as round targets. */
const GHOST_ENDS = [L_WR, R_WR, L_AN, R_AN]
const NO_DASH: number[] = []
/** Figure joint for each landmark, for anchoring the ghost on the player. */
const ANCHORS: readonly (readonly [number, number])[] = [
  [L_SH, LM.leftShoulder], [R_SH, LM.rightShoulder], [L_HIP, LM.leftHip], [R_HIP, LM.rightHip]
]

interface NoteState {
  note: Note
  best: number
  judgement: number      // -1 until judged
  judgedAt: number       // playClock.now() of the judgement
  holdSum: number
  holdCount: number
  holdDone: boolean
  doneAt: number         // playClock.now() when the card leaves
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
  active: boolean
}

const PARTICLES = 160

export class DanceGame {
  private width = 0
  private height = 0
  private s = 1
  /** The disco stage, a little darker so the cards, the dancer and the player stand out. */
  private readonly scene = new Scene('dance-stage', 'dance-stage-portrait', { wash: 'rgba(30, 20, 80, 0.25)' })
  private cards = new Map<string, HTMLCanvasElement>()
  private cardSize = 96
  /** The pixel ratio and the language the cards were drawn in: a new language draws them again. */
  private cardDpr = 1
  private cardLang: Lang | null = null
  /** Bottom edge of the move track, and the center of its hit ring. */
  private trackBottom = 0
  private hitX = 0
  private hitY = 0
  private readonly glowPink = createGlow('rgba(255, 93, 180, 0.8)', 256)
  private readonly glowCyan = createGlow('rgba(79, 216, 255, 0.8)', 256)
  private readonly glowGold = createGlow('rgba(255, 220, 90, 0.9)', 128)

  private readonly sounds: DanceSounds
  /** The player's part angles, and each part's match with the move (see matchPose). */
  private readonly angles = new PoseAngles()
  private readonly partScores = new Float32Array(PART_COUNT)
  private readonly shake = new Shake()
  private readonly clock = new FrameClock()

  // Song clock
  private readonly beatMs: number
  private readonly startDelay: number
  private started = false
  private songMs = 0
  private lastNow = 0
  private nextHalfBeat = 0
  private endBeat = 0

  // Round
  /** The numbers of the age preset, see levels.ts, and the match tolerance they give; set in reset(). */
  private tuning: Tuning = atLevel(LEVELS, 1)
  private tolerance: readonly Tolerance[] = tolerances(1)
  /** The routine of this round: a new one each round, see buildRoutine. */
  routine: Routine | undefined
  private notes: NoteState[] = []
  private cursor = 0
  private score = 0
  private combo = 0
  private readonly counts = [0, 0, 0, 0]
  private bestCombo = 0
  private liveMatch = 0
  /** False when the current move needs legs and the camera does not see them. */
  private legsSeen = true
  /** The kid plays sitting down: arm moves only, and only the arms count. Set in reset(). */
  private seated = false

  // Player on screen
  private hasPose = false
  private readonly rawView = new Float32Array(66)
  private readonly view = new Float32Array(66)
  private lastRender = 0
  /** Where the camera frame is drawn: fitted into the space beside the dancer, see layout(). */
  private readonly rect: Rect = { x: 0, y: 0, width: 1, height: 1 }
  private readonly area: Rect = { x: 0, y: 0, width: 1, height: 1 }
  private readonly ghost = new Float32Array(JOINT_COUNT * 2)
  private readonly dash = [0, 0]

  // Dancer
  private readonly coachAngles = new Float32Array(PART_COUNT)
  private readonly coachTarget = new Float32Array(PART_COUNT)
  private readonly coachJoints = new Float32Array(JOINT_COUNT * 2)
  /** Last move the dancer has started, -1 before the first. */
  private coachIndex = -1
  private coachLast = 0
  private coachChangedAt = -Infinity
  private coachX = 0
  private coachFloor = 0
  private coachTop = 0
  private coachSize = 120

  // Effects
  private feedback = { judgement: -1, at: -Infinity, x: 0, y: 0 }
  private holdBonus = { points: 0, at: -Infinity }
  private milestone = { combo: 0, at: -Infinity }
  private readonly particles: Particle[] = Array.from({ length: PARTICLES }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, color: 'white', active: false
  }))

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    audio: AudioManager,
    private readonly body: BodyLayers,
    private readonly cameraAspect: () => number
  ) {
    this.sounds = new DanceSounds(audio)
    this.beatMs = 60000 / audio.musicTempo
    this.startDelay = audio.musicStartDelay
    this.coachAngles.set(REST.angles)
  }

  /** Moves judged Good or Perfect this round. */
  get goodMoves(): number {
    return this.counts[0] + this.counts[1]
  }

  // ---------------------------------------------------------------- shell hooks

  resize(view: Viewport): void {
    const w = view.width
    const h = view.height
    this.width = w
    this.height = h
    this.s = Math.max(0.55, Math.min(1.5, Math.min(w / 1280, h / 720)))
    const s = this.s
    // Cards big enough for the figure to read from a few steps away
    this.cardSize = Math.round(Math.max(64, Math.min(150, w * 0.19, h * 0.16)))
    this.trackBottom = 32 * s + this.cardSize
    // The hit ring (drawn 14 px wider than a card, plus its pulse) sits right of the Back button
    this.hitX = Math.max(32 * s, view.safe.left + BACK_RIGHT + 16 * s) + this.cardSize / 2
    this.hitY = 22 * s + this.cardSize / 2

    if (w < h * 0.85) {
      // Portrait: the dancer in a band under the track, the player below it
      this.coachTop = this.trackBottom + 48 * s
      this.coachFloor = this.trackBottom + Math.max(160, h * 0.3)
      this.coachSize = Math.max(100, Math.min(this.coachFloor - this.coachTop, w * 0.5))
      this.coachX = Math.max(this.coachSize * 0.55, w * 0.3)
      this.area.x = 0
      this.area.y = this.coachFloor + 8 * s
    } else {
      // Landscape: the dancer on the left, the player on the right
      this.coachTop = this.trackBottom + 64 * s
      this.coachFloor = h - 90 * s
      this.coachSize = Math.max(120, Math.min(this.coachFloor - this.coachTop, w * 0.28))
      this.coachX = 24 * s + this.coachSize * 0.55
      this.area.x = this.coachX + this.coachSize * 0.48
      this.area.y = this.trackBottom + 8 * s
    }
    this.area.width = w - this.area.x
    this.area.height = h - this.area.y
    this.scene.setLayer(view, (ctx, w, h) => {
      if (!this.scene.paint(ctx, 0, 0, w, h, 0.4)) paintStage(ctx, w, h)
    }, { margin: 20, opaque: true })
    this.cardDpr = view.dpr
    this.bakeCards()
  }

  /** Draws the move cards at the card size, with the move names in the language of the screen. */
  private bakeCards(): void {
    this.cardLang = lang()
    this.cards.clear()
    for (const pose of Object.values(POSES)) this.cards.set(pose.id, makeCard(pose, this.cardSize, this.cardDpr))
  }

  /** Fits the whole camera frame into the player area, so the player never hides under the track. */
  private layout(): Rect {
    const a = this.area
    const aspect = this.cameraAspect()
    const height = Math.min(a.height, a.width / aspect)
    const r = this.rect
    r.height = height
    r.width = height * aspect
    r.x = a.x + (a.width - r.width) / 2
    r.y = a.y + (a.height - height) / 2
    return r
  }

  /** A new round at the age preset `level`; `seated`: the kid plays sitting down. */
  reset(level: Level, seated: boolean): void {
    this.seated = seated
    this.tuning = atLevel(LEVELS, level)
    this.tolerance = tolerances(this.tuning.tolerance)
    this.routine = buildRoutine(this.routine, level, seated)
    this.notes = this.routine.notes.map((note) => ({
      note, best: 0, judgement: -1, judgedAt: 0, holdSum: 0, holdCount: 0, holdDone: note.hold === 0, doneAt: Infinity
    }))
    const last = this.notes[this.notes.length - 1].note
    this.endBeat = last.beat + last.hold + OUTRO_BEATS
    this.cursor = 0
    this.started = false
    this.songMs = 0
    this.nextHalfBeat = 0
    this.score = 0
    this.combo = 0
    this.bestCombo = 0
    this.counts.fill(0)
    this.liveMatch = 0
    this.legsSeen = true
    this.coachIndex = -1
    this.feedback.at = this.holdBonus.at = this.milestone.at = -Infinity
    for (const p of this.particles) p.active = false
  }

  /** One pose frame of the player. */
  onPose(landmarks: readonly Landmark[]): void {
    this.angles.measure(landmarks, this.cameraAspect())
    for (const i of VIEW_LANDMARKS) {
      this.rawView[i * 2] = landmarks[i].x
      this.rawView[i * 2 + 1] = landmarks[i].y
    }
    if (!this.hasPose) {
      this.view.set(this.rawView)
      this.hasPose = true
    }

    const focus = this.notes[this.cursor]
    if (!focus) return
    const match = this.matchPose(focus.note.pose)
    this.liveMatch = match
    if (!this.started) return

    const beat = this.beatNow()
    const { note } = focus
    if (focus.judgement < 0 && beat >= note.beat - WINDOW_BEFORE) {
      focus.best = Math.max(focus.best, match)
      if (match >= PERFECT_AT && beat >= note.beat - EARLY_PERFECT) this.judge(focus)
    }
    if (note.hold > 0 && beat >= note.beat && beat < note.beat + note.hold) {
      focus.holdSum += match
      focus.holdCount++
    }
  }

  update(deltaTime: number, now: number): RoundResult | null {
    if (!this.started) {
      // The shell started the music in this same frame
      this.started = true
      this.songMs = 0
    } else {
      const step = now - this.lastNow
      // A long gap means the tab was hidden; the music was paused too
      this.songMs += step > 500 ? deltaTime : step
    }
    this.lastNow = now

    this.scheduleDrums()

    const beat = this.beatNow()
    while (this.cursor < this.notes.length) {
      const ns = this.notes[this.cursor]
      if (ns.judgement < 0) {
        if (beat < ns.note.beat + this.tuning.windowAfter) break
        this.judge(ns)
      }
      if (!ns.holdDone) {
        if (beat < ns.note.beat + ns.note.hold) break
        this.finishHold(ns)
      }
      this.cursor++
    }

    if (this.cursor >= this.notes.length && beat >= this.endBeat) return this.result()
    return null
  }

  render(now: number, debug: boolean): void {
    const ctx = this.ctx
    const f = this.clock.tick(now)
    // Before the music starts, the dancer still bounces to a beat
    const beat = this.started ? this.beatNow() : now / this.beatMs
    const pulse = beatPulse(beat)

    this.shake.update(now)
    ctx.save()
    ctx.translate(this.shake.x, this.shake.y)
    const background = this.scene.layer
    if (background) drawLayer(ctx, background, -20, -20)
    this.drawLights(beat, pulse)

    const rect = this.layout()
    this.smoothView(now)
    const focus = this.started ? this.notes[this.cursor] : undefined
    // The ghost shows the move the dancer shows, so both change together
    const ghost = this.coachNote(beat)
    const matched = this.liveMatch >= PERFECT_AT && focus !== undefined
    drawGroundedPlayer(ctx, this.body, rect.x + rect.width / 2, rect.y, rect.height, matched ? MATCHED : 'white',
      { light: '#DE9EFF', floor: 'standing' })
    if (ghost) this.drawGhost(rect, ghost, beat)

    this.drawCoach(now, beat)
    this.drawTrack(now, beat, pulse)
    this.drawHud(now, beat)
    this.updateParticles(f)
    this.drawFeedback(now)
    if (debug) this.drawDebug()
    ctx.restore()
  }

  // ---------------------------------------------------------------- timing and scoring

  private beatNow(): number {
    return (this.songMs - this.startDelay) / this.beatMs
  }

  /**
   * Match with a move. A leg move with no thigh in view tops out at Good, so arms alone cannot
   * earn Perfect. Sitting down, only the arms count and the legs need not be seen.
   */
  private matchPose(pose: DancePose): number {
    if (this.seated) {
      this.legsSeen = true
      return matchPose(pose.angles, null, this.angles, SEATED_WEIGHTS, this.tolerance, this.partScores)
    }
    const seen = this.angles.ok
    this.legsSeen = seen[L_THIGH] === 1 || seen[R_THIGH] === 1
    const match = matchPose(pose.angles, null, this.angles, pose.weights, this.tolerance, this.partScores)
    return pose.legs && !this.legsSeen ? Math.min(match, LEGS_UNSEEN_MAX) : match
  }

  /** The weights a move is scored with: the arms only for a kid sitting down. */
  private weightsOf(pose: DancePose): Float32Array {
    return this.seated ? SEATED_WEIGHTS : pose.weights
  }

  private scheduleDrums(): void {
    const half = this.beatMs / 2
    const lastHalf = this.endBeat * 2
    for (;;) {
      const at = this.startDelay + this.nextHalfBeat * half
      if (at > this.songMs + DRUM_AHEAD_MS || this.nextHalfBeat > lastHalf) return
      if (at >= this.songMs - 20) this.sounds.drum(this.nextHalfBeat, Math.max(0, at - this.songMs) / 1000)
      this.nextHalfBeat++
    }
  }

  private judge(ns: NoteState): void {
    const m = ns.best
    const j = m >= PERFECT_AT ? PERFECT : m >= GOOD_AT ? GOOD : m >= OK_AT ? OK : MISS
    const now = playClock.now()
    ns.judgement = j
    ns.judgedAt = now
    if (ns.holdDone) ns.doneAt = now
    this.counts[j]++

    const rect = this.rect
    const headX = rect.x + this.view[LM.nose * 2] * rect.width
    const headY = rect.y + this.view[LM.nose * 2 + 1] * rect.height
    this.feedback.judgement = j
    this.feedback.at = now
    this.feedback.x = this.hasPose ? headX : this.width / 2
    this.feedback.y = this.hasPose ? headY - rect.height * 0.14 : this.height * 0.4

    if (j === MISS) {
      this.combo = 0
      this.sounds.miss()
      return
    }
    this.combo++
    this.bestCombo = Math.max(this.bestCombo, this.combo)
    this.score += JUDGEMENTS[j].points + COMBO_BONUS * Math.min(this.combo, COMBO_BONUS_MAX)

    if (j === PERFECT) {
      this.sounds.perfect()
      this.shake.trigger(5 * this.s, 160)
      this.burstOnHands(rect, 16)
      this.burst(this.feedback.x, this.feedback.y, 18, JUDGEMENTS[PERFECT].color)
    } else if (j === GOOD) {
      this.sounds.good()
      this.burstOnHands(rect, 9)
    } else {
      this.sounds.ok()
    }
    if (this.combo % MILESTONE_EVERY === 0) {
      this.milestone.combo = this.combo
      this.milestone.at = now
    }
    this.cardBurst(ns)
  }

  private finishHold(ns: NoteState): void {
    const now = playClock.now()
    ns.holdDone = true
    ns.doneAt = now
    if (ns.holdCount === 0 || ns.holdSum / ns.holdCount < HOLD_OK) return
    const points = HOLD_BONUS_PER_BEAT * ns.note.hold
    this.score += points
    this.holdBonus.points = points
    this.holdBonus.at = now
    this.sounds.holdDone()
    this.burstOnHands(this.rect, 12)
    this.cardBurst(ns)
  }

  private result(): RoundResult {
    const total = this.notes.length
    let accuracy = 0
    for (let j = 0; j < this.counts.length; j++) accuracy += this.counts[j] * JUDGEMENTS[j].accuracy
    accuracy /= total
    const rating = accuracy >= 0.75 ? 3 : accuracy >= 0.5 ? 2 : accuracy >= 0.2 ? 1 : 0
    // Only the judgements the player earned, so a perfect round does not read "0 Good"
    const parts: string[] = []
    for (const j of [PERFECT, GOOD, OK]) {
      const key = JUDGEMENTS[j].detail
      if (key && this.counts[j] > 0) parts.push(t(key, { n: this.counts[j] }))
    }
    if (this.bestCombo >= 3) parts.push(t('detail.bestCombo', { n: this.bestCombo }))
    return {
      score: this.score,
      detail: parts.join(' · '),
      rating,
      headline: { say: HEADLINES[rating], text: t(HEADLINE_KEYS[rating]) }
    }
  }

  // ---------------------------------------------------------------- effects

  private burst(x: number, y: number, count: number, color?: string): void {
    count = particles(count)
    for (const p of this.particles) {
      if (count <= 0) return
      if (p.active) continue
      const a = Math.random() * Math.PI * 2
      const v = (2 + Math.random() * 5) * this.s
      p.x = x
      p.y = y
      p.vx = Math.cos(a) * v
      p.vy = Math.sin(a) * v - 2 * this.s
      p.life = p.maxLife = 30 + Math.random() * 25
      p.size = (5 + Math.random() * 7) * this.s
      p.color = color && Math.random() < 0.5 ? color : PARTY[(Math.random() * PARTY.length) | 0]
      p.active = true
      count--
    }
  }

  private burstOnHands(rect: Rect, count: number): void {
    if (!this.hasPose) return
    for (const i of [LM.leftWrist, LM.rightWrist]) {
      this.burst(rect.x + this.view[i * 2] * rect.width, rect.y + this.view[i * 2 + 1] * rect.height, count)
    }
  }

  private cardBurst(ns: NoteState): void {
    this.burst(this.hitX, this.hitY, 10, ns.note.pose.color)
  }

  private updateParticles(f: number): void {
    const ctx = this.ctx
    for (const p of this.particles) {
      if (!p.active) continue
      p.x += p.vx * f
      p.y += p.vy * f
      p.vy += 0.18 * this.s * f
      p.vx *= Math.pow(0.97, f)
      p.life -= f
      if (p.life <= 0) {
        p.active = false
        continue
      }
      const r = p.size * (0.4 + 0.6 * (p.life / p.maxLife))
      ctx.globalAlpha = Math.min(1, (p.life / p.maxLife) * 2)
      ctx.fillStyle = p.color
      // Four-point sparkle
      ctx.beginPath()
      ctx.moveTo(p.x, p.y - r)
      ctx.quadraticCurveTo(p.x, p.y, p.x + r, p.y)
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + r)
      ctx.quadraticCurveTo(p.x, p.y, p.x - r, p.y)
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - r)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // ---------------------------------------------------------------- drawing

  private smoothView(now: number): void {
    const k = 1 - Math.exp(-Math.min(now - this.lastRender, 50) / VIEW_SMOOTHING_MS)
    this.lastRender = now
    for (const i of VIEW_LANDMARKS) {
      this.view[i * 2] += (this.rawView[i * 2] - this.view[i * 2]) * k
      this.view[i * 2 + 1] += (this.rawView[i * 2 + 1] - this.view[i * 2 + 1]) * k
    }
  }

  private drawLights(beat: number, pulse: number): void {
    const ctx = this.ctx
    const w = this.width
    const h = this.height
    const r = Math.max(w, h) * 0.55
    const sway = Math.sin(beat * Math.PI * 0.25) * w * 0.08
    ctx.globalAlpha = 0.25 + pulse * 0.35
    ctx.drawImage(this.glowPink, w * 0.18 + sway - r / 2, h * 0.35 - r / 2, r, r)
    ctx.drawImage(this.glowCyan, w * 0.82 - sway - r / 2, h * 0.35 - r / 2, r, r)
    ctx.globalAlpha = 0.18 + pulse * 0.3
    ctx.drawImage(this.glowGold, w * 0.5 - r * 0.6, h * 0.82 - r * 0.25, r * 1.2, r * 0.5)
    ctx.globalAlpha = 1
  }

  /** Target pose drawn over the player, sized to their own shoulders and hips. */
  private drawGhost(rect: Rect, ns: NoteState, beat: number): void {
    if (!this.hasPose) return
    const { note } = ns
    const ahead = note.beat - beat
    const alpha = ns.judgement >= 0 || ahead < 0 ? 1 : Math.max(0.5, Math.min(1, 1.8 - ahead * 0.5))
    const pose = note.pose
    const g = this.ghost
    const v = this.view
    for (const [joint, lm] of ANCHORS) {
      g[joint * 2] = rect.x + v[lm * 2] * rect.width
      g[joint * 2 + 1] = rect.y + v[lm * 2 + 1] * rect.height
    }
    const neckX = (g[L_SH * 2] + g[R_SH * 2]) / 2
    const neckY = (g[L_SH * 2 + 1] + g[R_SH * 2 + 1]) / 2
    const hipX = (g[L_HIP * 2] + g[R_HIP * 2]) / 2
    const hipY = (g[L_HIP * 2 + 1] + g[R_HIP * 2 + 1]) / 2
    const torso = Math.max(Math.hypot(neckX - hipX, neckY - hipY), rect.height * 0.08)

    for (const [seg, from, to, minLength] of GHOST_LIMBS) {
      const [a, b] = LIMB_JOINTS[seg]
      const measured = Math.hypot((v[b * 2] - v[a * 2]) * rect.width, (v[b * 2 + 1] - v[a * 2 + 1]) * rect.height)
      const length = Math.max(measured, torso * minLength)
      const angle = pose.angles[seg]
      g[to * 2] = g[from * 2] + Math.sin(angle) * length
      g[to * 2 + 1] = g[from * 2 + 1] + Math.cos(angle) * length
    }

    const ctx = this.ctx
    const width = torso * 0.2
    ctx.lineCap = 'round'
    ctx.globalAlpha = alpha
    // Sitting down, the ghost shows the arms only, as only they count
    const legs = pose.legs && !this.seated
    const weights = this.weightsOf(pose)
    const limbs = legs ? GHOST_LIMBS.length : 4
    // Soft white band under every ghost limb
    ctx.beginPath()
    for (let i = 0; i < limbs; i++) {
      const [, from, to] = GHOST_LIMBS[i]
      ctx.moveTo(g[from * 2], g[from * 2 + 1])
      ctx.lineTo(g[to * 2], g[to * 2 + 1])
    }
    if (weights[TORSO] > 0) {
      ctx.moveTo(hipX, hipY)
      ctx.lineTo(hipX + Math.sin(pose.angles[TORSO]) * torso, hipY + Math.cos(pose.angles[TORSO]) * torso)
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.lineWidth = width * 1.9
    ctx.stroke()

    // Colored core: green when that limb matches, else the move's color, dashed
    matchPose(pose.angles, null, this.angles, weights, this.tolerance, this.partScores)
    const scores = this.partScores
    this.dash[0] = width * 1.4
    this.dash[1] = width * 1.1
    for (let i = 0; i < limbs; i++) {
      const [seg, from, to] = GHOST_LIMBS[i]
      // A limb the camera cannot see never turns green
      const ok = scores[seg] >= SEGMENT_OK && this.angles.ok[seg] === 1
      ctx.setLineDash(ok ? NO_DASH : this.dash)
      ctx.beginPath()
      ctx.moveTo(g[from * 2], g[from * 2 + 1])
      ctx.lineTo(g[to * 2], g[to * 2 + 1])
      ctx.strokeStyle = INK
      ctx.lineWidth = width + 4 * this.s
      ctx.stroke()
      ctx.strokeStyle = ok ? MATCHED : pose.color
      ctx.lineWidth = width
      ctx.stroke()
    }
    ctx.setLineDash(NO_DASH)

    // Hands and feet of the ghost: big round targets
    ctx.fillStyle = 'white'
    ctx.strokeStyle = INK
    ctx.lineWidth = 3 * this.s
    ctx.beginPath()
    const ends = legs ? 4 : 2
    for (let i = 0; i < ends; i++) {
      const j = GHOST_ENDS[i]
      ctx.moveTo(g[j * 2] + width * 0.75, g[j * 2 + 1])
      ctx.arc(g[j * 2], g[j * 2 + 1], width * 0.75, 0, Math.PI * 2)
    }
    ctx.fill()
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  /** The move the dancer and the ghost show now: each one from COACH_LEAD beats before its hit. */
  private coachNote(beat: number): NoteState | undefined {
    if (!this.started) return undefined
    const notes = this.notes
    while (this.coachIndex + 1 < notes.length && beat >= notes[this.coachIndex + 1].note.beat - COACH_LEAD) {
      this.coachIndex++
      this.coachChangedAt = playClock.now()
    }
    const last = notes[notes.length - 1].note
    return this.coachIndex >= 0 && beat < last.beat + last.hold + 0.5 ? notes[this.coachIndex] : undefined
  }

  private drawCoach(now: number, beat: number): void {
    // The dancer moves into each pose just before its beat and keeps it until the next one
    const pose = this.coachNote(beat)?.note.pose ?? REST
    this.coachTarget.set(pose.angles)
    if (pose === REST) {
      // Swing the arms on the beat while waiting
      const swing = Math.sin(beat * Math.PI) * 0.35
      this.coachTarget[0] -= swing
      this.coachTarget[1] -= swing
      this.coachTarget[2] -= swing
      this.coachTarget[3] -= swing
    }
    const k = 1 - Math.exp(-Math.min(now - this.coachLast, 50) / COACH_SMOOTHING_MS)
    this.coachLast = now
    for (let i = 0; i < PART_COUNT; i++) {
      this.coachAngles[i] += angleDiff(this.coachTarget[i], this.coachAngles[i]) * k
    }

    const ctx = this.ctx
    const s = this.s
    const top = this.coachTop
    const floorY = this.coachFloor
    const size = this.coachSize
    const cx = this.coachX
    const hop = Math.abs(Math.cos(beat * Math.PI)) * size * 0.03

    // Stage spot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
    ctx.beginPath()
    ctx.ellipse(cx, floorY + size * 0.02, size * 0.42, size * 0.07, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = pose.color
    ctx.lineWidth = 4 * s
    ctx.stroke()

    layoutFigure(this.coachJoints, this.coachAngles, size, cx, floorY - hop)
    drawDancer(ctx, this.coachJoints, size, pose.color)

    // Move name above the dancer, popping when it changes; a cheer once the song is over
    const label = t(pose === REST && this.coachIndex >= 0 ? 'yay' : pose.label)
    const labelY = Math.max(Math.min(top - 18 * s, this.coachJoints[HEAD * 2 + 1] - size * 0.2), this.trackBottom + 26 * s)
    const popT = (now - this.coachChangedAt) / LABEL_POP_MS
    const pop = popT < 1 ? 1 + 0.35 * Math.sin(popT * Math.PI) : 1
    ctx.font = `800 ${Math.round(Math.max(22, 34 * s) * textScale())}px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const labelX = Math.max(cx, (ctx.measureText(label).width / 2) * pop + 16 * s)
    ctx.save()
    ctx.translate(labelX, labelY)
    ctx.scale(pop, pop)
    drawOutlinedText(ctx, label, 0, 0, pose === REST ? 'white' : pose.color, 7 * s)
    ctx.restore()
  }

  private drawTrack(now: number, beat: number, pulse: number): void {
    const ctx = this.ctx
    const s = this.s
    const size = this.cardSize
    const top = 12 * s
    const bottom = this.trackBottom
    const left = 12 * s
    const right = this.width - 12 * s
    const hitX = this.hitX
    const midY = this.hitY
    const span = right - hitX + size / 2

    // Panel
    ctx.fillStyle = 'rgba(30, 18, 70, 0.55)'
    roundRect(ctx, left, top, right - left, bottom - top, 22 * s)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.lineWidth = 3 * s
    ctx.stroke()

    // Song progress along the bottom of the panel
    if (this.started) {
      const t = Math.max(0, Math.min(1, beat / this.endBeat))
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
      roundRect(ctx, left + 22 * s, bottom - 9 * s, right - left - 44 * s, 5 * s, 2.5 * s)
      ctx.fill()
      ctx.fillStyle = '#FFD23F'
      roundRect(ctx, left + 22 * s, bottom - 9 * s, (right - left - 44 * s) * t, 5 * s, 2.5 * s)
      ctx.fill()
    }

    ctx.save()
    ctx.beginPath()
    ctx.rect(left, top, right - left, bottom - top)
    ctx.clip()

    // Beat dots slide with the cards, so the rhythm is visible
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.beginPath()
    for (let b = Math.ceil(beat); b <= beat + LEAD_BEATS + 1; b++) {
      const x = hitX + ((b - beat) / LEAD_BEATS) * span
      const r = (b % 4 === 0 ? 7 : 4) * s
      ctx.moveTo(x + r, midY)
      ctx.arc(x, midY, r, 0, Math.PI * 2)
    }
    ctx.fill()

    // Hit ring, pulsing on the beat
    const ring = size + 14 * s + pulse * 8 * s
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 5 * s
    ctx.globalAlpha = 0.6 + pulse * 0.4
    roundRect(ctx, hitX - ring / 2, midY - ring / 2, ring, ring, 20 * s)
    ctx.stroke()
    ctx.globalAlpha = 1

    // Cards, drawn far to near so the next one is on top
    if (this.started) {
      let last = this.cursor
      while (last < this.notes.length && this.notes[last].note.beat - beat < LEAD_BEATS + 0.5) last++
      for (let i = last - 1; i >= Math.max(0, this.cursor - 3); i--) this.drawCard(this.notes[i], now, beat, hitX, midY, span)
    }
    ctx.restore()
  }

  private drawCard(ns: NoteState, now: number, beat: number, hitX: number, midY: number, span: number): void {
    const ctx = this.ctx
    if (this.cardLang !== lang()) this.bakeCards()
    const card = this.cards.get(ns.note.pose.id)
    if (!card) return
    const size = this.cardSize
    const s = this.s
    const { note } = ns
    let x = hitX + Math.max(0, (note.beat - beat) / LEAD_BEATS) * span
    let scale = 1
    let alpha = 1
    if (ns.judgement >= 0) x = hitX
    if (ns.doneAt < Infinity) {
      const t = (now - ns.doneAt) / CARD_POP_MS
      if (t >= 1) return
      scale = 1 + t * 0.35
      alpha = 1 - t
    }
    ctx.globalAlpha = alpha
    const d = size * scale
    ctx.drawImage(card, x - d / 2, midY - d / 2, d, d)

    // Hold: bar fills while the pose is kept. Sized to the card, so it stays readable on phones.
    if (note.hold > 0) {
      const u = d / 96
      const held = Math.max(0, Math.min(1, (beat - note.beat) / note.hold))
      const w = d * 0.84
      const y = midY + d / 2 - 15 * u
      ctx.fillStyle = 'rgba(30, 18, 70, 0.7)'
      roundRect(ctx, x - w / 2, y, w, 9 * u, 4.5 * u)
      ctx.fill()
      ctx.fillStyle = '#FFD23F'
      roundRect(ctx, x - w / 2, y, w * held, 9 * u, 4.5 * u)
      ctx.fill()
      if (ns.doneAt === Infinity) {
        ctx.font = `800 ${Math.round(17 * u)}px ${FONT_FAMILY}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        drawOutlinedText(ctx, note.hold > 1 ? t('holdBeats', { n: note.hold }) : t('hold'), x, midY - d / 2 + 14 * u, '#FFD23F', 4.5 * u)
      }
    }

    // Judged: ring in the judgement color
    if (ns.judgement >= 0) {
      ctx.strokeStyle = JUDGEMENTS[ns.judgement].color
      ctx.lineWidth = 6 * s
      roundRect(ctx, x - d / 2, midY - d / 2, d, d, 18 * s)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  private drawHud(now: number, beat: number): void {
    const ctx = this.ctx
    const s = this.s
    // HUD text size, bigger with "Bigger text"
    const u = s * textScale()
    const x = this.width - 24 * s
    const y = this.trackBottom + 16 * s
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    ctx.font = `800 ${Math.round(56 * u)}px ${FONT_FAMILY}`
    drawOutlinedText(ctx, String(this.score), x, y, 'white', 8 * s)
    if (this.combo >= 2) {
      const bump = 1 + 0.25 * Math.max(0, 1 - (now - this.feedback.at) / 200)
      ctx.font = `800 ${Math.round(30 * u * bump)}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, t('combo', { n: this.combo }), x, y + 64 * u, '#FFD23F', 6 * s)
    }

    // "Hold it!" while a hold runs
    const centerX = this.area.x + this.area.width / 2
    const focus = this.started ? this.notes[this.cursor] : undefined
    if (focus && focus.note.hold > 0 && beat >= focus.note.beat && !focus.holdDone) {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `800 ${Math.round(40 * u)}px ${FONT_FAMILY}`
      const wobble = 1 + Math.sin(now / 90) * 0.04
      ctx.save()
      ctx.translate(centerX, this.height - 120 * s)
      ctx.scale(wobble, wobble)
      drawOutlinedText(ctx, t('holdIt'), 0, 0, '#FFD23F', 8 * s)
      ctx.restore()
    }

    // A leg move while the camera cannot see the legs; never when the kid sits (no leg moves then)
    const shown = this.coachIndex >= 0 ? this.notes[this.coachIndex] : undefined
    if (this.started && !this.seated && !this.legsSeen && shown?.note.pose.legs) {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const text = t('stepBack')
      fitFont(ctx, text, Math.round(Math.max(20, 30 * s) * textScale()), this.area.width - 32 * s)
      drawOutlinedText(ctx, text, centerX, this.height - 175 * s, 'white', 7 * s)
    }
  }

  private drawFeedback(now: number): void {
    const ctx = this.ctx
    const s = this.s
    const fb = this.feedback
    const ft = (now - fb.at) / FEEDBACK_MS
    if (fb.judgement >= 0 && ft < 1) {
      const j = JUDGEMENTS[fb.judgement]
      const pop = ft < 0.15 ? 0.6 + (ft / 0.15) * 0.6 : 1.2 - Math.min(1, (ft - 0.15) / 0.1) * 0.2
      const big = fb.judgement === PERFECT ? 1.25 : fb.judgement === MISS ? 0.75 : 1
      ctx.save()
      ctx.globalAlpha = ft > 0.7 ? (1 - ft) / 0.3 : 1
      ctx.translate(Math.max(160 * s, Math.min(this.width - 160 * s, fb.x)), Math.max(this.trackBottom + 60 * s, fb.y) - ft * 30 * s)
      ctx.scale(pop * big, pop * big)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 ${Math.round(64 * s * textScale())}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, t(j.label), 0, 0, j.color, 10 * s)
      ctx.restore()
    }

    const hb = (now - this.holdBonus.at) / FEEDBACK_MS
    if (hb < 1) {
      ctx.globalAlpha = hb > 0.7 ? (1 - hb) / 0.3 : 1
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const text = t('holdBonus', { n: this.holdBonus.points })
      fitFont(ctx, text, Math.round(36 * s * textScale()), this.area.width - 32 * s)
      drawOutlinedText(ctx, text, this.area.x + this.area.width / 2, this.height - 120 * s - hb * 30 * s, '#5BEA9B', 7 * s)
      ctx.globalAlpha = 1
    }

    const ms = (now - this.milestone.at) / MILESTONE_MS
    if (ms < 1) {
      const scale = ms < 0.2 ? 0.5 + ms * 3 : 1.1
      ctx.save()
      ctx.globalAlpha = ms > 0.75 ? (1 - ms) / 0.25 : 1
      // Over the player's body, below the judgement that pops above the head
      ctx.translate(this.area.x + this.area.width / 2, this.area.y + this.area.height * 0.62)
      ctx.scale(scale, scale)
      ctx.rotate(-0.06)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 ${Math.round(80 * s * textScale())}px ${FONT_FAMILY}`
      drawOutlinedText(ctx, t('comboBanner', { n: this.milestone.combo }), 0, 0, '#FF7EB6', 12 * s)
      ctx.restore()
    }
  }

  private drawDebug(): void {
    const ctx = this.ctx
    ctx.font = `700 16px ${FONT_FAMILY}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    const scores = this.partScores
    // i18n-ignore
    let text = `match ${this.liveMatch.toFixed(2)} |`
    for (let i = 0; i < PART_COUNT; i++) text += ` ${scores[i].toFixed(1)}`
    drawOutlinedText(ctx, text, 16, this.trackBottom + 8, 'white', 4)
  }
}

// ---------------------------------------------------------------- helpers

/** 1 on the beat, falling to 0 before the next one. */
function beatPulse(beat: number): number {
  const phase = beat - Math.floor(beat)
  return (1 - phase) * (1 - phase) * (1 - phase)
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, Math.max(0, w), h, Math.min(r, Math.abs(w) / 2, h / 2))
}

/** Night-time dance stage: purple to pink sky, light beams and a tiled disco floor. */
function paintStage(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#2E1F7A')
  sky.addColorStop(0.55, '#7B3FB8')
  sky.addColorStop(1, '#E2569E')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)

  // Light beams from the top
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)'
  for (let i = 0; i < 7; i++) {
    const x = w * (0.08 + i * 0.14)
    ctx.beginPath()
    ctx.moveTo(x - w * 0.015, 0)
    ctx.lineTo(x + w * 0.015, 0)
    ctx.lineTo(x + w * 0.09 * (i - 3) * 0.6 + w * 0.06, h)
    ctx.lineTo(x + w * 0.09 * (i - 3) * 0.6 - w * 0.06, h)
    ctx.fill()
  }

  // Twinkles
  let seed = 3
  const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  for (let i = 0; i < 60; i++) {
    const r = 1 + rand() * 2
    ctx.beginPath()
    ctx.arc(rand() * w, rand() * h * 0.7, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // Disco floor in perspective
  const horizon = h * 0.74
  const rows = 5
  const cols = 14
  const vanishX = w / 2
  for (let r = 0; r < rows; r++) {
    const t0 = Math.pow(r / rows, 1.6)
    const t1 = Math.pow((r + 1) / rows, 1.6)
    const y0 = horizon + (h - horizon) * t0
    const y1 = horizon + (h - horizon) * t1
    const spread0 = 0.7 + t0 * 0.9
    const spread1 = 0.7 + t1 * 0.9
    for (let c = 0; c < cols; c++) {
      const u0 = (c / cols - 0.5) * w
      const u1 = ((c + 1) / cols - 0.5) * w
      ctx.fillStyle = PARTY[(r * 3 + c) % PARTY.length]
      ctx.globalAlpha = 0.22 + ((r + c) % 2) * 0.16
      ctx.beginPath()
      ctx.moveTo(vanishX + u0 * spread0, y0)
      ctx.lineTo(vanishX + u1 * spread0, y0)
      ctx.lineTo(vanishX + u1 * spread1, y1)
      ctx.lineTo(vanishX + u0 * spread1, y1)
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.fillRect(0, horizon - 2, w, 3)
}

/** A move card: colored tile, stick figure in the pose, name underneath. */
function makeCard(pose: DancePose, size: number, dpr: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.round(size * dpr)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  const pad = size * 0.04
  const r = size * 0.18

  const fill = ctx.createLinearGradient(0, 0, 0, size)
  fill.addColorStop(0, lighten(pose.color))
  fill.addColorStop(1, pose.color)
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(pad, pad, size - pad * 2, size - pad * 2, r)
  ctx.fill()
  ctx.lineWidth = size * 0.045
  ctx.strokeStyle = INK
  ctx.stroke()
  ctx.lineWidth = size * 0.025
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
  ctx.beginPath()
  ctx.roundRect(pad * 2.6, pad * 2.6, size - pad * 5.2, size - pad * 5.2, r * 0.75)
  ctx.stroke()

  // Fit the figure into the upper part of the card
  const joints = new Float32Array(JOINT_COUNT * 2)
  const boxTop = size * 0.12
  const boxBottom = size * 0.7
  const figure = (boxBottom - boxTop) / 1.15
  layoutFigure(joints, pose.angles, figure, size / 2, boxBottom)
  let minX = Infinity, maxX = -Infinity, minY = Infinity
  for (let j = 0; j < JOINT_COUNT; j++) {
    minX = Math.min(minX, joints[j * 2])
    maxX = Math.max(maxX, joints[j * 2])
    minY = Math.min(minY, joints[j * 2 + 1])
  }
  minY = Math.min(minY, joints[HEAD * 2 + 1] - figure * 0.1)
  const fit = Math.min(1, (size * 0.8) / (maxX - minX + figure * 0.1), (boxBottom - boxTop) / (boxBottom - minY))
  const final = figure * fit
  layoutFigure(joints, pose.angles, final, size / 2, boxBottom)
  minX = Infinity
  maxX = -Infinity
  for (let j = 0; j < JOINT_COUNT; j++) {
    minX = Math.min(minX, joints[j * 2])
    maxX = Math.max(maxX, joints[j * 2])
  }
  const shift = size / 2 - (minX + maxX) / 2
  for (let j = 0; j < JOINT_COUNT; j++) joints[j * 2] += shift
  drawStickFigure(ctx, joints, final)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let font = size * 0.15
  ctx.font = `800 ${font}px ${FONT_FAMILY}`
  const maxWidth = size * 0.82
  const label = t(pose.label)
  const width = ctx.measureText(label).width
  if (width > maxWidth) {
    font *= maxWidth / width
    ctx.font = `800 ${font}px ${FONT_FAMILY}`
  }
  drawOutlinedText(ctx, label, size / 2, size * 0.83, 'white', size * 0.045)
  return canvas
}

/** Sets a bold font of `size` px, smaller when `text` would be wider than `maxWidth`. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, size: number, maxWidth: number): void {
  ctx.font = `800 ${size}px ${FONT_FAMILY}`
  const width = ctx.measureText(text).width
  if (width > maxWidth) ctx.font = `800 ${Math.floor(size * maxWidth / width)}px ${FONT_FAMILY}`
}

/** The color mixed halfway to white, for the card gradient. */
function lighten(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * 0.45)
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`
}
