import type { AudioManager } from '../../audio/AudioManager'

/** Runner sound effects built from the shared synth. */
export class RunnerSounds {
  /** Coins picked up close together climb in pitch. */
  private coinStreak = 0
  private lastCoin = 0

  constructor(private readonly audio: AudioManager) {}

  coin(now: number): void {
    this.coinStreak = now - this.lastCoin < 450 ? Math.min(this.coinStreak + 1, 10) : 0
    this.lastCoin = now
    const base = 1046 * Math.pow(2, this.coinStreak / 12)
    this.audio.tone(base, { duration: 0.09, type: 'triangle', volume: 0.14 })
    this.audio.tone(base * 1.5, { duration: 0.14, type: 'triangle', volume: 0.12, delay: 0.05 })
  }

  jump(): void {
    this.audio.tone(330, { duration: 0.24, type: 'square', volume: 0.08, slideTo: 760 })
    this.audio.noise(0.18, 0.06, 2500)
  }

  roll(): void {
    this.audio.noise(0.28, 0.12, 900)
    this.audio.tone(300, { duration: 0.2, type: 'sine', volume: 0.1, slideTo: 140 })
  }

  land(): void {
    this.audio.noise(0.1, 0.16, 380)
  }

  lane(): void {
    this.audio.noise(0.12, 0.05, 3200)
  }

  bump(): void {
    this.audio.tone(170, { duration: 0.14, type: 'square', volume: 0.1, slideTo: 90 })
  }

  bark(): void {
    this.audio.tone(560, { duration: 0.09, type: 'square', volume: 0.1, slideTo: 380 })
    this.audio.tone(600, { duration: 0.1, type: 'square', volume: 0.1, slideTo: 400, delay: 0.17 })
  }

  crash(): void {
    this.audio.playCrash()
  }

  shield(): void {
    this.audio.playShieldBlock()
  }

  powerUp(): void {
    this.audio.playPowerUpCollect()
  }

  powerEnd(): void {
    this.audio.playPowerUpExpire()
  }

  /** A mission is done: a bright rising chime. */
  mission(): void {
    const notes = [784, 988, 1175, 1568]
    notes.forEach((note, i) => this.audio.tone(note, { duration: 0.16, type: 'triangle', volume: 0.13, delay: i * 0.08 }))
    this.audio.tone(2093, { duration: 0.4, type: 'sine', volume: 0.08, delay: 0.32 })
  }
}
