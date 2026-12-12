import type { AudioManager } from '../../audio/AudioManager'

/** The sounds of Show and Find, made in code. */
export class ShowFindSounds {
  constructor(private readonly audio: AudioManager) {}

  /** A new thing to find: a soft "ding-dong". */
  ask(): void {
    this.audio.tone(784, { duration: 0.25, type: 'sine', volume: 0.1 })
    this.audio.tone(523, { duration: 0.35, type: 'sine', volume: 0.1, delay: 0.22 })
  }

  /** Found: a rising run, a pop and a sparkle. */
  found(): void {
    ;[523, 659, 784, 1047].forEach((n, i) => this.audio.tone(n, { duration: 0.16, type: 'triangle', volume: 0.12, delay: i * 0.08 }))
    this.audio.noise(0.08, 0.12, 3000, 0.34)
    for (let i = 0; i < 5; i++) this.audio.tone(1568 + i * 120, { duration: 0.08, type: 'sine', volume: 0.05, delay: 0.42 + i * 0.06 })
  }

  /** On to another thing: a gentle falling "whoop", no fail sound. */
  next(): void {
    this.audio.tone(660, { duration: 0.3, type: 'sine', volume: 0.08, slideTo: 440 })
  }
}
