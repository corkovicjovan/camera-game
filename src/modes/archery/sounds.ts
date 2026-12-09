import type { AudioManager } from '../../audio/AudioManager'

/** Sounds of Bow Hero, built from the shared synth notes and noise bursts. */
export class ArcherySounds {
  constructor(private readonly audio: AudioManager) {}

  /** The arrow clicks onto the string. */
  nock(): void {
    this.audio.tone(1400, { duration: 0.04, type: 'square', volume: 0.05 })
    this.audio.noise(0.04, 0.08, 4000)
  }

  /** The string creaks a little higher with every quarter of the draw; a ding at full draw. */
  creak(step: number): void {
    this.audio.tone(160 + step * 60, { duration: 0.12, type: 'sawtooth', volume: 0.035, slideTo: 190 + step * 60 })
    if (step >= 4) this.audio.tone(1320, { duration: 0.18, type: 'triangle', volume: 0.1 })
  }

  /** Twang and whoosh; stronger shots sound bigger. */
  release(power: number): void {
    this.audio.tone(210 + power * 80, { duration: 0.22, type: 'triangle', volume: 0.16, slideTo: 90 })
    this.audio.noise(0.08, 0.12, 5000)
    this.audio.noise(0.45, 0.06 + power * 0.06, 1800, 0.04)
  }

  /** Arrow hits the target: a straw thunk, brighter for the inner rings. */
  thunk(ring: number): void {
    this.audio.noise(0.12, 0.3, 500)
    this.audio.tone(140, { duration: 0.12, type: 'sine', volume: 0.2, slideTo: 70 })
    if (ring >= 2) {
      const notes = [523, 659, 784]
      for (let i = 0; i < ring - 1; i++) this.audio.tone(notes[i], { duration: 0.14, type: 'triangle', volume: 0.1, delay: 0.05 + i * 0.07 })
    }
  }

  bullseye(): void {
    this.thunk(0)
    const notes = [523, 659, 784, 1047, 1319]
    notes.forEach((f, i) => this.audio.tone(f, { duration: 0.22, type: 'triangle', volume: 0.15, delay: 0.05 + i * 0.08 }))
    this.audio.noise(0.9, 0.08, 2500, 0.2)
  }

  pop(gold: boolean): void {
    this.audio.noise(0.12, 0.35, 6000)
    this.audio.tone(900, { duration: 0.08, type: 'square', volume: 0.06, slideTo: 300 })
    if (gold) [784, 1047, 1319, 1568].forEach((f, i) => this.audio.tone(f, { duration: 0.18, type: 'sine', volume: 0.14, delay: 0.06 + i * 0.06 }))
  }

  apple(): void {
    this.audio.noise(0.18, 0.3, 2200)
    this.audio.noise(0.1, 0.2, 900, 0.03)
    ;[659, 880, 1175].forEach((f, i) => this.audio.tone(f, { duration: 0.2, type: 'triangle', volume: 0.13, delay: 0.08 + i * 0.08 }))
  }

  /** Hit the scarecrow instead of the apple: a silly boing. */
  oops(): void {
    this.audio.noise(0.1, 0.2, 600)
    this.audio.tone(300, { duration: 0.35, type: 'sine', volume: 0.14, slideTo: 140 })
    this.audio.tone(200, { duration: 0.3, type: 'sine', volume: 0.1, slideTo: 420, delay: 0.15 })
  }

  miss(): void {
    this.audio.noise(0.1, 0.15, 400)
  }

  /** The slow-motion camera starts. */
  slowmo(): void {
    this.audio.tone(700, { duration: 0.9, type: 'sine', volume: 0.08, slideTo: 180 })
  }

  round(): void {
    this.audio.tone(659, { duration: 0.14, type: 'triangle', volume: 0.12 })
    this.audio.tone(988, { duration: 0.2, type: 'triangle', volume: 0.12, delay: 0.12 })
  }

  over(): void {
    this.audio.tone(784, { duration: 0.2, type: 'square', volume: 0.06 })
    this.audio.tone(523, { duration: 0.35, type: 'square', volume: 0.06, delay: 0.2 })
  }
}
