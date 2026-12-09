import type { AudioManager } from '../../audio/AudioManager'

/** Pink sounds a little higher, so each kid hears their own turn. */
const PITCH = [1, 1.19]

export function playTurn(audio: AudioManager, player: number): void {
  const p = PITCH[player]
  audio.tone(660 * p, { duration: 0.12, type: 'triangle', volume: 0.14 })
  audio.tone(990 * p, { duration: 0.18, type: 'triangle', volume: 0.14, delay: 0.1 })
}

export function playRelease(audio: AudioManager, speed: number): void {
  audio.noise(0.22, 0.25, 600 + speed * 120)
  audio.tone(140, { duration: 0.25, type: 'sine', volume: 0.3, slideTo: 70 })
}

/** Low rumble while the ball rolls, played as short overlapping bursts. */
export function playRumble(audio: AudioManager, speed: number): void {
  audio.noise(0.3, 0.07 + speed * 0.006, 180 + speed * 25)
}

export function playBallHit(audio: AudioManager, speed: number): void {
  const v = Math.min(1, speed / 7)
  audio.noise(0.09, 0.25 + v * 0.35, 3200)
  audio.tone(420 + Math.random() * 140, { duration: 0.08, type: 'triangle', volume: 0.12 + v * 0.12, slideTo: 200 })
}

export function playPinHit(audio: AudioManager, speed: number): void {
  const v = Math.min(1, speed / 4)
  audio.noise(0.05, 0.08 + v * 0.2, 4200 + Math.random() * 1500)
  audio.tone(700 + Math.random() * 400, { duration: 0.05, type: 'square', volume: 0.03 + v * 0.05 })
}

export function playGutter(audio: AudioManager): void {
  audio.tone(392, { duration: 0.5, type: 'triangle', volume: 0.12, slideTo: 196, delay: 0.05 })
  audio.noise(0.5, 0.1, 400)
}

export function playBumper(audio: AudioManager): void {
  audio.tone(300, { duration: 0.14, type: 'sine', volume: 0.25, slideTo: 520 })
  audio.tone(620, { duration: 0.1, type: 'triangle', volume: 0.1, delay: 0.04 })
}

export function playBumpersUp(audio: AudioManager): void {
  ;[392, 523, 659].forEach((n, i) => audio.tone(n, { duration: 0.12, type: 'sine', volume: 0.12, delay: i * 0.06 }))
}

export function playStrike(audio: AudioManager, player: number): void {
  const p = PITCH[player]
  ;[523, 659, 784, 1047, 1319, 1568].forEach((n, i) =>
    audio.tone(n * p, { duration: i === 5 ? 0.5 : 0.14, type: 'triangle', volume: 0.17, delay: i * 0.08 }))
  for (let i = 0; i < 6; i++) audio.noise(0.05, 0.25, 4000 + i * 700, 0.2 + i * 0.1)
}

export function playSpare(audio: AudioManager, player: number): void {
  const p = PITCH[player]
  ;[659, 784, 1047, 1319].forEach((n, i) =>
    audio.tone(n * p, { duration: i === 3 ? 0.4 : 0.13, type: 'triangle', volume: 0.16, delay: i * 0.08 }))
}

export function playPins(audio: AudioManager, pins: number): void {
  const notes = [523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319]
  audio.tone(notes[Math.max(0, pins - 1)], { duration: 0.2, type: 'sine', volume: pins > 0 ? 0.16 : 0.1 })
}

/** Winner fanfare after the shell's round-over notes. A tie plays it in both pitches. */
export function playVictory(audio: AudioManager, winner: 0 | 1 | 2): void {
  const players = winner === 2 ? [0, 1] : [winner]
  for (const player of players) {
    const p = PITCH[player]
    ;[523, 659, 784, 1047, 784, 1047].forEach((n, i) =>
      audio.tone(n * p, { duration: i === 5 ? 0.45 : 0.14, type: 'triangle', volume: 0.16, delay: 0.75 + i * 0.11 }))
  }
}
