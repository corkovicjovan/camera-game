import type { AudioManager } from '../../audio/AudioManager'

/** Bubble pop: a wet plop that climbs with the combo. */
export function playPop(audio: AudioManager, combo: number): void {
  const step = Math.min(combo, 12)
  audio.noise(0.05, 0.35, 6000)
  audio.tone(700 + step * 40, { duration: 0.09, type: 'sine', volume: 0.22, slideTo: 1500 + step * 80 })
  audio.tone(1200 + step * 60, { duration: 0.12, type: 'triangle', volume: 0.1, delay: 0.05 })
}

/** A wrong part touched the bubble: a soft boing, not a buzzer. */
export function playBoing(audio: AudioManager): void {
  audio.tone(260, { duration: 0.22, type: 'sine', volume: 0.16, slideTo: 420 })
  audio.tone(420, { duration: 0.16, type: 'sine', volume: 0.08, slideTo: 300, delay: 0.12 })
}

/** A bubble waited too long and floats away with a small fizz. */
export function playFizz(audio: AudioManager): void {
  audio.noise(0.18, 0.06, 3000)
  audio.tone(520, { duration: 0.2, type: 'sine', volume: 0.06, slideTo: 260 })
}

/** A new part is called: two quick notes. */
export function playCall(audio: AudioManager): void {
  audio.tone(784, { duration: 0.08, type: 'triangle', volume: 0.12 })
  audio.tone(1047, { duration: 0.12, type: 'triangle', volume: 0.12, delay: 0.08 })
}

/** Combo milestone. */
export function playCombo(audio: AudioManager): void {
  ;[1047, 1319, 1568, 2093].forEach((n, i) => audio.tone(n, { duration: 0.14, type: 'triangle', volume: 0.12, delay: i * 0.06 }))
}

export function playTick(audio: AudioManager, secondsLeft: number): void {
  audio.tone(secondsLeft <= 2 ? 1320 : 990, { duration: 0.06, type: 'square', volume: 0.07 })
}
