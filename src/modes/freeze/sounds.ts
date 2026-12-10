import type { AudioManager } from '../../audio/AudioManager'

/** Schedule drums this far ahead, ms; a freeze never cuts more than this off a beat. */
const LOOKAHEAD_MS = 60

/** Drums on top of the shell music, and the freeze sounds. `delay` is in seconds. */
export class FreezeSounds {
  private next = 0
  private halfBeat = 0
  private halfBeatMs = 0
  private start = 0
  private until = 0

  constructor(private readonly audio: AudioManager) {}

  /**
   * Plays the beat from `now + startDelay` (ms) until `until`, the time of the freeze, so no
   * drum is scheduled past the stop.
   */
  startDrums(now: number, tempo: number, startDelay: number, until: number): void {
    this.halfBeatMs = 30000 / tempo
    this.start = this.next = now + startDelay
    this.halfBeat = 0
    this.until = until
  }

  stopDrums(): void {
    this.until = 0
  }

  /** Call every frame: schedules the drums that start soon. */
  updateDrums(now: number): void {
    while (this.next < this.until && this.next < now + LOOKAHEAD_MS) {
      this.drum(this.halfBeat, Math.max(0, (this.next - now) / 1000))
      this.next += this.halfBeatMs
      this.halfBeat++
    }
  }

  /** Beats since the drums started (fraction = place in the beat), or -1 while they are off. */
  beat(now: number): number {
    if (now >= this.until || now < this.start) return -1
    return (now - this.start) / (this.halfBeatMs * 2)
  }

  /** Kick on every beat, a clap on beats 2 and 4, a hi-hat between the beats. */
  private drum(halfBeat: number, delay: number): void {
    if (halfBeat % 2 === 1) {
      this.audio.noise(0.04, 0.05, 9000, delay)
      return
    }
    this.audio.tone(150, { duration: 0.16, slideTo: 45, volume: 0.26, delay })
    if (halfBeat % 4 === 2) this.audio.noise(0.09, 0.08, 2600, delay)
  }

  /** Record scratch: the music stops. */
  scratch(): void {
    this.audio.tone(900, { duration: 0.28, type: 'sawtooth', volume: 0.1, slideTo: 110 })
    this.audio.noise(0.22, 0.16, 3200)
  }

  /** Soft clock tick while the players hold the freeze. */
  tick(): void {
    this.audio.tone(1250, { duration: 0.05, type: 'square', volume: 0.04 })
  }

  /** Buzzer: a player moved. */
  caught(): void {
    this.audio.tone(190, { duration: 0.35, type: 'square', volume: 0.12, slideTo: 120 })
    this.audio.tone(140, { duration: 0.35, type: 'square', volume: 0.08, delay: 0.04, slideTo: 95 })
  }

  /** Icy chime: the freeze was held. */
  held(): void {
    const notes = [1568, 2093, 2637, 3136]
    for (let i = 0; i < notes.length; i++) {
      this.audio.tone(notes[i], { duration: 0.3, type: 'triangle', volume: 0.12, delay: i * 0.06 })
    }
    this.audio.noise(0.4, 0.04, 8000, 0.05)
  }

  /** Whoosh up: the music starts again. */
  thaw(): void {
    this.audio.tone(380, { duration: 0.3, slideTo: 900, volume: 0.1 })
    this.audio.noise(0.3, 0.06, 5000)
  }
}
