import type { AudioManager } from '../../audio/AudioManager'

/** Player 2 sounds a little higher, so each kid hears their own turn. */
const PITCH = [1, 1.19]

/** A whoosh and a rising call: a new leader. */
export function playTurn(audio: AudioManager, leader: 0 | 1): void {
  const p = PITCH[leader]
  audio.noise(0.3, 0.12, 2400)
  audio.tone(392 * p, { duration: 0.14, type: 'triangle', volume: 0.16, delay: 0.05 })
  audio.tone(523 * p, { duration: 0.14, type: 'triangle', volume: 0.16, delay: 0.17 })
  audio.tone(784 * p, { duration: 0.24, type: 'triangle', volume: 0.16, delay: 0.29 })
}

export function playBeat(audio: AudioManager, count: number): void {
  audio.tone(count === 1 ? 880 : 660, { duration: 0.12, type: 'square', volume: 0.08 })
}

/** Camera shutter: a click, a short noise and a bright flash tone. */
export function playFreeze(audio: AudioManager): void {
  audio.noise(0.05, 0.5, 7000)
  audio.tone(2400, { duration: 0.04, type: 'square', volume: 0.06 })
  audio.noise(0.08, 0.3, 4000, 0.07)
  audio.tone(1568, { duration: 0.35, type: 'sine', volume: 0.12, slideTo: 2093, delay: 0.1 })
}

export function playBold(audio: AudioManager, leader: 0 | 1): void {
  const p = PITCH[leader]
  ;[1319, 1568, 2093].forEach((n, i) => audio.tone(n * p, { duration: 0.14, type: 'sine', volume: 0.1, delay: 0.3 + i * 0.06 }))
}

export function playCopyStart(audio: AudioManager, copier: 0 | 1): void {
  const p = PITCH[copier]
  audio.tone(523 * p, { duration: 0.12, type: 'triangle', volume: 0.14 })
  audio.tone(659 * p, { duration: 0.18, type: 'triangle', volume: 0.14, delay: 0.1 })
}

/** The copier hits a great match for the first time. */
export function playMatched(audio: AudioManager): void {
  audio.tone(1047, { duration: 0.2, type: 'sine', volume: 0.12, slideTo: 1568 })
}

export function playGreat(audio: AudioManager): void {
  const notes = [523, 659, 784, 1047, 1319]
  notes.forEach((n, i) => audio.tone(n, { duration: 0.2, type: 'triangle', volume: 0.16, delay: i * 0.07 }))
  audio.noise(0.25, 0.08, 9000, 0.3)
}

export function playGood(audio: AudioManager): void {
  audio.tone(659, { duration: 0.15, type: 'triangle', volume: 0.16 })
  audio.tone(988, { duration: 0.25, type: 'triangle', volume: 0.16, delay: 0.12 })
}

/** Soft and friendly: nothing went wrong, it was just a try. */
export function playTry(audio: AudioManager): void {
  audio.tone(523, { duration: 0.18, type: 'sine', volume: 0.13 })
  audio.tone(440, { duration: 0.26, type: 'sine', volume: 0.13, delay: 0.14 })
}
