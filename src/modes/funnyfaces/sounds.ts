import type { AudioManager } from '../../audio/AudioManager'

/** The sounds of Funny Faces, made in code. */
export class FunnySounds {
  constructor(private readonly audio: AudioManager) {}

  /** A new face: a short "ta-da" up. */
  ask(): void {
    ;[523, 659, 784].forEach((n, i) => this.audio.tone(n, { duration: 0.12, type: 'triangle', volume: 0.1, delay: i * 0.08 }))
  }

  /** A kid made the face: a springy boing and a sparkle. */
  made(): void {
    this.audio.tone(262, { duration: 0.25, type: 'sine', volume: 0.15, slideTo: 784 })
    ;[1047, 1319, 1568].forEach((n, i) => this.audio.tone(n, { duration: 0.1, type: 'triangle', volume: 0.08, delay: 0.2 + i * 0.06 }))
  }

  /** The face passes: a soft "boop", no fail sound. */
  skip(): void {
    this.audio.tone(440, { duration: 0.2, type: 'sine', volume: 0.08, slideTo: 330 })
  }
}
