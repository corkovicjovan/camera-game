/**
 * Age presets: 0 Little (3 to 5), 1 Big kid (6 to 10), 2 Grown-up. The menu sets it, the
 * shell gives it to every game as `ModeContext.level`, and each game maps it to its own
 * numbers in its `levels.ts`. Big kid is the default and plays as the games did before.
 */
export type Level = 0 | 1 | 2

export const LEVEL_INFO: readonly { icon: string; name: string; ages: string }[] = [
  { icon: '🐣', name: 'Little', ages: '3 to 5' },
  { icon: '🧒', name: 'Big kid', ages: '6 to 10' },
  { icon: '🧑', name: 'Grown-up', ages: '11 and up' }
]

const STORAGE_KEY = 'camera-game-level'

function parse(value: string | null): Level | null {
  return value === '0' || value === '1' || value === '2' ? Number(value) as Level : null
}

/** `?level=0|1|2` in the URL (for tests), else the saved choice, else Big kid. */
export function loadLevel(): Level {
  const fromUrl = parse(new URLSearchParams(location.search).get('level'))
  if (fromUrl !== null) return fromUrl
  try {
    return parse(localStorage.getItem(STORAGE_KEY)) ?? 1
  } catch {
    return 1
  }
}

export function saveLevel(level: Level): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(level))
  } catch {
    // localStorage unavailable - the choice lasts for this visit only
  }
}

/** One value per level: [Little, Big kid, Grown-up]. */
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

/** The key of the saved best score: Big kid keeps the game id, so older scores stay its best. */
export function bestKey(id: string, level: Level): string {
  return level === 1 ? id : `${id}@${LEVEL_INFO[level].name.toLowerCase().replace(/\W/g, '')}`
}
