import type { AudioManager } from '../../audio/AudioManager'

/** The sounds of Simon Says, made in code. */
export class SimonSounds {
  constructor(private readonly audio: AudioManager) {}

  /** A new move: two bright notes, a Simon move one note higher. */
  call(simon: boolean): void {
    const top = simon ? 1319 : 1175
    this.audio.tone(988, { duration: 0.09, type: 'triangle', volume: 0.12 })
    this.audio.tone(top, { duration: 0.14, type: 'triangle', volume: 0.12, delay: 0.09 })
  }

  /** A green tick: a quick rising ding. */
  right(): void {
    this.audio.tone(1568, { duration: 0.12, type: 'sine', volume: 0.16 })
    this.audio.tone(2093, { duration: 0.2, type: 'sine', volume: 0.12, delay: 0.07 })
  }

  /** An oops: a soft falling boop, not a buzzer. */
  oops(): void {
    this.audio.tone(440, { duration: 0.22, type: 'sine', volume: 0.14, slideTo: 300 })
    this.audio.tone(330, { duration: 0.2, type: 'sine', volume: 0.08, delay: 0.12, slideTo: 250 })
  }

  /** A player is out of hearts: three falling notes. */
  out(): void {
    ;[523, 440, 349].forEach((n, i) => this.audio.tone(n, { duration: 0.18, type: 'triangle', volume: 0.12, delay: i * 0.12 }))
  }

  /** Everybody got the move: a little fanfare. */
  everyone(): void {
    ;[1047, 1319, 1568, 2093].forEach((n, i) => this.audio.tone(n, { duration: 0.14, type: 'triangle', volume: 0.12, delay: i * 0.06 }))
  }
}
