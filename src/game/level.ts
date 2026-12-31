import { t } from '../i18n/index.ts'

/**
 * Difficulty: 0 Easy, 1 Normal, 2 Hard (before: the age presets Little, Big kid and
 * Grown-up). Settings sets it, the shell gives it to every game as `ModeContext.level`, and
 * each game maps it to its own numbers in its `levels.ts`. Normal is the default and plays as
 * the games did before. It never changes which games the menu shows (see menuGroups.ts).
 */
export type Level = 0 | 1 | 2

/**
 * `key` is part of the saved best-score key (see bestKey). It keeps the old preset names, so
 * the scores saved before the rename stay.
 */
export const LEVEL_INFO: readonly { icon: string; readonly name: string; readonly hint: string; key: string }[] = [
  { icon: '👶', get name() { return t('level.0') }, get hint() { return t('level.0.hint') }, key: 'little' },
  { icon: '🧒', get name() { return t('level.1') }, get hint() { return t('level.1.hint') }, key: 'bigkid' },
  { icon: '🧑', get name() { return t('level.2') }, get hint() { return t('level.2.hint') }, key: 'grownup' }
]

const STORAGE_KEY = 'camera-game-level'

function parse(value: string | null): Level | null {
  return value === '0' || value === '1' || value === '2' ? Number(value) as Level : null
}

/** Live choice for tutorials, which load without ModeContext and stay cached between games. */
export let currentLevel: Level = 1

/** `?level=0|1|2` in the URL (for tests), else the saved choice, else Normal. */
export function loadLevel(): Level {
  currentLevel = initialLevel()
  return currentLevel
}

function initialLevel(): Level {
  const fromUrl = parse(new URLSearchParams(location.search).get('level'))
  if (fromUrl !== null) return fromUrl
  try {
    return parse(localStorage.getItem(STORAGE_KEY)) ?? 1
  } catch {
    return 1
  }
}

export function saveLevel(level: Level): void {
  currentLevel = level
  try {
    localStorage.setItem(STORAGE_KEY, String(level))
  } catch {
    // localStorage unavailable - the choice lasts for this visit only
  }
}

/** One value per level: [Easy, Normal, Hard]. */
export type PerLevel<T = number> = readonly [T, T, T]

/** A level table: one `PerLevel` row per number. */
export type LevelTable = Record<string, PerLevel<unknown>>

/** `as const` tables hold literal types (2 | 3 | 4); a column holds plain numbers. */
type Widen<V> = V extends number ? number : V extends boolean ? boolean : V extends string ? string : V

/** One column of a level table: the numbers of one level. */
export type Tuned<T extends LevelTable> = { -readonly [K in keyof T]: Widen<T[K][number]> }

/** The column of a level table: `atLevel({ speed: [2, 3, 4] }, 0)` is `{ speed: 2 }`. */
export function atLevel<T extends LevelTable>(table: T, level: Level): Tuned<T> {
  const values: Record<string, unknown> = {}
  for (const key in table) values[key] = table[key][level]
  return values as Tuned<T>
}

/** The key of the saved best score: Normal keeps the game id, so older scores stay its best. */
export function bestKey(id: string, level: Level): string {
  return level === 1 ? id : `${id}@${LEVEL_INFO[level].key}`
}
