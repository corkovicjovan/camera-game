import type { AudioManager } from '../../audio/AudioManager'

/** Sounds of Puppet Show, built from the shared synth notes and noise bursts. */
export class PuppetSounds {
  constructor(private readonly audio: AudioManager) {}

  /** A puppet talks: two or three quick syllables around its own pitch. */
  babble(pitch: number): void {
    const syllables = 2 + Math.floor(Math.random() * 2)
    for (let i = 0; i < syllables; i++) {
      const f = pitch * (0.85 + Math.random() * 0.5)
      this.audio.tone(f, { duration: 0.08, type: 'square', volume: 0.045, slideTo: f * (Math.random() < 0.5 ? 1.35 : 0.75), delay: i * 0.09 })
      this.audio.tone(f * 2, { duration: 0.06, type: 'sine', volume: 0.03, delay: i * 0.09 })
    }
  }

  /** The jaws snap shut. */
  chomp(): void {
    this.audio.noise(0.05, 0.16, 1600)
    this.audio.tone(260, { duration: 0.07, type: 'triangle', volume: 0.1, slideTo: 140 })
  }

  /** A snack is eaten; `step` rises with the combo. */
  yum(pitch: number, step: number): void {
    this.audio.noise(0.08, 0.12, 2600)
    const base = pitch * 1.5 * Math.pow(1.06, Math.min(step, 12))
    this.audio.tone(base, { duration: 0.1, type: 'triangle', volume: 0.12, slideTo: base * 1.5 })
    this.audio.tone(base * 1.5, { duration: 0.12, type: 'sine', volume: 0.1, delay: 0.08 })
  }

  gold(): void {
    const notes = [784, 988, 1175, 1568, 1976]
    notes.forEach((f, i) => this.audio.tone(f, { duration: 0.16, type: 'sine', volume: 0.12, delay: i * 0.05 }))
  }

  combo(level: number): void {
    const notes = [523, 659, 784, 1047]
    for (let i = 0; i < Math.min(level + 1, notes.length); i++) {
      this.audio.tone(notes[i], { duration: 0.15, type: 'triangle', volume: 0.12, delay: i * 0.06 })
    }
  }

  /** "Bleh!": a low wobbly raspberry. */
  yuck(): void {
    this.audio.tone(180, { duration: 0.18, type: 'sawtooth', volume: 0.08, slideTo: 120 })
    this.audio.tone(150, { duration: 0.3, type: 'sawtooth', volume: 0.07, slideTo: 70, delay: 0.16 })
    this.audio.noise(0.3, 0.08, 500, 0.05)
  }

  /** A new puppet pops up. */
  hello(pitch: number): void {
    this.audio.tone(pitch, { duration: 0.12, type: 'sine', volume: 0.12, slideTo: pitch * 2 })
    this.audio.tone(pitch * 1.5, { duration: 0.12, type: 'triangle', volume: 0.08, delay: 0.1, slideTo: pitch * 2.5 })
  }

  /** A snack is tossed up from behind the stage. */
  toss(): void {
    this.audio.tone(240, { duration: 0.12, type: 'sine', volume: 0.05, slideTo: 420 })
  }
}
