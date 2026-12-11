import type { AudioManager } from '../../audio/AudioManager'

/** A soft kick on each beat and a click between, so the beat is easy to feel. `delay` in seconds. */
export function playBeat(audio: AudioManager, beat: number, delay: number): void {
  const downbeat = beat % 4 === 0
  audio.tone(downbeat ? 120 : 100, { duration: 0.16, type: 'sine', volume: downbeat ? 0.3 : 0.22, slideTo: 45, delay })
  audio.noise(0.03, 0.05, 8000, delay + 0.27)
}

/** A cut: a swish and a bright note that climbs with the run. */
export function playCut(audio: AudioManager, perfect: boolean, combo: number): void {
  const step = Math.min(combo, 16)
  audio.noise(0.12, 0.22, 5000)
  audio.tone(520 + step * 30, { duration: 0.1, type: 'triangle', volume: 0.16, slideTo: 1040 + step * 60 })
  if (perfect) audio.tone(1568 + step * 40, { duration: 0.18, type: 'sine', volume: 0.12, delay: 0.05 })
}

/** A block flew past: a low soft blip, not a buzzer. */
export function playMiss(audio: AudioManager): void {
  audio.tone(220, { duration: 0.18, type: 'sine', volume: 0.12, slideTo: 150 })
}

/** The wrong hand or the wrong way: the block wobbles with a boing. */
export function playBump(audio: AudioManager): void {
  audio.tone(300, { duration: 0.18, type: 'sine', volume: 0.14, slideTo: 460 })
}

/** A new part of the song starts. */
export function playPart(audio: AudioManager): void {
  audio.noise(0.4, 0.12, 2500)
  ;[784, 988, 1175].forEach((n, i) => audio.tone(n, { duration: 0.16, type: 'triangle', volume: 0.1, delay: i * 0.07 }))
}

/** A run of cuts in a row. */
export function playCombo(audio: AudioManager): void {
  ;[1047, 1319, 1568, 2093].forEach((n, i) => audio.tone(n, { duration: 0.14, type: 'triangle', volume: 0.12, delay: i * 0.06 }))
}
