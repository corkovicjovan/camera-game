import type { AudioManager } from '../../audio/AudioManager'

/** Player 2 sounds a little higher, so each kid hears their own steps. */
const PITCH = [1, 1.19]

export function playStep(audio: AudioManager, player: 0 | 1, speed: number): void {
  const p = PITCH[player]
  audio.noise(0.04, 0.06, 900)
  audio.tone((160 + speed * 25) * p, { duration: 0.05, type: 'triangle', volume: 0.07 })
}

export function playJump(audio: AudioManager, player: 0 | 1): void {
  const p = PITCH[player]
  audio.tone(380 * p, { duration: 0.22, type: 'sine', volume: 0.16, slideTo: 980 * p })
  audio.noise(0.15, 0.06, 3500)
}

export function playClear(audio: AudioManager, player: 0 | 1): void {
  const p = PITCH[player]
  audio.tone(1047 * p, { duration: 0.1, type: 'triangle', volume: 0.14 })
  audio.tone(1568 * p, { duration: 0.16, type: 'triangle', volume: 0.14, delay: 0.07 })
}

export function playTrip(audio: AudioManager): void {
  audio.noise(0.18, 0.4, 1200)
  audio.tone(300, { duration: 0.25, type: 'square', volume: 0.07, slideTo: 110 })
  audio.tone(240, { duration: 0.2, type: 'sine', volume: 0.14, slideTo: 420, delay: 0.18 })
}

/** Fanfare and a crowd cheer; the first place gets the bigger one. */
export function playFinish(audio: AudioManager, place: number): void {
  const notes = place === 1 ? [523, 659, 784, 1047, 784, 1047] : [392, 523, 659]
  notes.forEach((n, i) => audio.tone(n, { duration: i === notes.length - 1 ? 0.45 : 0.13, type: 'square', volume: 0.09, delay: i * 0.1 }))
  const cheer = place === 1 ? 6 : 3
  for (let i = 0; i < cheer; i++) audio.noise(0.5, 0.11, 2200 + i * 300, i * 0.16)
}

export function playPhoto(audio: AudioManager): void {
  audio.noise(0.05, 0.35, 9000)
  audio.tone(2400, { duration: 0.05, type: 'square', volume: 0.06, delay: 0.03 })
  audio.noise(0.25, 0.08, 6000, 0.06)
}
