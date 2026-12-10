/**
 * Voice coach: speaks short lines with the browser's own speech synthesis, for kids who
 * cannot read the hints yet. No audio files and no downloads: the voices come with the
 * system, and a voice that runs on the device is preferred.
 *
 * One line at a time. A new line waits for the line being spoken, and only the newest
 * waiting line is kept, so the coach never talks over itself or falls behind the game.
 * The coach is silent while the sound is muted, and the menu can turn it off.
 */

const STORAGE_KEY = 'camera-game-voice'
/** A line that waited longer than this is old news and is dropped. */
const STALE_MS = 2500
/**
 * Some browsers do not report the end of a line. Give up on a line after this time plus
 * LINE_MS_PER_CHAR per letter, so the queue does not stall.
 */
const LINE_MS = 1500
const LINE_MS_PER_CHAR = 100
/** A little quicker and higher than the default voice: friendlier for kids. */
const RATE = 1.05
const PITCH = 1.15

export interface SayOptions {
  /** Stops the line being spoken and drops the waiting line, for "3, 2, 1" or "Freeze!". */
  interrupt?: boolean
  /** Does not say the same line again until this many ms after it was last said. */
  repeatAfter?: number
}

interface Line {
  text: string
  at: number
  done: () => void
}

interface Speaking {
  done: () => void
  timer: number
}

export class Voice {
  private readonly synth: SpeechSynthesis | null = 'speechSynthesis' in window ? window.speechSynthesis : null
  private on = loadEnabled()
  private voice: SpeechSynthesisVoice | null = null
  private current: Speaking | null = null
  private waiting: Line | null = null
  private readonly lastSaid = new Map<string, number>()

  constructor(private readonly isMuted: () => boolean) {
    if (!this.synth) return
    this.pickVoice()
    // The voice list often loads after the page
    this.synth.addEventListener('voiceschanged', () => this.pickVoice())
  }

  /** False when the browser has no speech synthesis; the menu then hides the switch. */
  get available(): boolean {
    return this.synth !== null
  }

  get enabled(): boolean {
    return this.on
  }

  setEnabled(on: boolean): void {
    this.on = on
    try {
      localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
    } catch {
      // localStorage unavailable - the setting lasts until the page closes
    }
    if (!on) this.stop()
  }

  /**
   * Speaks one short line. The promise resolves when the line ends, or at once when it is
   * not spoken (voice off, muted, dropped, stopped), so a caller can wait for it.
   */
  say(text: string, options: SayOptions = {}): Promise<void> {
    if (!this.synth || !this.on || this.isMuted()) return Promise.resolve()
    const now = performance.now()
    if (options.repeatAfter !== undefined && now - (this.lastSaid.get(text) ?? -Infinity) < options.repeatAfter) {
      return Promise.resolve()
    }
    this.lastSaid.set(text, now)
    if (options.interrupt) this.stop()
    return new Promise((done) => {
      this.waiting?.done()
      this.waiting = { text, at: now, done }
      if (!this.current) this.next()
    })
  }

  /** Stops the line being spoken and drops the waiting line. */
  stop(): void {
    const { current, waiting } = this
    this.current = null
    this.waiting = null
    if (current) {
      clearTimeout(current.timer)
      current.done()
    }
    waiting?.done()
    this.synth?.cancel()
  }

  private next(): void {
    const line = this.waiting
    this.waiting = null
    if (!line || !this.synth) return
    if (performance.now() - line.at > STALE_MS) {
      line.done()
      this.next()
      return
    }
    const utterance = new SpeechSynthesisUtterance(line.text)
    utterance.lang = this.voice?.lang ?? 'en-US'
    if (this.voice) utterance.voice = this.voice
    utterance.rate = RATE
    utterance.pitch = PITCH
    const speaking: Speaking = { done: line.done, timer: 0 }
    const finish = (): void => {
      // A stopped line also reports its end later; by then it is not the current line
      if (this.current !== speaking) return
      clearTimeout(speaking.timer)
      this.current = null
      speaking.done()
      this.next()
    }
    utterance.onend = finish
    utterance.onerror = finish
    speaking.timer = window.setTimeout(finish, LINE_MS + line.text.length * LINE_MS_PER_CHAR)
    this.current = speaking
    this.synth.speak(utterance)
  }

  /** An English voice that runs on the device; else any English voice; else the default. */
  private pickVoice(): void {
    const english = this.synth!.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'))
    const local = english.filter((v) => v.localService)
    this.voice = local.find((v) => v.default) ?? local.find((v) => v.lang === 'en-US') ?? local[0] ?? english[0] ?? null
  }
}

function loadEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}
