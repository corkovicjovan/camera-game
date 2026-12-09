import type { AudioManager } from '../../audio/AudioManager'

/** Sounds of Robot Boxing, built from the shared synth notes and noise bursts. */
export class BoxingSounds {
  constructor(private readonly audio: AudioManager) {}

  /** A glove flies out. */
  swish(): void {
    this.audio.noise(0.1, 0.06, 3000)
  }

  /** A punch lands on soft foam. `combo` raises the pitch a little. */
  hit(combo: number): void {
    const lift = Math.min(combo, 8) * 0.06
    this.audio.noise(0.14, 0.32, 900)
    this.audio.tone(170 * (1 + lift), { duration: 0.14, type: 'sine', volume: 0.22, slideTo: 70 })
    this.audio.tone(520 * (1 + lift), { duration: 0.08, type: 'triangle', volume: 0.06, delay: 0.02 })
  }

  /** A punch bounces off the robot's glove. */
  blocked(): void {
    this.audio.tone(240, { duration: 0.12, type: 'square', volume: 0.06, slideTo: 180 })
    this.audio.noise(0.06, 0.12, 1800)
  }

  combo(count: number): void {
    const notes = [523, 659, 784, 1047, 1319]
    const n = Math.min(count, notes.length)
    for (let i = 0; i < n; i++) {
      this.audio.tone(notes[i], { duration: 0.12, type: 'triangle', volume: 0.1, delay: i * 0.05 })
    }
  }

  /** The gloves are charged for a power punch. */
  powerReady(): void {
    const notes = [392, 523, 659, 784, 1047]
    notes.forEach((freq, i) => this.audio.tone(freq, { duration: 0.14, type: 'sine', volume: 0.14, delay: i * 0.05 }))
  }

  power(): void {
    this.audio.noise(0.45, 0.45, 700)
    this.audio.tone(140, { duration: 0.45, type: 'sawtooth', volume: 0.12, slideTo: 45 })
    this.audio.tone(1047, { duration: 0.3, type: 'triangle', volume: 0.1, delay: 0.08 })
    this.audio.tone(1568, { duration: 0.3, type: 'triangle', volume: 0.08, delay: 0.14 })
  }

  /** The robot winds up a big swing. */
  windup(seconds: number): void {
    this.audio.tone(660, { duration: 0.1, type: 'square', volume: 0.07 })
    this.audio.tone(660, { duration: 0.1, type: 'square', volume: 0.07, delay: 0.16 })
    this.audio.tone(220, { duration: seconds, type: 'triangle', volume: 0.07, slideTo: 620 })
  }

  swing(): void {
    this.audio.noise(0.25, 0.14, 1400)
  }

  /** The player blocks the swing. */
  block(): void {
    this.audio.tone(880, { duration: 0.18, type: 'triangle', volume: 0.12 })
    this.audio.tone(1320, { duration: 0.22, type: 'triangle', volume: 0.08, delay: 0.04 })
    this.audio.noise(0.08, 0.2, 2500)
  }

  dodge(): void {
    this.audio.noise(0.3, 0.12, 2200)
    this.audio.tone(659, { duration: 0.12, type: 'sine', volume: 0.12, delay: 0.12 })
    this.audio.tone(988, { duration: 0.18, type: 'sine', volume: 0.12, delay: 0.2 })
  }

  /** The swing lands: a soft cartoon boing. */
  bonk(): void {
    this.audio.noise(0.2, 0.3, 600)
    this.audio.tone(420, { duration: 0.4, type: 'sine', volume: 0.18, slideTo: 110 })
  }

  /** Boxing bell, `times` rings. */
  bell(times: number): void {
    for (let i = 0; i < times; i++) {
      this.audio.tone(1250, { duration: 0.6, type: 'sine', volume: 0.14, delay: i * 0.22 })
      this.audio.tone(2510, { duration: 0.4, type: 'sine', volume: 0.05, delay: i * 0.22 })
    }
  }

  ko(): void {
    this.bell(3)
    const notes = [523, 659, 784, 1047]
    notes.forEach((freq, i) => this.audio.tone(freq, { duration: 0.2, type: 'triangle', volume: 0.14, delay: 0.7 + i * 0.1 }))
  }

  /** A new robot bounces in on its spring. */
  enter(): void {
    this.audio.tone(200, { duration: 0.35, type: 'sawtooth', volume: 0.05, slideTo: 500 })
    this.audio.tone(300, { duration: 0.25, type: 'sine', volume: 0.1, slideTo: 600, delay: 0.35 })
  }
}
