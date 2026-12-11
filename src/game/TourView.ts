import type { Voice } from '../audio/Voice'
import { t } from '../i18n'
import { drawDancer, JOINT_COUNT, layoutFigure } from '../modes/dance/figure'
import { POSES, REST } from '../modes/dance/poses'
import { artUrl } from './art'
import type { HandsFree } from './HandsFree'
import { nav } from './nav'
import { markSeen, placeCard, spotlight, TourProgress, type Box, type Tour, type TourDemo } from './tour'

/** Room around the spotlighted part, in CSS pixels. */
const SPOT_PAD = 8
/** The card keeps this far from the spotlight and from the edges of the screen. */
const CARD_MARGIN = 12
/** The coach figure takes this long for one pose: from standing into the pose and back. */
const POSE_MS = 2200
/** The size of the coach figure canvas, in CSS pixels. */
const COACH_WIDTH = 120
const COACH_HEIGHT = 132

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
 */
export function openTour<K extends string>(tour: Tour<K>, host: TourHost): void {
  markSeen(tour.id)
  const view = new TourView(tour, host)
  nav.push({ name: `tour-${tour.id}`, leave: () => view.close() })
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
  private poses: readonly string[] = []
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
      if (this.progress.next()) this.showStep()
      else nav.back()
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
    this.layer.remove()
    this.host.voice.stop()
    this.host.handsFree.scope = null
    this.host.handsFree.handsUp = this.upBefore
    if (this.focusBefore instanceof HTMLElement && this.focusBefore.isConnected) this.focusBefore.focus({ preventScroll: true })
  }

  private showStep(): void {
    const step = this.tour.steps[this.progress.index]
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
    void this.host.voice.say(step.say, { interrupt: true })
  }

  private showDemo(demo: TourDemo | undefined): void {
    this.coach = null
    this.poses = []
    this.demo.replaceChildren()
    this.demo.hidden = !demo
    if (!demo) return
    if ('poses' in demo) {
      const canvas = document.createElement('canvas')
      const dpr = Math.min(devicePixelRatio || 1, 2)
      canvas.className = 'tour-coach'
      canvas.width = Math.round(COACH_WIDTH * dpr)
      canvas.height = Math.round(COACH_HEIGHT * dpr)
      this.coach = canvas.getContext('2d')
      this.coach?.scale(dpr, dpr)
      this.poses = demo.poses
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
  }

  /**
   * The coach figure of Dance Party: from standing into each pose of the step in turn and back.
   * With reduced motion it shows each pose without the moves in between.
   */
  private drawCoach(ctx: CanvasRenderingContext2D, now: number): void {
    const turn = Math.floor(now / POSE_MS)
    const pose = POSES[this.poses[turn % this.poses.length]] ?? REST
    // Into the pose, a hold in the middle of the turn, then back to standing
    const blend = this.reducedMotion ? 1 : Math.min(1, 1.6 * Math.sin((Math.PI * (now % POSE_MS)) / POSE_MS))
    for (let i = 0; i < this.angles.length; i++) this.angles[i] = REST.angles[i] + (pose.angles[i] - REST.angles[i]) * blend
    const size = COACH_HEIGHT / 1.25
    ctx.clearRect(0, 0, COACH_WIDTH, COACH_HEIGHT)
    layoutFigure(this.joints, this.angles, size, COACH_WIDTH / 2, COACH_HEIGHT - 6)
    drawDancer(ctx, this.joints, size, pose.color)
  }
}
