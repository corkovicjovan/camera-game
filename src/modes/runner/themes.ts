import type { TextKey } from './text'

/** A building along the street: its picture in public/art/runner and its height in meters. */
export interface Building {
  readonly art: string
  readonly height: number
}

/**
 * The land the track runs through. It changes every THEME_METERS: city, beach, snow, then the
 * city again. Each land has its painted sky and skyline (public/art/scenes), its ground color
 * and the buildings along its street.
 */
export interface Theme {
  /** Picture in public/art/scenes. */
  readonly scene: string
  /** Height in the picture (fraction from the top) that sits on the horizon. */
  readonly base: number
  readonly ground: readonly [number, number, number]
  /**
   * Seen from the front and a little from the right: the street shows them as they are on its
   * left side, and mirrored on its right side.
   */
  readonly buildings: readonly Building[]
  /** Palm trees between the buildings. */
  readonly palms: boolean
  /** Said when the runner arrives. */
  readonly arrive: string
  /** Key of the text shown when the runner arrives (text.ts). */
  readonly sign: TextKey
}

export const THEMES: readonly Theme[] = [
  {
    scene: 'runner-city', base: 0.58, ground: [134, 214, 140], arrive: 'Back to the city!', sign: 'land.city', palms: false,
    buildings: [{ art: 'runner/city-a.webp', height: 14 }, { art: 'runner/city-b.webp', height: 9 }, { art: 'runner/city-c.webp', height: 17 }]
  },
  {
    scene: 'runner-beach', base: 0.5, ground: [242, 214, 156], arrive: 'Welcome to the beach!', sign: 'land.beach', palms: true,
    buildings: [{ art: 'runner/beach-a.webp', height: 8.5 }, { art: 'runner/beach-b.webp', height: 8.5 }, { art: 'runner/beach-c.webp', height: 15 }]
  },
  {
    scene: 'runner-snow', base: 0.6, ground: [236, 243, 251], arrive: 'Snow land! Brr!', sign: 'land.snow', palms: false,
    buildings: [{ art: 'runner/snow-a.webp', height: 9.5 }, { art: 'runner/snow-b.webp', height: 13 }]
  }
]

export const THEME_METERS = 1000

/** The land at a distance run, as an index into THEMES. */
export function themeAt(distance: number): number {
  return Math.floor(distance / THEME_METERS) % THEMES.length
}
