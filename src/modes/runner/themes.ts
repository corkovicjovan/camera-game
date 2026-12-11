import type { TextKey } from './text'

/**
 * The land the track runs through. It changes every THEME_METERS: city, beach, snow, then the
 * city again. Each land has its painted sky and skyline (public/art/scenes) and its ground color.
 */
export interface Theme {
  /** Picture in public/art/scenes. */
  readonly scene: string
  /** Height in the picture (fraction from the top) that sits on the horizon. */
  readonly base: number
  readonly ground: readonly [number, number, number]
  /** Said when the runner arrives. */
  readonly arrive: string
  /** Key of the text shown when the runner arrives (text.ts). */
  readonly sign: TextKey
}

export const THEMES: readonly Theme[] = [
  { scene: 'runner-city', base: 0.58, ground: [134, 214, 140], arrive: 'Back to the city!', sign: 'land.city' },
  { scene: 'runner-beach', base: 0.5, ground: [242, 214, 156], arrive: 'Welcome to the beach!', sign: 'land.beach' },
  { scene: 'runner-snow', base: 0.6, ground: [236, 243, 251], arrive: 'Snow land! Brr!', sign: 'land.snow' }
]

export const THEME_METERS = 1000

/** The land at a distance run, as an index into THEMES. */
export function themeAt(distance: number): number {
  return Math.floor(distance / THEME_METERS) % THEMES.length
}
