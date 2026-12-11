import type { Level, PerLevel } from './level'

/*
 * Daily challenge: one game and one target per day, picked from the local date, so every
 * device shows the same challenge on the same day without a server. Done once per player
 * profile and day; it gives a gold sticker in the sticker book.
 */

type Goal =
  /** A score of at least the target. */
  | { kind: 'score'; target: PerLevel; text: string }
  /** A race time of at most the target, in seconds. */
  | { kind: 'time'; target: PerLevel; text: string }
  /** At least this many stars on the game-over panel. */
  | { kind: 'stars'; target: PerLevel; text: string }
  /** A strike in a bowling round (read from the round detail "1 strike", "3 strikes"). */
  | { kind: 'strike'; text: string }

export type Challenge = Goal & { game: string }

/** `{n}` in the text is the target of the level. */
const STARS: PerLevel = [1, 2, 3]
const CHALLENGES: readonly Challenge[] = [
  { game: 'stars', kind: 'score', target: [20, 40, 60], text: 'Catch {n} stars' },
  { game: 'bowling-solo', kind: 'strike', text: 'Get a strike in bowling' },
  { game: 'stars-rush', kind: 'score', target: [15, 25, 40], text: 'Score {n} in Star Rush' },
  { game: 'slice', kind: 'stars', target: STARS, text: 'Get {n} in Super Slice' },
  { game: 'volley-solo', kind: 'score', target: [3, 8, 12], text: 'Keep the ball up {n} times in a row' },
  { game: 'dance', kind: 'stars', target: STARS, text: 'Get {n} in Dance Party' },
  { game: 'archery', kind: 'stars', target: STARS, text: 'Get {n} in Bow Hero' },
  { game: 'race-solo', kind: 'time', target: [58, 45, 40], text: 'Run the Time Trial in under {n} s' },
  { game: 'goalie', kind: 'stars', target: STARS, text: 'Get {n} as Goalie' },
  { game: 'freeze', kind: 'stars', target: STARS, text: 'Get {n} in Freeze Dance' },
  { game: 'runner', kind: 'stars', target: STARS, text: 'Get {n} in Rainbow Runner' },
  { game: 'bodybop', kind: 'stars', target: STARS, text: 'Get {n} in Body Bop' },
  { game: 'windowwipe', kind: 'stars', target: [1, 1, 1], text: 'Find all the pictures in Window Wipe' },
  { game: 'spaceflap', kind: 'stars', target: STARS, text: 'Get {n} in Space Flap' },
  { game: 'duel-solo', kind: 'stars', target: STARS, text: 'Get {n} in Balloon Pop' },
  { game: 'shapewall', kind: 'stars', target: STARS, text: 'Get {n} in Shape Wall' },
  { game: 'boxing', kind: 'stars', target: STARS, text: 'Get {n} in Robot Boxing' },
  { game: 'beatblocks', kind: 'stars', target: STARS, text: 'Get {n} in Beat Blocks' }
]

/** The local date as YYYY-MM-DD: the key of a day. */
export function dayKey(date: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

/**
 * The challenge of a day, among the challenges whose game is on the menu. The days walk
 * through the list with a step that shares no factor with its length, so each challenge comes
 * once before any comes again, and two days in a row never have the same game.
 */
export function challengeFor(day: string, games: readonly string[]): Challenge | null {
  const list = CHALLENGES.filter((c) => games.includes(c.game))
  if (list.length === 0) return null
  const [y, m, d] = day.split('-').map(Number)
  const days = Math.floor(Date.UTC(y, m - 1, d) / 86400000)
  const step = [7, 5, 3, 1].find((s) => gcd(s, list.length) === 1)!
  return list[(days * step) % list.length]
}

/** The challenge as the menu card shows it, with the target of the level. */
export function challengeText(challenge: Challenge, level: Level): string {
  if (challenge.kind === 'strike') return challenge.text
  const n = challenge.target[level]
  const target = challenge.kind === 'stars' ? `${n} ${n === 1 ? 'star' : 'stars'}` : String(n)
  return challenge.text.replace('{n}', target)
}

/** The round meets the challenge at this level. */
export function challengeMet(challenge: Challenge, level: Level, score: number, stars: number, detail: string): boolean {
  switch (challenge.kind) {
    case 'score': return score >= challenge.target[level]
    case 'time': return score > 0 && score <= challenge.target[level]
    case 'stars': return stars >= challenge.target[level]
    case 'strike': return Number(/^(\d+) strikes?$/.exec(detail)?.[1] ?? 0) > 0
  }
}
