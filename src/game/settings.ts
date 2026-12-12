/**
 * The choices of the Settings screen that have no store of their own: music and voice
 * volume, which camera to use, the mirror, the menu filter, the "Play your way" switches
 * (seated play, calm effects, bigger text; see game/access), "Paint my shirt" and "Team
 * shirts" of the Camera look (segmentation/clothes), and Party mode (vision/party). One JSON value in
 * localStorage. The other choices keep their own stores: display mode and costume
 * (renderer/player), difficulty (level.ts), mute (Game.ts), voice on or off (audio/Voice),
 * Lite (vision/lite).
 *
 * The module reads no browser API when it loads, so `node --test` can test it.
 */

import type { GameAge } from '../modes/types'
import type { ShirtPaint } from '../segmentation/clothes'
import type { MenuFilter } from './menuGroups'

export type CameraFacing = 'front' | 'back'

/** The fills of "Paint my shirt". */
export const SHIRT_PATTERNS = ['plain', 'stars', 'stripes', 'rainbow'] as const
export type ShirtPattern = (typeof SHIRT_PATTERNS)[number]

/** The colors of "Paint my shirt", by the key of their name (`color.<key>` in the text table). */
export const SHIRT_COLORS = {
  red: '#FF4D5E',
  yellow: '#FFD23F',
  green: '#3DDC97',
  blue: '#4FA3FF',
  purple: '#B57BFF',
  pink: '#FF7EB6'
} as const
export type ShirtColor = keyof typeof SHIRT_COLORS
const SHIRT_COLOR_KEYS = Object.keys(SHIRT_COLORS) as ShirtColor[]

export interface Settings {
  /** Music volume: 0 silent to 1 full (the music as it was before the setting). */
  readonly music: number
  /** Voice coach volume: 0 silent to 1 full. */
  readonly voice: number
  /** Front camera (the screen side) or back camera. */
  readonly camera: CameraFacing
  /** Mirror on: the player moves right, the picture moves right, like a mirror. */
  readonly mirror: boolean
  /** Menu filter on: the menu shows only the games for `filterAge` and `filterPlayers`. Off shows all games. */
  readonly filter: boolean
  readonly filterAge: GameAge
  readonly filterPlayers: 1 | 2
  /** "I play sitting down": games read the upper body only, see game/seated. */
  readonly seated: boolean
  /** "Calm effects": less screen shake, flashes, confetti and fast moves. The device setting for less motion turns them on too. */
  readonly calm: boolean
  /** "Bigger text": the menu, the panels and the game HUD. */
  readonly bigText: boolean
  /** "Paint my shirt" (Camera look): the clothes of the kids in `shirtColor` with `shirtPattern`. */
  readonly shirt: boolean
  readonly shirtColor: ShirtColor
  readonly shirtPattern: ShirtPattern
  /** "Team shirts" (Camera look): in the games with teams (ModeInfo.teamShirts), each kid's clothes in their player color. */
  readonly teamShirts: boolean
  /** Party mode: up to 6 kids in some games, on a laptop or a TV computer (vision/party). */
  readonly party: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  music: 1, voice: 1, camera: 'front', mirror: true, filter: false, filterAge: 5, filterPlayers: 1,
  seated: false, calm: false, bigText: false, shirt: false, shirtColor: 'purple', shirtPattern: 'stars', teamShirts: false,
  party: false
}

/**
 * What a game paints on the clothes (VisionNeeds.clothes): "Paint my shirt" in every game,
 * "Team shirts" in the games with teams. Null when neither applies: then the clothes model
 * does not load. `team` gives the player color of a tracker id.
 */
export function shirtPaint(value: Settings, teamGame: boolean, team: (id: number) => string | null): ShirtPaint | null {
  const fill = value.shirt ? { pattern: value.shirtPattern, color: SHIRT_COLORS[value.shirtColor] } : null
  const teams = value.teamShirts && teamGame ? team : null
  return fill || teams ? { fill, team: teams } : null
}

/** The menu filter that applies now; null while it is off. */
export function menuFilter(value: Settings): MenuFilter | null {
  return value.filter ? { age: value.filterAge, players: value.filterPlayers } : null
}

/** A volume control has these steps: 0, 1/4, 1/2, 3/4 and 1. */
export const VOLUME_STEPS = 4

export const SETTINGS_KEY = 'camera-game-settings'

/** The part of Storage the store uses; tests pass a Map-like fake. */
export interface SettingsStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** A volume rounded to the nearest step, in 0-1. */
export function stepVolume(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.round(Math.min(1, Math.max(0, value)) * VOLUME_STEPS) / VOLUME_STEPS
}

/** The saved value read back; a missing, broken or old value gives the defaults for its fields. */
export function parseSettings(raw: string | null): Settings {
  let stored: Record<string, unknown> = {}
  try {
    const value: unknown = JSON.parse(raw ?? '{}')
    if (value && typeof value === 'object' && !Array.isArray(value)) stored = value as Record<string, unknown>
  } catch {
    // A broken value: the defaults
  }
  const volume = (v: unknown, fallback: number): number => (typeof v === 'number' ? stepVolume(v) : fallback)
  return {
    music: volume(stored.music, DEFAULT_SETTINGS.music),
    voice: volume(stored.voice, DEFAULT_SETTINGS.voice),
    camera: stored.camera === 'back' ? 'back' : 'front',
    mirror: typeof stored.mirror === 'boolean' ? stored.mirror : DEFAULT_SETTINGS.mirror,
    filter: stored.filter === true,
    filterAge: stored.filterAge === 3 || stored.filterAge === 5 || stored.filterAge === 7 ? stored.filterAge : DEFAULT_SETTINGS.filterAge,
    filterPlayers: stored.filterPlayers === 2 ? 2 : 1,
    seated: stored.seated === true,
    calm: stored.calm === true,
    bigText: stored.bigText === true,
    shirt: stored.shirt === true,
    shirtColor: SHIRT_COLOR_KEYS.find((color) => color === stored.shirtColor) ?? DEFAULT_SETTINGS.shirtColor,
    shirtPattern: SHIRT_PATTERNS.find((pattern) => pattern === stored.shirtPattern) ?? DEFAULT_SETTINGS.shirtPattern,
    teamShirts: stored.teamShirts === true,
    party: stored.party === true
  }
}

export type SettingsListener = (settings: Settings) => void

export class SettingsStore {
  private value: Settings
  private readonly listeners = new Set<SettingsListener>()
  private readonly storage: SettingsStorage | null

  constructor(storage: SettingsStorage | null) {
    this.storage = storage
    let raw: string | null = null
    try {
      raw = storage?.getItem(SETTINGS_KEY) ?? null
    } catch {
      // Storage blocked: the defaults
    }
    this.value = parseSettings(raw)
  }

  get(): Settings {
    return this.value
  }

  /** Changes some fields, saves them and tells every listener at once. */
  set(patch: Partial<Settings>): Settings {
    const next = parseSettings(JSON.stringify({ ...this.value, ...patch }))
    this.value = next
    try {
      this.storage?.setItem(SETTINGS_KEY, JSON.stringify(next))
    } catch {
      // Storage blocked: the choice lasts until the page closes
    }
    for (const listener of this.listeners) listener(next)
    return next
  }

  /** Calls `listener` now and after each change; returns the function that stops it. */
  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener)
    listener(this.value)
    return () => this.listeners.delete(listener)
  }
}

function browserStorage(): SettingsStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** The one store of the app. */
export const settings = new SettingsStore(browserStorage())
