import type { Voice } from '../audio/Voice'
import {
  bodyShape, CAL_STEPS, matchProfile, newProfile, sessionProfiles, stepMeter,
  type BodyProfile, type CalStep, type StepMeter
} from '../pose/calibration'
import type { TrackedPerson } from '../pose/PoseDetector'
import { PLAYER_COLORS } from '../renderer/playerMarks'
import { settings } from './settings'
import { t, type ShellKey } from '../i18n'

/** Body shape is averaged this long before a player is matched to a saved profile. */
const LOOK_MS = 400
/** "Welcome back!" shows this long; its "New player" button measures again. */
const WELCOME_MS = 2200
/** Pause after a step, and after the last one, before the next. */
const STEP_DONE_MS = 800
/** A step that nobody gets right in this time is skipped: the defaults stay. */
const GIVE_UP_MS = 20000
/** The voice says the step again this often while it is not done. */
const PROMPT_REPEAT_MS = 8000

/** `title` shows on the card (a key of src/i18n/en.ts); the voice says `say` in English. */
const STEP_TEXT: Record<CalStep, { title: ShellKey; say: string }> = {
  tpose: { title: 'calib.tpose', say: 'Stand tall and hold your arms out like a T.' },
  reach: { title: 'calib.reach', say: 'Now reach up high, to the sky!' },
  swing: { title: 'calib.swing', say: 'Swing one arm forward and back, like you roll a ball.' }
}
/** "I play sitting down" (game/seated): the T-pose from a chair. */
const SEATED_TPOSE = 'Sit tall and hold your arms out like a T.'

/** The voice line of a step, for a seated kid too. */
function stepSay(step: CalStep): string {
  return step === 'tpose' && settings.get().seated ? SEATED_TPOSE : STEP_TEXT[step].say
}

type State = 'look' | 'welcome' | 'step' | 'between' | 'done'

/** One player in the calibration, by player number (pose/players). */
interface Seat {
  profile: BodyProfile | null
  /** The profile was measured in an earlier game. */
  known: boolean
  shape: [number, number]
  samples: number
  meter: StepMeter | null
  progress: number
}

/**
 * The calibration before the first round of a game that reads body sizes: T-pose, reach up,
 * arm swing (only the steps the game needs). Each step waits until the player does it once
 * and holds it. A player seen before in this session is known by body shape and skips the
 * steps already measured. The voice says each step for kids who cannot read yet; Skip uses
 * average sizes.
 */
export class CalibrationWizard {
  private state: State = 'look'
  private stateAt = -1
  private step: CalStep | null = null
  private seats: Seat[]
  private seen = false
  private readonly el: HTMLDivElement
  private readonly figure: HTMLDivElement
  private readonly title: HTMLParagraphElement
  private readonly bars: HTMLDivElement
  private readonly count: HTMLParagraphElement
  private readonly newButton: HTMLButtonElement

  constructor(
    root: HTMLElement,
    private readonly voice: Voice,
    private readonly steps: readonly CalStep[],
    players: number,
    private readonly onDone: (bodies: (BodyProfile | null)[]) => void
  ) {
    this.seats = Array.from({ length: players }, () => ({
      profile: null, known: false, shape: [0, 0], samples: 0, meter: null, progress: 0
    }))
    this.el = document.createElement('div')
    this.el.className = 'calib'
    this.el.innerHTML = `
      <div class="calib-card">
        <div class="calib-figure"></div>
        <p class="calib-title"></p>
        <div class="calib-bars"></div>
        <p class="calib-count"></p>
        <button class="game-over-button calib-new hidden">${t('calib.newPlayer')}</button>
      </div>
      <button class="corner-button calib-skip">${t('calib.skip')}</button>
    `
    root.appendChild(this.el)
    this.figure = this.el.querySelector('.calib-figure')!
    this.title = this.el.querySelector('.calib-title')!
    this.bars = this.el.querySelector('.calib-bars')!
    this.count = this.el.querySelector('.calib-count')!
    this.newButton = this.el.querySelector('.calib-new')!
    this.newButton.addEventListener('click', () => this.measureAgain())
    this.el.querySelector('.calib-skip')!.addEventListener('click', () => {
      this.state = 'done'
      this.voice.stop()
      this.finish(this.seats.map(s => (s.known ? s.profile : null)))
    })
    this.show('look', t(settings.get().seated ? 'calib.look.seated' : 'calib.look'))
  }

  stop(): void {
    this.el.remove()
  }

  /** One pose frame: the players by number, null while out of view. */
  update(people: readonly (TrackedPerson | null)[], aspect: number, now: number): void {
    this.seen = this.seats.every((_, i) => people[i])
    if (this.stateAt < 0) this.stateAt = now
    if (this.state === 'look') {
      if (!this.seen) {
        for (const seat of this.seats) seat.samples = 0
        this.stateAt = now
        return
      }
      this.seats.forEach((seat, i) => {
        const [torso, head] = bodyShape(people[i]!.landmarks, aspect)
        seat.samples++
        seat.shape[0] += (torso - seat.shape[0]) / seat.samples
        seat.shape[1] += (head - seat.shape[1]) / seat.samples
      })
      if (now - this.stateAt >= LOOK_MS) this.match(now)
      return
    }
    if (this.state !== 'step') return
    let done = true
    this.seats.forEach((seat, i) => {
      if (!seat.meter) return
      // A player out of view starts the step over when they come back
      if (!this.seen) {
        seat.meter = stepMeter(this.step!)
        seat.progress = 0
      } else {
        seat.progress = seat.meter.update(people[i]!.landmarks, aspect, now)
      }
      if (seat.progress < 1) done = false
    })
    this.drawBars()
    if (done && this.seen) this.endStep(true, now)
  }

  /** Display rate: timers, prompts and the "step into view" text. */
  tick(now: number): void {
    if (this.stateAt < 0) return
    const age = now - this.stateAt
    switch (this.state) {
      case 'welcome':
        if (age > WELCOME_MS) this.finish(this.seats.map(s => s.profile))
        break
      case 'step':
        if (age > GIVE_UP_MS) {
          this.endStep(false, now)
          break
        }
        this.title.textContent = this.seen ? t(STEP_TEXT[this.step!].title) : t(settings.get().seated ? 'calib.moveBack' : 'calib.stepBack')
        if (this.seen) void this.voice.say(stepSay(this.step!), { repeatAfter: PROMPT_REPEAT_MS })
        break
      case 'between':
        if (age > STEP_DONE_MS) this.nextStep(now)
        break
      case 'done':
        if (age > STEP_DONE_MS) this.finish(this.seats.map(s => s.profile))
        break
    }
  }

  private match(now: number): void {
    const taken = new Set<BodyProfile>()
    for (const seat of this.seats) {
      seat.profile = matchProfile(seat.shape, sessionProfiles, taken)
      seat.known = seat.profile !== null
      if (seat.profile) taken.add(seat.profile)
    }
    if (this.seats.every(s => s.known && this.needs(s).length === 0)) {
      this.set('welcome', now)
      this.show('welcome', this.seats.length > 1 ? t('welcome.both') : t('welcome.one'))
      this.newButton.classList.remove('hidden')
      void this.voice.say('Welcome back!', { interrupt: true })
      return
    }
    this.nextStep(now)
  }

  /** "New player" on the welcome card: forget the match and measure everyone. */
  private measureAgain(): void {
    if (this.state !== 'welcome') return
    for (const seat of this.seats) {
      seat.profile = null
      seat.known = false
    }
    this.newButton.classList.add('hidden')
    this.nextStep(performance.now())
  }

  private needs(seat: Seat): CalStep[] {
    return this.steps.filter(step => !seat.profile?.steps.includes(step))
  }

  private nextStep(now: number): void {
    this.step = CAL_STEPS.find(step => this.steps.includes(step) && this.seats.some(s => this.needs(s).includes(step))) ?? null
    if (!this.step) {
      this.finishMeasured(now)
      return
    }
    for (const seat of this.seats) {
      seat.meter = this.needs(seat).includes(this.step) ? stepMeter(this.step) : null
      seat.progress = 0
    }
    this.set('step', now)
    const index = this.steps.indexOf(this.step)
    this.show(this.step, t(STEP_TEXT[this.step].title), t('calib.step', { n: index + 1, total: this.steps.length }))
    this.drawBars()
    void this.voice.say(stepSay(this.step), { interrupt: true })
  }

  /** The step is done for everyone (or given up): keep what was measured. */
  private endStep(measured: boolean, now: number): void {
    const step = this.step!
    for (const seat of this.seats) {
      if (!seat.meter) continue
      seat.profile ??= { ...newProfile(), torso: seat.shape[0], head: seat.shape[1] }
      if (measured || seat.progress >= 1) seat.meter.apply(seat.profile)
      seat.profile.steps.push(step)
      seat.meter = null
    }
    this.set('between', now)
    this.title.textContent = t('calib.great')
    void this.voice.say('Great!', { interrupt: true })
  }

  private finishMeasured(now: number): void {
    for (const seat of this.seats) {
      if (seat.profile && !seat.known) sessionProfiles.push(seat.profile)
    }
    this.set('done', now)
    this.show('done', t('calib.allSet'))
    void this.voice.say('All set!')
  }

  private finish(bodies: (BodyProfile | null)[]): void {
    this.stop()
    this.state = 'done'
    this.stateAt = Infinity
    this.onDone(bodies)
  }

  private set(state: State, now: number): void {
    this.state = state
    this.stateAt = now
  }

  private show(figure: CalStep | 'look' | 'welcome' | 'done', title: string, count = ''): void {
    this.figure.innerHTML = FIGURES[figure]
    this.title.textContent = title
    this.count.textContent = count
    this.bars.innerHTML = ''
    if (figure !== 'welcome') this.newButton.classList.add('hidden')
  }

  /** One bar per player who does this step, filling while the move is held. */
  private drawBars(): void {
    const active = this.seats.filter(s => s.meter)
    if (this.bars.childElementCount !== active.length) {
      this.bars.innerHTML = active.map(() => '<div class="calib-bar"><i></i></div>').join('')
    }
    let k = 0
    this.seats.forEach((seat, i) => {
      if (!seat.meter) return
      const fill = this.bars.children[k++].firstElementChild as HTMLElement
      fill.style.width = `${Math.round(seat.progress * 100)}%`
      fill.style.background = this.seats.length > 1 ? PLAYER_COLORS[i % PLAYER_COLORS.length] : ''
    })
  }
}

// Stick figures for each step, drawn like the simulator players: what to do, without words.
const HEAD = '<circle cx="60" cy="22" r="11" fill="#F5C9A0"/>'
const BODY = '<path d="M60 34 V74 M60 74 L46 108 M60 74 L74 108"/>'
const figure = (arms: string, extra = ''): string =>
  `<svg viewBox="0 0 120 120" aria-hidden="true"><g stroke="currentColor" stroke-width="8" stroke-linecap="round" fill="none">${BODY}${arms}</g>${extra}${HEAD}</svg>`
const ARROW = 'stroke="#FFD23F" stroke-width="5" stroke-linecap="round" fill="none"'
const FIGURES: Record<CalStep | 'look' | 'welcome' | 'done', string> = {
  look: figure('<path d="M60 42 L46 78 M60 42 L74 78"/>'),
  tpose: figure('<path d="M12 42 H108"/>'),
  reach: figure('<path d="M60 42 L44 2 M60 42 L76 2"/>'),
  // Seen from the side: the arm swings back and forward, the ball comes toward the camera
  swing: figure(
    '<path d="M60 42 L84 76" opacity="0.35"/><path d="M60 42 L36 76"/>',
    `<path d="M28 92 Q60 116 92 92" ${ARROW}/><path d="M92 92 l-10 1 M92 92 l-3 -10" ${ARROW}/><circle cx="32" cy="82" r="9" fill="#FF5D8F"/>`
  ),
  welcome: figure('<path d="M60 42 L36 8 M60 42 L84 8"/>'),
  done: figure('<path d="M60 42 L36 8 M60 42 L84 8"/>')
}
