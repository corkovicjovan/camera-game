import type { AudioManager } from '../../audio/AudioManager'

/** Dance beat on top of the shell music, and the hit sounds. `delay` is in seconds. */
export class DanceSounds {
  constructor(private readonly audio: AudioManager) {}

  /** Soft kick on every beat, a clap on beats 2 and 4, a hi-hat between the beats. */
  drum(halfBeat: number, delay: number): void {
    if (halfBeat % 2 === 1) {
      this.audio.noise(0.04, 0.04, 9000, delay)
      return
    }
    this.audio.tone(140, { duration: 0.16, slideTo: 45, volume: 0.22, delay })
    if (halfBeat % 4 === 2) this.audio.noise(0.09, 0.07, 2600, delay)
  }

  perfect(): void {
    const notes = [784, 988, 1175, 1568]
    for (let i = 0; i < notes.length; i++) {
      this.audio.tone(notes[i], { duration: 0.22, type: 'triangle', volume: 0.2, delay: i * 0.05 })
    }
  }

  good(): void {
    this.audio.tone(659, { duration: 0.18, type: 'triangle', volume: 0.2 })
    this.audio.tone(880, { duration: 0.22, type: 'triangle', volume: 0.2, delay: 0.07 })
  }

  ok(): void {
    this.audio.tone(587, { duration: 0.2, type: 'triangle', volume: 0.18 })
  }

  miss(): void {
    this.audio.tone(300, { duration: 0.22, slideTo: 200, volume: 0.12 })
  }

  holdDone(): void {
    this.audio.tone(1047, { duration: 0.3, volume: 0.15 })
    this.audio.tone(1319, { duration: 0.3, volume: 0.15, delay: 0.06 })
    this.audio.noise(0.25, 0.05, 6000, 0.02)
  }
}
