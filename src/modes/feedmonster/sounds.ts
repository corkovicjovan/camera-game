import type { AudioManager } from '../../audio/AudioManager'

/** The sounds of Feed the Monster, made in code. */
export class MonsterSounds {
  constructor(private readonly audio: AudioManager) {}

  /** The mouth opens: a low, curious "ooh". */
  open(): void {
    this.audio.tone(196, { duration: 0.35, type: 'triangle', volume: 0.12, slideTo: 294 })
  }

  /** A bite: three chomps and a happy, rising "mmm". */
  eat(): void {
    for (let i = 0; i < 3; i++) {
      this.audio.noise(0.06, 0.16, 900, i * 0.18)
      this.audio.tone(140, { duration: 0.08, type: 'square', volume: 0.06, delay: i * 0.18 })
    }
    this.audio.tone(330, { duration: 0.5, type: 'sine', volume: 0.12, slideTo: 660, delay: 0.6 })
    ;[784, 988, 1175].forEach((n, i) => this.audio.tone(n, { duration: 0.14, type: 'triangle', volume: 0.08, delay: 1.1 + i * 0.08 }))
  }
}
