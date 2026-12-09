import type { AudioManager } from '../../audio/AudioManager'

/** Player 2 sounds a little higher, so each kid hears their own hits. */
const PITCH = [1, 1.19]

export function playHit(audio: AudioManager, player: 0 | 1, power: number): void {
  const p = PITCH[player]
  audio.noise(0.05, 0.25 + power * 0.2, 1800)
  audio.tone(260 * p, { duration: 0.18, type: 'sine', volume: 0.28, slideTo: 520 * p + power * 200 })
  audio.tone(780 * p, { duration: 0.08, type: 'triangle', volume: 0.08, delay: 0.02 })
}

export function playWall(audio: AudioManager, power: number): void {
  audio.tone(180, { duration: 0.12, type: 'sine', volume: 0.12 + power * 0.15, slideTo: 120 })
}

export function playNet(audio: AudioManager, power: number): void {
  audio.noise(0.14, 0.15 + power * 0.2, 900)
  audio.tone(140, { duration: 0.16, type: 'triangle', volume: 0.12, slideTo: 90 })
}

export function playServe(audio: AudioManager): void {
  audio.tone(1568, { duration: 0.12, type: 'square', volume: 0.06 })
  audio.tone(1976, { duration: 0.2, type: 'square', volume: 0.06, delay: 0.14 })
}

export function playLand(audio: AudioManager): void {
  audio.noise(0.35, 0.4, 700)
  audio.tone(110, { duration: 0.2, type: 'sine', volume: 0.2, slideTo: 60 })
}

export function playPoint(audio: AudioManager, scorer: 0 | 1): void {
  const p = PITCH[scorer]
  ;[523, 659, 784, 1047].forEach((n, i) => audio.tone(n * p, { duration: 0.16, type: 'triangle', volume: 0.15, delay: 0.15 + i * 0.08 }))
}

export function playMiss(audio: AudioManager): void {
  audio.tone(440, { duration: 0.25, type: 'sine', volume: 0.15, slideTo: 330 })
  audio.tone(330, { duration: 0.3, type: 'sine', volume: 0.15, slideTo: 262, delay: 0.22 })
}

/** A little crowd: a noise swell and a rising chime, louder for longer rallies. */
export function playCheer(audio: AudioManager, rally: number): void {
  const loud = Math.min(1, rally / 10)
  audio.noise(0.7, 0.12 + loud * 0.12, 3000)
  ;[784, 988, 1175, 1568].forEach((n, i) => audio.tone(n, { duration: 0.12, type: 'sine', volume: 0.1, delay: i * 0.06 }))
}

export function playParty(audio: AudioManager): void {
  ;[523, 659, 784, 1047, 784, 1047].forEach((n, i) =>
    audio.tone(n, { duration: 0.14, type: 'square', volume: 0.07, delay: i * 0.09 }))
  audio.noise(0.6, 0.15, 5000, 0.1)
}

export function playTick(audio: AudioManager, secondsLeft: number): void {
  audio.tone(secondsLeft <= 3 ? 1320 : 990, { duration: 0.06, type: 'square', volume: 0.07 })
}

export function playHurry(audio: AudioManager): void {
  ;[523, 659, 784, 1047].forEach((n, i) => audio.tone(n, { duration: 0.12, type: 'square', volume: 0.09, delay: i * 0.08 }))
}
