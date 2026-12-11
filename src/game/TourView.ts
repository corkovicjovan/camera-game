import type { Voice } from '../audio/Voice'
import { t } from '../i18n'
import { drawDancer, JOINT_COUNT, layoutFigure } from '../modes/dance/figure'
import { POSES, REST } from '../modes/dance/poses'
import { L_FORE, L_SHIN, L_THIGH, L_UPPER, R_FORE, R_SHIN, R_THIGH, R_UPPER, TORSO } from '../pose/poseMatch'
import { artUrl } from './art'
import type { HandsFree } from './HandsFree'
import { nav } from './nav'
import { AUTO_MIN_MS, AUTO_PAUSE_MS, COACH_MOVES, markSeen, placeCard, spotlight, TourProgress, type Box, type Tour, type TourDemo } from './tour'

/** Room around the spotlighted part, in CSS pixels. */
const SPOT_PAD = 8
/** The card keeps this far from the spotlight and from the edges of the screen. */
const CARD_MARGIN = 12
/** The coach figure takes this long for one pose: from standing into the pose and back. */
const POSE_MS = 2200
/** In an auto tour a step is short, so each pose takes this long, and two fit in one step. */
const AUTO_POSE_MS = 1500
/** The size of the coach figure canvas, in CSS pixels. */
const COACH_WIDTH = 120
const COACH_HEIGHT = 132
/** Each emoji of a flip book shows this long. */
const ICON_MS = 700
const DEG = Math.PI / 180
/** Legs of a coach move without legs of its own, as in poses.ts. */
const STANDING = [8, 0, 8, 0] as const

/** A pose of the coach figure: a pose of poses.ts, else a move of COACH_MOVES, else standing. */
function coachPose(id: string): { angles: Float32Array; color: string } {
  const dance = POSES[id]
  if (dance) return dance
  const move = COACH_MOVES[id]
  if (!move) return REST
  const angles = new Float32Array(REST.angles.length)
  const { arms } = move
  const legs = move.legs ?? STANDING
  // The left side is on the left of the screen: outward is the negative screen direction
  const parts = [L_UPPER, L_FORE, R_UPPER, R_FORE, L_THIGH, L_SHIN, R_THIGH, R_SHIN]
  const degrees = [-arms[0], -arms[1], arms[2], arms[3], -legs[0], -legs[1], legs[2], legs[3]]
  for (let i = 0; i < parts.length; i++) angles[parts[i]] = degrees[i] * DEG
  angles[TORSO] = Math.PI - (move.lean ?? 0) * DEG
  return { angles, color: move.color }
}

export interface TourHost {
  /** The element that the tour layer goes into (#app). */
  readonly root: HTMLElement
  readonly voice: Voice
  /** While the tour shows, the hand cursor presses only its buttons. */
  readonly handsFree: HandsFree
}

/**
 * Opens a tour on top of the screen, as a screen of nav.ts: Skip, Done, the Back button in
 * the corner, Escape and the browser Back close it. It saves at once that the tour showed.
 * `onClose` runs after the tour closed, in any of these ways.
 */
export function openTour<K extends string>(tour: Tour<K>, host: TourHost, onClose?: () => void): void {
  markSeen(tour.id)
  const view = new TourView(tour, host)
  nav.push({
    name: `tour-${tour.id}`,
    leave: () => {
      view.close()
      onClose?.()
    }
  })
}

/**
 * The tour layer: a dark veil with a hole of light around the part that the step explains,
 * and a card with the sentence, the step count and the buttons. The card goes below or above
 * the spotlight (placeCard). The spotlight follows its part each frame, so a scroll, a turn of
 * the phone or a picture that loads late moves it too.
 */
class TourView<K extends string> {
  private readonly layer: HTMLDivElement
  private readonly spot: HTMLDivElement
  private readonly card: HTMLDivElement
  private readonly demo: HTMLDivElement
  private readonly text: HTMLParagraphElement
  private readonly count: HTMLParagraphElement
  private readonly back: HTMLButtonElement
  private readonly next: HTMLButtonElement
  private readonly progress: TourProgress
  private readonly focusBefore: Element | null = document.activeElement
  private readonly upBefore: HTMLElement | null
  private coach: CanvasRenderingContext2D | null = null
  private poses: { angles: Float32Array; color: string }[] = []
  /** The flip book of the step: its emojis, and the element that shows one at a time. */
  private icons: readonly string[] = []
  private iconBox: HTMLSpanElement | null = null
  private shownIcon = -1
  /** When the demo of the step started: its first pose or emoji shows first. */
  private demoStart = 0
  /** The timer of an auto tour that goes to the next step. */
  private autoTimer = 0
  /** Counts the steps shown; a voice line that ends after its step changed starts no timer. */
  private shownSteps = 0
  private readonly joints = new Float32Array(JOINT_COUNT * 2)
  private readonly angles = new Float32Array(REST.angles.length)
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  private frame = 0
  /** The last spotlight and card position written to the page, to write only changes. */
  private shownSpot: string | null = null
  private shownCard = ''

  constructor(private readonly tour: Tour<K>, private readonly host: TourHost) {
    this.progress = new TourProgress(tour.steps.length)
    this.layer = document.createElement('div')
    this.layer.className = 'tour'
    this.layer.classList.toggle('auto', tour.auto === true)
    this.layer.setAttribute('role', 'dialog')
    this.layer.setAttribute('aria-modal', 'true')
    this.layer.setAttribute('aria-label', t('tour.label'))
    this.layer.innerHTML = `
      <div class="tour-spot" aria-hidden="true"></div>
      <div class="tour-card">
        <p class="tour-count"></p>
        <div class="tour-demo" aria-hidden="true"></div>
        <p class="tour-text" aria-live="polite"></p>
        <div class="tour-buttons">
          <button class="tour-button tour-skip" data-dwell>${t('tour.skip')}</button>
          <span class="tour-gap"></span>
          <button class="tour-button tour-back" data-dwell><span aria-hidden="true">←</span> ${t('tour.back')}</button>
          <button class="tour-button tour-next" data-dwell></button>
        </div>
      </div>
    `
    const part = <T extends HTMLElement>(selector: string): T => this.layer.querySelector<T>(selector)!
    this.spot = part('.tour-spot')
    this.card = part('.tour-card')
    this.demo = part('.tour-demo')
    this.text = part('.tour-text')
    this.count = part('.tour-count')
    this.back = part('.tour-back')
    this.next = part('.tour-next')
    // A tap is a user gesture: the voice may start from here on (iOS)
    part('.tour-skip').addEventListener('click', () => nav.back())
    this.back.addEventListener('click', () => {
      host.voice.unlock()
      this.progress.back()
      this.showStep()
    })
    this.next.addEventListener('click', () => {
      host.voice.unlock()
      this.goNext()
    })
    host.root.appendChild(this.layer)
    this.upBefore = host.handsFree.handsUp
    host.handsFree.handsUp = null
    host.handsFree.scope = this.layer
    this.showStep()
    this.frame = requestAnimationFrame(this.tick)
  }

  /** Removes the layer and gives the hand cursor and the focus back. */
  close(): void {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.autoTimer)
    this.shownSteps++
    this.layer.remove()
    this.host.voice.stop()
    this.host.handsFree.scope = null
    this.host.handsFree.handsUp = this.upBefore
    if (this.focusBefore instanceof HTMLElement && this.focusBefore.isConnected) this.focusBefore.focus({ preventScroll: true })
  }

  /** The next step; after the last one the tour closes. */
  private goNext(): void {
    if (this.progress.next()) this.showStep()
    else nav.back()
  }

  private showStep(): void {
    const step = this.tour.steps[this.progress.index]
    clearTimeout(this.autoTimer)
    const shown = ++this.shownSteps
    const start = performance.now()
    this.count.textContent = t('tour.count', { n: this.progress.index + 1, total: this.progress.count })
    this.text.textContent = this.tour.t(step.text)
    // The first step has no Back: hidden, but it keeps its place, so Next does not move
    this.back.disabled = this.progress.first
    this.back.toggleAttribute('data-dwell', !this.progress.first)
    this.next.innerHTML = this.progress.last ? t('tour.done') : `${t('tour.next')} <span aria-hidden="true">→</span>`
    this.showDemo(step.demo)
    // The part can be out of view: in a row that scrolls sideways, or below the fold
    if (step.target) {
      const shown = [...document.querySelectorAll(step.target)].find((el) => el.getClientRects().length > 0)
      shown?.scrollIntoView({ block: 'center', inline: 'nearest' })
    }
    this.next.focus({ preventScroll: true })
    const said = this.host.voice.say(step.say, { interrupt: true })
    if (!this.tour.auto) return
    // The line ends (or is not spoken: muted, voice off), then the pause, at least AUTO_MIN_MS
    void said.then(() => {
      if (shown !== this.shownSteps) return
      const wait = Math.max(AUTO_PAUSE_MS, start + AUTO_MIN_MS - performance.now())
      this.autoTimer = window.setTimeout(() => this.goNext(), wait)
    })
  }

  private showDemo(demo: TourDemo | undefined): void {
    this.coach = null
    this.poses = []
    this.icons = []
    this.iconBox = null
    this.shownIcon = -1
    this.demoStart = performance.now()
    this.demo.replaceChildren()
    this.demo.hidden = !demo
    if (!demo) return
    if ('icons' in demo) {
      const icon = document.createElement('span')
      icon.className = 'tour-icon'
      // With reduced motion all emojis show at once, side by side
      if (this.reducedMotion) icon.textContent = demo.icons.join(' ')
      else {
        this.icons = demo.icons
        this.iconBox = icon
      }
      this.demo.appendChild(icon)
      return
    }
    if ('poses' in demo) {
      const canvas = document.createElement('canvas')
      const dpr = Math.min(devicePixelRatio || 1, 2)
      canvas.className = 'tour-coach'
      canvas.width = Math.round(COACH_WIDTH * dpr)
      canvas.height = Math.round(COACH_HEIGHT * dpr)
      this.coach = canvas.getContext('2d')
      this.coach?.scale(dpr, dpr)
      this.poses = demo.poses.map(coachPose)
      this.demo.appendChild(canvas)
      return
    }
    const img = document.createElement('img')
    img.className = 'tour-art'
    img.alt = ''
    img.src = artUrl(demo.art)
    // Offline before the picture was cached: the emoji
    img.addEventListener('error', () => {
      const icon = document.createElement('span')
      icon.className = 'tour-icon'
      icon.textContent = demo.icon
      img.replaceWith(icon)
    }, { once: true })
    this.demo.appendChild(img)
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick)
    const step = this.tour.steps[this.progress.index]
    const view = { width: innerWidth, height: innerHeight }
    const boxes: Box[] = step.target ? [...document.querySelectorAll(step.target)].map((el) => el.getBoundingClientRect()) : []
    const spot = spotlight(boxes, view, SPOT_PAD)
    const { left, top } = placeCard(spot, { width: this.card.offsetWidth, height: this.card.offsetHeight }, view, CARD_MARGIN)
    const spotKey = spot ? `${spot.left},${spot.top},${spot.right},${spot.bottom}` : ''
    if (spotKey !== this.shownSpot) {
      this.shownSpot = spotKey
      this.layer.classList.toggle('no-spot', !spot)
      if (spot) {
        this.spot.style.transform = `translate(${spot.left}px, ${spot.top}px)`
        this.spot.style.width = `${spot.right - spot.left}px`
        this.spot.style.height = `${spot.bottom - spot.top}px`
      }
    }
    const cardKey = `${Math.round(left)},${Math.round(top)}`
    if (cardKey !== this.shownCard) {
      this.shownCard = cardKey
      this.card.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
    }
    if (this.coach) this.drawCoach(this.coach, now)
    if (this.iconBox) {
      const index = Math.floor(Math.max(0, now - this.demoStart) / ICON_MS) % this.icons.length
      if (index !== this.shownIcon) {
        this.shownIcon = index
        this.iconBox.textContent = this.icons[index]
      }
    }
  }

  /**
   * The coach figure of Dance Party: from standing into each pose of the step in turn and back.
   * With reduced motion it shows each pose without the moves in between.
   */
  private drawCoach(ctx: CanvasRenderingContext2D, now: number): void {
    const time = Math.max(0, now - this.demoStart)
    const turn = this.tour.auto ? AUTO_POSE_MS : POSE_MS
    const pose = this.poses[Math.floor(time / turn) % this.poses.length] ?? REST
    // Into the pose, a hold in the middle of the turn, then back to standing
    const blend = this.reducedMotion ? 1 : Math.min(1, 1.6 * Math.sin((Math.PI * (time % turn)) / turn))
    for (let i = 0; i < this.angles.length; i++) this.angles[i] = REST.angles[i] + (pose.angles[i] - REST.angles[i]) * blend
    const size = COACH_HEIGHT / 1.25
    ctx.clearRect(0, 0, COACH_WIDTH, COACH_HEIGHT)
    layoutFigure(this.joints, this.angles, size, COACH_WIDTH / 2, COACH_HEIGHT - 6)
    drawDancer(ctx, this.joints, size, pose.color)
  }
}
