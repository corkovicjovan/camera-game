import type { AudioManager } from '../../audio/AudioManager'

/** Rubber on glass: a short squeak, higher for a faster hand. */
export function playSqueak(audio: AudioManager, speed: number): void {
  const pitch = 900 + Math.min(speed, 30) * 40 + Math.random() * 200
  audio.tone(pitch, { duration: 0.07, type: 'sine', volume: 0.05, slideTo: pitch * 1.25 })
}

/** The picture shows: a sparkly fanfare. */
export function playReveal(audio: AudioManager): void {
  ;[523, 659, 784, 1047, 1319].forEach((n, i) => audio.tone(n, { duration: 0.22, type: 'triangle', volume: 0.15, delay: i * 0.09 }))
  for (let i = 0; i < 5; i++) audio.tone(2093 + i * 300, { duration: 0.08, type: 'sine', volume: 0.05, delay: 0.5 + i * 0.07 })
}

/** The dirt melts away. */
export function playMelt(audio: AudioManager): void {
  audio.noise(0.9, 0.08, 6000)
  audio.tone(400, { duration: 0.8, type: 'sine', volume: 0.08, slideTo: 1200 })
}

/** Fog rolls in with a whoosh; mud lands with splats. */
export function playCover(audio: AudioManager, mud: boolean): void {
  if (!mud) {
    audio.noise(1.0, 0.1, 1800)
    return
  }
  for (let i = 0; i < 4; i++) {
    audio.noise(0.12, 0.25, 700, i * 0.18)
    audio.tone(160 - i * 15, { duration: 0.12, type: 'sine', volume: 0.15, slideTo: 70, delay: i * 0.18 })
  }
}
