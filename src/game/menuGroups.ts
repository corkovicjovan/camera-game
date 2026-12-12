import type { BodyNeed, GameAge, PlayerCount } from '../modes/types'
import { t } from '../i18n/index.ts'

/**
 * The rows of the menu: each game sits in one row, so a kid finds a game by what it is
 * about. The ids are the game ids of src/modes; a row shows its games in this order.
 * A game that is in no row goes to the last row, "More games", so a new game always shows.
 * The menu shows every game. Only the optional menu filter of Settings hides games; the
 * difficulty (level.ts) never changes the menu.
 */
export interface MenuGroup {
  id: string
  /** In the language of the screen. */
  readonly label: string
  icon: string
  games: readonly string[]
}

export const MENU_GROUPS: readonly MenuGroup[] = [
  { id: 'catch', get label() { return t('row.catch') }, icon: '⭐', games: ['stars-rush', 'slice', 'duel-solo', 'bodybop', 'boxing'] },
  { id: 'dance', get label() { return t('row.dance') }, icon: '🎵', games: ['dance', 'freeze', 'simon', 'beatblocks', 'mirror-solo'] },
  { id: 'sports', get label() { return t('row.sports') }, icon: '🏅', games: ['sportsday', 'goalie', 'archery', 'volley-solo', 'race-solo', 'bowling-solo'] },
  { id: 'adventure', get label() { return t('row.adventure') }, icon: '🚀', games: ['runner', 'spaceflap', 'spaceflap-puff', 'toyhero', 'shapewall'] },
  { id: 'together', get label() { return t('row.together') }, icon: '👫', games: ['duel', 'volley', 'mirror', 'race', 'bowling', 'rps-duo'] },
  { id: 'little', get label() { return t('row.little') }, icon: '🐣', games: ['stars', 'playroom', 'windowwipe', 'peekaboo', 'funnyfaces', 'showfind', 'feedmonster', 'puppets', 'rps'] }
]

const MORE: Omit<MenuGroup, 'games'> = { id: 'more', get label() { return t('row.more') }, icon: '🎮' }

/** What the menu filter and the badges read of a game (ModeInfo has these fields). */
export interface MenuGame {
  id: string
  age: GameAge
  playerCount: PlayerCount
}

/** The menu filter of Settings: the age of the kids and how many play. */
export interface MenuFilter {
  age: GameAge
  players: 1 | 2
}

/** A game fits when the kids are old enough for it and it takes that many players. */
export function gameFits(game: MenuGame, filter: MenuFilter): boolean {
  if (game.age > filter.age) return false
  return game.playerCount === '1-2' || game.playerCount === filter.players
}

/**
 * The rows with the games that exist, in menu order. `games` is every game in menu order.
 * With a filter, only the fitting games show; a row without a fitting game goes away.
 */
export function menuRows<T extends MenuGame>(games: readonly T[], filter: MenuFilter | null = null): { group: Omit<MenuGroup, 'games'>; games: T[] }[] {
  const shown = filter ? games.filter((game) => gameFits(game, filter)) : games
  const byId = new Map(shown.map((game) => [game.id, game]))
  const placed = new Set<string>()
  const rows: { group: Omit<MenuGroup, 'games'>; games: T[] }[] = MENU_GROUPS.map((group) => {
    const row = group.games.flatMap((id) => byId.get(id) ?? [])
    for (const game of row) placed.add(game.id)
    return { group, games: row }
  })
  const rest = shown.filter((game) => !placed.has(game.id))
  if (rest.length > 0) rows.push({ group: MORE, games: rest })
  return rows.filter((row) => row.games.length > 0)
}

// The badges, the filter bar and the filter choices. Their text comes from src/i18n, in the
// language of the screen.

export interface Badge {
  icon: string
  text: string
  /** The full words for a screen reader and the tooltip. */
  label: string
}

export function ageBadge(age: GameAge): Badge {
  return { icon: '🎂', text: `${age}+`, label: t('badge.age', { n: age }) }
}

export const PLAYER_BADGES: Record<PlayerCount, Badge> = {
  1: { icon: '👤', text: '1', get label() { return t('badge.players.1') } },
  2: { icon: '👥', text: '2', get label() { return t('badge.players.2') } },
  '1-2': { icon: '👥', text: '1–2', get label() { return t('badge.players.1-2') } }
}

export const BODY_BADGES: Record<BodyNeed, Badge> = {
  hands: { icon: '✋', get text() { return t('badge.hands') }, get label() { return t('badge.hands.label') } },
  arms: { icon: '💪', get text() { return t('badge.arms') }, get label() { return t('badge.arms.label') } },
  body: { icon: '🕺', get text() { return t('badge.body') }, get label() { return t('badge.body.label') } },
  jump: { icon: '🦘', get text() { return t('badge.jump') }, get label() { return t('badge.jump.label') } }
}

/**
 * With "I play sitting down" on, it stands in for the body badge on a game made for standing
 * (game/seated); the game still plays, with moves of the upper body.
 */
export const STANDING_BADGE: Badge = {
  icon: '🧍', get text() { return t('badge.standing') }, get label() { return t('badge.standing.label') }
}

/** The age choices of the filter: the badge text and the ages it is for. */
export const FILTER_AGES: readonly { age: GameAge; ages: string }[] = [
  { age: 3, get ages() { return t('settings.age.3') } },
  { age: 5, get ages() { return t('settings.age.5') } },
  { age: 7, get ages() { return t('settings.age.7') } }
]

export function playersText(players: 1 | 2): string {
  return t('players.count', { n: players })
}

/** The filter bar on the menu: "Filter on: 5+ · 1 player". */
export function filterText(filter: MenuFilter): string {
  return t('menu.filterOn', { age: filter.age, players: playersText(filter.players) })
}

