import type { AudioManager } from '../../audio/AudioManager'

/** A footstep on the track. */
export function playStep(audio: AudioManager): void {
  audio.noise(0.05, 0.12, 900)
}

/** The jump or throw zone starts: a whistle. */
export function playWhistle(audio: AudioManager): void {
  audio.tone(1760, { duration: 0.18, type: 'sine', volume: 0.1, slideTo: 1980 })
}

/** Take-off: a jump boing or a throw whoosh. */
export function playTakeoff(audio: AudioManager, jump: boolean): void {
  if (jump) {
    audio.tone(220, { duration: 0.3, type: 'sine', volume: 0.22, slideTo: 660 })
  } else {
    audio.noise(0.45, 0.18, 3000)
    audio.tone(500, { duration: 0.4, type: 'triangle', volume: 0.08, slideTo: 1200 })
  }
}

/** Landing in the sand or the javelin in the grass, then a cheer for a medal. */
export function playLand(audio: AudioManager, medal: number): void {
  audio.noise(0.25, 0.25, 1200)
  if (medal <= 0) return
  const notes = [523, 659, 784, 1047].slice(0, medal + 1)
  notes.forEach((n, i) => audio.tone(n, { duration: 0.25, type: 'triangle', volume: 0.14, delay: 0.25 + i * 0.12 }))
  // The crowd: a long soft roar
  audio.noise(1.2, 0.08, 1800, 0.2)
}
