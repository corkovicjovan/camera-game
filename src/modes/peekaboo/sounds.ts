import type { AudioManager } from '../../audio/AudioManager'

/** The sounds of Peekaboo, made in code. */
export class PeekabooSounds {
  constructor(private readonly audio: AudioManager) {}

  /** The kid hides: a soft falling "whoo", the chick wonders where they went. */
  lost(): void {
    this.audio.tone(660, { duration: 0.35, type: 'sine', volume: 0.1, slideTo: 330 })
    this.audio.tone(392, { duration: 0.25, type: 'triangle', volume: 0.08, slideTo: 523, delay: 0.4 })
  }

  /** Peekaboo: a springy boing, a giggle and a pop for the surprise. */
  found(): void {
    this.audio.tone(220, { duration: 0.3, type: 'sine', volume: 0.16, slideTo: 880 })
    for (let i = 0; i < 6; i++) {
      this.audio.tone(i % 2 === 0 ? 1047 : 1319, { duration: 0.07, type: 'triangle', volume: 0.08, delay: 0.3 + i * 0.08 })
    }
    this.audio.noise(0.08, 0.12, 3000, 0.82)
    ;[784, 988, 1175, 1568].forEach((n, i) => this.audio.tone(n, { duration: 0.18, type: 'sine', volume: 0.1, delay: 0.85 + i * 0.07 }))
  }
}
