import type { AudioManager } from '../../audio/AudioManager'

/** The sounds of Rock Paper Scissors, made in code. */
export class RpsSounds {
  constructor(private readonly audio: AudioManager) {}

  /** A beat of the count: a soft knock, a higher one on "Shoot!". */
  beat(shoot: boolean): void {
    this.audio.tone(shoot ? 523 : 262, { duration: shoot ? 0.16 : 0.1, type: 'triangle', volume: 0.16, slideTo: shoot ? 659 : 220 })
  }

  /** A throw is in: a short pop. */
  locked(): void {
    this.audio.tone(880, { duration: 0.08, type: 'sine', volume: 0.12 })
  }

  /** The player (or a player of two) won the throw: a quick rising ding. */
  win(): void {
    this.audio.tone(1047, { duration: 0.12, type: 'sine', volume: 0.16 })
    this.audio.tone(1568, { duration: 0.22, type: 'sine', volume: 0.12, delay: 0.08 })
  }

  /** The robot won the throw: a soft falling boop, not a buzzer. */
  lose(): void {
    this.audio.tone(440, { duration: 0.22, type: 'sine', volume: 0.14, slideTo: 300 })
  }

  /** The same throw: two equal notes. */
  tie(): void {
    this.audio.tone(659, { duration: 0.1, type: 'triangle', volume: 0.12 })
    this.audio.tone(659, { duration: 0.1, type: 'triangle', volume: 0.12, delay: 0.14 })
  }
}
