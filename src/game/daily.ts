import { t, type ShellKey } from '../i18n'
import type { Level, PerLevel } from './level'

/*
 * Daily challenge: one game and one target per day, picked from the local date, so every
 * device shows the same challenge on the same day without a server. Done once per player
 * profile and day; it gives a gold sticker in the sticker book.
 */

type Goal =
  /** A score of at least the target. */
  | { kind: 'score'; target: PerLevel; text: ShellKey }
  /** A race time of at most the target, in seconds. */
  | { kind: 'time'; target: PerLevel; text: ShellKey }
  /** At least this many stars on the game-over panel. */
  | { kind: 'stars'; target: PerLevel; text: ShellKey }
  /** A strike in a bowling round (`strikes` of the round result). */
  | { kind: 'strike'; text: ShellKey }

export type Challenge = Goal & { game: string }

/**
 * `text` is the key of the menu text (src/i18n/en.ts): `{n}` is the target of the level, `{stars}`
 * the target in stars, `{game}` the title of the game.
 */
const STARS: PerLevel = [1, 2, 3]
const CHALLENGES: readonly Challenge[] = [
  { game: 'stars', kind: 'score', target: [20, 40, 60], text: 'daily.catchStars' },
  { game: 'bowling-solo', kind: 'strike', text: 'daily.strike' },
  { game: 'stars-rush', kind: 'score', target: [15, 25, 40], text: 'daily.score' },
  { game: 'slice', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'volley-solo', kind: 'score', target: [3, 8, 12], text: 'daily.keepUp' },
  { game: 'dance', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'archery', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'race-solo', kind: 'time', target: [58, 45, 40], text: 'daily.raceTime' },
  { game: 'goalie', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'freeze', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'runner', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'bodybop', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'windowwipe', kind: 'stars', target: [1, 1, 1], text: 'daily.findAll' },
  { game: 'spaceflap', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'duel-solo', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'shapewall', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'boxing', kind: 'stars', target: STARS, text: 'daily.getStars' },
  { game: 'beatblocks', kind: 'stars', target: STARS, text: 'daily.getStars' }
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

/** The challenge as the menu card shows it, with the target of the level and the title of its game. */
export function challengeText(challenge: Challenge, level: Level, game: string): string {
  if (challenge.kind === 'strike') return t(challenge.text, { game })
  const n = challenge.target[level]
  return t(challenge.text, { n, stars: t('daily.stars', { n }), game })
}

/** The round meets the challenge at this level. */
export function challengeMet(challenge: Challenge, level: Level, score: number, stars: number, strikes: number): boolean {
  switch (challenge.kind) {
    case 'score': return score >= challenge.target[level]
    case 'time': return score > 0 && score <= challenge.target[level]
    case 'stars': return stars >= challenge.target[level]
    case 'strike': return strikes > 0
  }
}
