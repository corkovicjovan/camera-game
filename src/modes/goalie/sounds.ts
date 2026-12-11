import type { AudioManager } from '../../audio/AudioManager'

/** The kicker kicks: a dull thump. */
export function playKick(audio: AudioManager): void {
  audio.noise(0.06, 0.3, 900)
  audio.tone(110, { duration: 0.12, type: 'sine', volume: 0.3, slideTo: 60 })
}

/** A save: a glove slap and a bright rising note that climbs with the run of saves. */
export function playSave(audio: AudioManager, combo: number): void {
  const step = Math.min(combo, 10)
  audio.noise(0.07, 0.4, 4500)
  audio.tone(523 + step * 30, { duration: 0.1, type: 'triangle', volume: 0.18, slideTo: 1046 + step * 60 })
  audio.tone(1318 + step * 40, { duration: 0.14, type: 'sine', volume: 0.1, delay: 0.07 })
  // The crowd cheers: a soft rising rush
  audio.noise(0.5, 0.08, 1800, 0.05)
}

/** The ball goes in: a net swish and a soft "aww", no buzzer. */
export function playGoal(audio: AudioManager): void {
  audio.noise(0.3, 0.12, 2500)
  audio.tone(392, { duration: 0.35, type: 'sine', volume: 0.12, slideTo: 262, delay: 0.1 })
}

/** The aim ring shows: one soft whistle note. */
export function playAim(audio: AudioManager): void {
  audio.tone(1568, { duration: 0.08, type: 'sine', volume: 0.07 })
}

/** A run of saves: a short fanfare. */
export function playCombo(audio: AudioManager): void {
  ;[784, 988, 1175, 1568].forEach((n, i) => audio.tone(n, { duration: 0.14, type: 'triangle', volume: 0.12, delay: i * 0.07 }))
}

export function playTick(audio: AudioManager, secondsLeft: number): void {
  audio.tone(secondsLeft <= 2 ? 1320 : 990, { duration: 0.06, type: 'square', volume: 0.07 })
}
