import type { AudioManager } from '../../audio/AudioManager'

/** A star: a bright ding that climbs with the run of stars. */
export function playStar(audio: AudioManager, combo: number): void {
  const step = Math.min(combo, 12)
  audio.tone(880 + step * 45, { duration: 0.1, type: 'triangle', volume: 0.16, slideTo: 1320 + step * 60 })
  audio.tone(1760 + step * 60, { duration: 0.12, type: 'sine', volume: 0.07, delay: 0.05 })
}

/** A big star: a sparkly run up. */
export function playBigStar(audio: AudioManager): void {
  ;[1047, 1319, 1568, 2093, 2637].forEach((n, i) => audio.tone(n, { duration: 0.12, type: 'triangle', volume: 0.11, delay: i * 0.05 }))
}

/** A rock bumps the bird: a soft boing, not a crash. */
export function playBump(audio: AudioManager): void {
  audio.tone(220, { duration: 0.25, type: 'sine', volume: 0.2, slideTo: 440 })
  audio.tone(440, { duration: 0.18, type: 'sine', volume: 0.08, slideTo: 260, delay: 0.14 })
  audio.noise(0.08, 0.1, 1200)
}

/** A flap: a soft whoosh, a little louder for a strong flap. */
export function playFlap(audio: AudioManager, strength: number): void {
  audio.noise(0.14, 0.05 + strength * 0.07, 1400 + strength * 1200)
}

export function playTick(audio: AudioManager, secondsLeft: number): void {
  audio.tone(secondsLeft <= 2 ? 1320 : 990, { duration: 0.06, type: 'square', volume: 0.07 })
}
