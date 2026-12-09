import type { AudioManager } from '../../audio/AudioManager'

/** Player 2 sounds a little higher, so each kid hears their own pops. */
const PITCH = [1, 1.19]

export function playPop(audio: AudioManager, player: 0 | 1, points: number): void {
  const p = PITCH[player]
  audio.noise(0.06, 0.45, 5200)
  audio.tone(950 * p, { duration: 0.07, type: 'triangle', volume: 0.18, slideTo: 320 * p })
  audio.tone(520 * p + points * 70, { duration: 0.14, type: 'sine', volume: 0.2, slideTo: 880 * p + points * 90, delay: 0.03 })
}

export function playGold(audio: AudioManager, player: 0 | 1): void {
  const p = PITCH[player]
  const notes = [1047, 1319, 1568, 2093]
  notes.forEach((n, i) => audio.tone(n * p, { duration: 0.18, type: 'triangle', volume: 0.16, delay: 0.05 + i * 0.07 }))
}

export function playFreeze(audio: AudioManager): void {
  audio.tone(1800, { duration: 0.5, type: 'sine', volume: 0.18, slideTo: 420 })
  audio.noise(0.45, 0.12, 9000, 0.05)
  ;[2637, 3136, 2349, 2794].forEach((n, i) => audio.tone(n, { duration: 0.12, type: 'sine', volume: 0.08, delay: 0.1 + i * 0.08 }))
}

export function playSpiky(audio: AudioManager): void {
  audio.noise(0.16, 0.5, 1400)
  audio.tone(240, { duration: 0.2, type: 'square', volume: 0.1, slideTo: 90 })
  audio.tone(330, { duration: 0.25, type: 'sine', volume: 0.2, slideTo: 660, delay: 0.12 })
}

export function playTick(audio: AudioManager, secondsLeft: number): void {
  audio.tone(secondsLeft <= 3 ? 1320 : 990, { duration: 0.06, type: 'square', volume: 0.07 })
}

export function playHurry(audio: AudioManager): void {
  ;[523, 659, 784, 1047].forEach((n, i) => audio.tone(n, { duration: 0.12, type: 'square', volume: 0.09, delay: i * 0.08 }))
}

/** Winner fanfare, after the shell's round-over notes. A tie plays it in both pitches. */
export function playVictory(audio: AudioManager, winner: 0 | 1 | 2): void {
  const players = winner === 2 ? [0, 1] : [winner]
  for (const player of players) {
    const p = PITCH[player]
    ;[523, 659, 784, 1047, 784, 1047].forEach((n, i) =>
      audio.tone(n * p, { duration: i === 5 ? 0.45 : 0.14, type: 'triangle', volume: 0.16, delay: 0.75 + i * 0.11 }))
  }
  for (let i = 0; i < 5; i++) audio.noise(0.05, 0.3, 4000 + i * 600, 0.8 + i * 0.13)
}
