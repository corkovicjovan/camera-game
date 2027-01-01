import { playClock } from '../../game/playClock'
import type { AudioManager } from '../../audio/AudioManager'

/** Sounds of Super Slice, built from the shared synth notes and noise bursts. */
export class SliceSounds {
  private lastSlice = 0

  constructor(private readonly audio: AudioManager) {}

  /** Blade cuts a fruit: a sharp swish and a wet squish. `pitch` rises in a combo. */
  slice(pitch: number): void {
    const now = playClock.now()
    // Many cuts in one frame should not stack into one loud burst
    const quiet = now - this.lastSlice < 40 ? 0.5 : 1
    this.lastSlice = now
    this.audio.noise(0.09, 0.22 * quiet, 5500)
    this.audio.noise(0.16, 0.18 * quiet, 900, 0.025)
    this.audio.tone(700 * pitch, { duration: 0.09, type: 'triangle', volume: 0.08 * quiet, slideTo: 260 * pitch })
  }

  /** Hand starts a fast swipe. */
  swish(): void {
    this.audio.noise(0.14, 0.05, 2600)
  }

  /** Fruit tossed up from the bottom. */
  toss(): void {
    this.audio.tone(200, { duration: 0.1, type: 'sine', volume: 0.06, slideTo: 340 })
  }

  combo(count: number): void {
    const notes = [523, 659, 784, 1047, 1319]
    const n = Math.min(count, notes.length)
    for (let i = 0; i < n; i++) {
      this.audio.tone(notes[i], { duration: 0.16, type: 'triangle', volume: 0.14, delay: i * 0.06 })
    }
  }

  bomb(): void {
    this.audio.noise(0.6, 0.45, 700)
    this.audio.noise(0.25, 0.25, 3000)
    this.audio.tone(140, { duration: 0.5, type: 'sawtooth', volume: 0.12, slideTo: 40 })
  }

  /** A fruit fell down and cost a life. */
  drop(): void {
    this.audio.tone(330, { duration: 0.25, type: 'square', volume: 0.07, slideTo: 160 })
  }

  power(): void {
    const notes = [392, 523, 659, 784, 1047]
    notes.forEach((freq, i) => this.audio.tone(freq, { duration: 0.14, type: 'sine', volume: 0.16, delay: i * 0.05 }))
  }

  /** Slow motion starts: a long falling whoosh. */
  slowmo(): void {
    this.power()
    this.audio.tone(600, { duration: 0.8, type: 'sine', volume: 0.1, slideTo: 150, delay: 0.25 })
  }

  /** The free start is over: dropping fruit costs a life from now on. */
  warn(): void {
    this.audio.tone(660, { duration: 0.12, type: 'triangle', volume: 0.12 })
    this.audio.tone(660, { duration: 0.12, type: 'triangle', volume: 0.12, delay: 0.18 })
  }
}
