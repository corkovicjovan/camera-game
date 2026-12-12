/**
 * On-screen text in English and Serbian (Latin script). The voice speaks the language of the
 * screen, but voice.say() keeps its English text in the code: the voice finds the recorded line by
 * that text and plays its Serbian recording on a Serbian screen (scripts/voice, src/audio/Voice.ts).
 *
 * Every text on the screen comes from a table: an English table and a Serbian table with the
 * same keys. The shell and the menu use `t` with the tables in src/i18n/en.ts and sr.ts. Each
 * game has its own tables in src/modes/<id>/text.ts, so its text loads with its code.
 * See "On-screen text" in README.md for how to add a text.
 *
 * The module reads no browser API when it loads, so `node --test` can test it. The relative
 * imports have the .ts ending for the same reason.
 */

export type Lang = 'en' | 'sr'

/** The languages of the Settings choice, in its order. */
export const LANGS: readonly Lang[] = ['en', 'sr']

/** English plural: 1 star, 5 stars. */
export interface EnglishPlural {
  readonly one: string
  readonly other: string
}

/** Serbian plural: 1, 21, 31 zvezda; 2 to 4, 22 to 24 zvezde; 5 to 20, 25 zvezda. */
export interface SerbianPlural {
  readonly one: string
  readonly few: string
  readonly other: string
}

/** One English text: a string, or a plural picked by the `n` param. */
export type EnglishText = string | EnglishPlural

/** An English table: key to text. `{name}` in a text is a param. */
export type Table = Readonly<Record<string, EnglishText>>

/** The Serbian table of an English table: the same keys, and a Serbian plural for each plural. */
export type Translation<T extends Table> = { readonly [K in keyof T]: T[K] extends string ? string : SerbianPlural }

export type Params = Readonly<Record<string, string | number>>

/** A function that gives the text of a key in the language of the player. */
export type TextOf<T extends Table> = (key: keyof T & string, params?: Params) => string

const STORAGE_KEY = 'camera-game-lang'

let current: Lang | null = null
const listeners = new Set<(lang: Lang) => void>()

/**
 * The language for a browser language: Serbian for sr, hr, bs and sh (the kids of the
 * neighbor countries read Serbian Latin), English for any other.
 */
export function defaultLang(browserLang: string | undefined): Lang {
  return /^(sr|hr|bs|sh)(-|_|$)/i.test(browserLang ?? '') ? 'sr' : 'en'
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    // Blocked storage (private mode in some browsers)
    return null
  }
}

/** The language of the screen: the saved choice, else the default for the browser language. */
export function lang(): Lang {
  if (current) return current
  let saved: string | null = null
  try {
    saved = storage()?.getItem(STORAGE_KEY) ?? null
  } catch {
    saved = null
  }
  const browser = typeof navigator === 'undefined' ? undefined : navigator.languages?.[0] ?? navigator.language
  current = saved === 'en' || saved === 'sr' ? saved : defaultLang(browser)
  return current
}

/** Saves the choice and tells the screens, which show their text again at once. */
export function setLang(next: Lang): void {
  try {
    storage()?.setItem(STORAGE_KEY, next)
  } catch {
    // Not saved: the choice holds until the page reloads
  }
  if (next === lang()) return
  current = next
  for (const listener of listeners) listener(next)
}

/** Calls `listener` after each change of the language. Returns the function that stops it. */
export function onLangChange(listener: (lang: Lang) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Plural form of a whole number in Serbian. */
export function serbianForm(n: number): keyof SerbianPlural {
  const whole = Math.abs(Math.trunc(n))
  if (whole !== Math.abs(n)) return 'other'
  const last = whole % 10
  const lastTwo = whole % 100
  if (last === 1 && lastTwo !== 11) return 'one'
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'few'
  return 'other'
}

/** A text with its params filled in; a plural picks its form by the `n` param. */
export function format(text: EnglishText | SerbianPlural, language: Lang, params?: Params): string {
  let chosen: string
  if (typeof text === 'string') {
    chosen = text
  } else {
    const n = Number(params?.n ?? 0)
    if (language === 'sr' && 'few' in text) chosen = text[serbianForm(n)]
    else chosen = n === 1 ? text.one : text.other
  }
  if (!params) return chosen
  return chosen.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

/**
 * The `t` function of a pair of tables. Call `t` when the text shows, never when a module
 * loads: the player can change the language at any time.
 */
export function defineText<T extends Table>(en: T, sr: Translation<T>): TextOf<T> {
  return (key, params) => (lang() === 'sr' ? format(sr[key], 'sr', params) : format(en[key], 'en', params))
}

/**
 * A number as the screen shows it, with `digits` decimals: "38.4" in English, "38,4" in
 * Serbian.
 */
export function formatNumber(value: number, digits = 0): string {
  const text = value.toFixed(digits)
  return lang() === 'sr' ? text.replace('.', ',') : text
}

// The shell tables, after the functions above: en.ts and sr.ts import only types from here
import { en as shellEn } from './en.ts'
import { sr as shellSr } from './sr.ts'

export type ShellKey = keyof typeof shellEn

/** The text of the shell, the menu and the words that all games share (src/i18n/en.ts). */
export const t: TextOf<typeof shellEn> = defineText(shellEn, shellSr)

/**
 * The `t` of a game (src/modes/<id>/text.ts): its own texts, and the shared texts of the shell
 * (player names, round results). A key of the game must not be a key of the shell.
 */
export function gameText<T extends Table>(en: T, sr: Translation<T>): TextOf<T & typeof shellEn> {
  const own = defineText(en, sr)
  return (key, params) => (key in en ? own(key as keyof T & string, params) : t(key as ShellKey, params))
}

/** The name of player 0 Blue, 1 Pink, 2 Green, 3 Orange, and in Party mode 4 Purple or 5 Yellow. */
export function playerName(slot: number): string {
  return t(`player.${slot}` as ShellKey)
}
