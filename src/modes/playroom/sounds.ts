import type { AudioManager } from '../../audio/AudioManager'

/** C major pentatonic from C5 up: any bubbles in a row sound nice together. */
const NOTES = [523, 587, 659, 784, 880, 1047, 1175, 1319]

/** Snow or leaves shaken off: a soft whoosh and a tinkle. */
export function playShake(audio: AudioManager): void {
  audio.noise(0.25, 0.08, 3500)
  audio.tone(1568, { duration: 0.12, type: 'sine', volume: 0.05, delay: 0.04 })
  audio.tone(2093, { duration: 0.12, type: 'sine', volume: 0.04, delay: 0.1 })
}

/** A bubble pops and sings its note. */
export function playPop(audio: AudioManager, note: number): void {
  audio.noise(0.04, 0.15, 6000)
  audio.tone(NOTES[note], { duration: 0.35, type: 'sine', volume: 0.16 })
  audio.tone(NOTES[note] * 2, { duration: 0.2, type: 'triangle', volume: 0.04, delay: 0.02 })
}

/** A butterfly sits down on a hand. */
export function playLand(audio: AudioManager): void {
  ;[1319, 1568, 2093].forEach((n, i) => audio.tone(n, { duration: 0.18, type: 'sine', volume: 0.07, delay: i * 0.08 }))
}

/** Leaves kicked up: a dry rustle. */
export function playKick(audio: AudioManager): void {
  audio.noise(0.18, 0.1, 2200)
}

/** A new scene: a magic sweep. */
export function playScene(audio: AudioManager): void {
  audio.noise(0.6, 0.06, 4000)
  ;[784, 988, 1175, 1568, 1976].forEach((n, i) => audio.tone(n, { duration: 0.2, type: 'triangle', volume: 0.08, delay: i * 0.07 }))
}
