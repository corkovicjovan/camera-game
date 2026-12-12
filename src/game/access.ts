import { settings, type Settings } from './settings.ts'

/*
 * "Play your way" (Settings): seated play, calm effects and bigger text, for the shell and the
 * games. The values come from the settings store (game/settings); calm effects also turn on
 * when the device asks for less motion (`prefers-reduced-motion`). `startAccess` puts the
 * classes `seated`, `calm` and `big-text` on <html>, so the CSS follows too.
 *
 * Calm effects, for kids who are sensitive to motion or flashes:
 * - no screen shake (renderer/canvas Shake),
 * - flashes at CALM_FLASH of their strength (`flashAlpha`),
 * - CALM_PARTICLES of the confetti and burst particles (`particles`),
 * - no CSS animations or transitions (styles.css, `.calm`).
 * Nothing in the app flashes faster than 3 times a second, with or without calm effects.
 *
 * The module reads no browser API when it loads, so `node --test` can test it.
 */

/** A flash keeps this share of its strength with calm effects. */
export const CALM_FLASH = 0.25
/** Confetti and bursts keep this share of their particles with calm effects. */
export const CALM_PARTICLES = 0.3
/** Text size factor of "Bigger text". */
export const BIG_TEXT = 1.25

// i18n-ignore: a CSS media query
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
let deviceCalm = false

/** The device asks for less motion (an operating system setting). */
export function deviceAsksCalm(): boolean {
  return deviceCalm
}

/** "I play sitting down" is on. Games read it in `reset()` through ModeContext.seated. */
export function seated(): boolean {
  return settings.get().seated
}

/** Calm effects: the switch is on, or the device asks for less motion. */
export function calm(): boolean {
  return settings.get().calm || deviceCalm
}

/** Text size factor: 1, or BIG_TEXT with "Bigger text". */
export function textScale(): number {
  return settings.get().bigText ? BIG_TEXT : 1
}

/** The strength (0-1 alpha) to draw a flash with. */
export function flashAlpha(alpha: number): number {
  return calm() ? alpha * CALM_FLASH : alpha
}

/** How many particles a confetti or burst of `count` gets. */
export function particles(count: number): number {
  return calm() ? Math.max(1, Math.round(count * CALM_PARTICLES)) : count
}

/** The classes of <html> for these settings. */
export function accessClasses(value: Settings, reducedMotion: boolean): Record<'seated' | 'calm' | 'big-text', boolean> {
  return { seated: value.seated, calm: value.calm || reducedMotion, 'big-text': value.bigText }
}

/** Follows the settings and the device motion setting with the classes of <html>. Call once. */
export function startAccess(): void {
  const query = matchMedia(REDUCED_MOTION)
  const apply = (): void => {
    deviceCalm = query.matches
    const classes = accessClasses(settings.get(), deviceCalm)
    for (const [name, on] of Object.entries(classes)) document.documentElement.classList.toggle(name, on)
  }
  query.addEventListener('change', apply)
  settings.subscribe(apply)
}
