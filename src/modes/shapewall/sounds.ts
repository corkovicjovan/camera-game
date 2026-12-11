import type { AudioManager } from '../../audio/AudioManager'

/** A low rumble and a rising whoosh: a new wall shows up far away. */
export function playWall(audio: AudioManager): void {
  audio.noise(0.5, 0.1, 900)
  audio.tone(110, { duration: 0.5, type: 'triangle', volume: 0.12, slideTo: 165 })
  audio.tone(330, { duration: 0.18, type: 'triangle', volume: 0.1, delay: 0.25 })
  audio.tone(494, { duration: 0.24, type: 'triangle', volume: 0.1, delay: 0.38 })
}

/** 3-2-1 ticks; the last one is higher. */
export function playCount(audio: AudioManager, n: number): void {
  audio.tone(n === 1 ? 988 : 740, { duration: 0.12, type: 'square', volume: 0.07 })
}

/** A player is in the shape: a soft rising ping. */
export function playFitting(audio: AudioManager, slot: number): void {
  const p = slot === 0 ? 1 : 1.19
  audio.tone(880 * p, { duration: 0.16, type: 'sine', volume: 0.1, slideTo: 1320 * p })
}

/** The wall goes through: a whoosh past the ears and a happy run of notes. */
export function playPass(audio: AudioManager, perfect: boolean): void {
  audio.noise(0.35, 0.22, 3200)
  const notes = perfect ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047]
  notes.forEach((n, i) => audio.tone(n, { duration: 0.18, type: 'triangle', volume: 0.15, delay: 0.12 + i * 0.07 }))
  if (perfect) audio.noise(0.25, 0.08, 9000, 0.5)
}

/** So close: two friendly notes that go up, no sad sound. */
export function playClose(audio: AudioManager): void {
  audio.tone(587, { duration: 0.16, type: 'triangle', volume: 0.14 })
  audio.tone(698, { duration: 0.24, type: 'triangle', volume: 0.14, delay: 0.14 })
}

/** A soft foam bonk and a cartoon boing. */
export function playBonk(audio: AudioManager): void {
  audio.noise(0.12, 0.3, 500)
  audio.tone(150, { duration: 0.15, type: 'sine', volume: 0.2, slideTo: 80 })
  audio.tone(300, { duration: 0.45, type: 'sine', volume: 0.12, slideTo: 620, delay: 0.12 })
}
