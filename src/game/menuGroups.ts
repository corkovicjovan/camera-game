import type { Level } from './level'

/**
 * The rows of the menu: each game sits in one row, so a kid finds a game by what it is
 * about. The ids are the game ids of src/modes; a row shows its games in this order.
 * A game that is in no row goes to the last row, "More games", so a new game always shows.
 */
export interface MenuGroup {
  id: string
  label: string
  icon: string
  games: readonly string[]
}

export const MENU_GROUPS: readonly MenuGroup[] = [
  { id: 'little', label: 'Little ones', icon: '🐣', games: ['stars', 'playroom', 'windowwipe', 'puppets'] },
  { id: 'catch', label: 'Move and catch', icon: '⭐', games: ['stars-rush', 'slice', 'duel-solo', 'bodybop', 'boxing'] },
  { id: 'dance', label: 'Dance and music', icon: '🎵', games: ['dance', 'freeze', 'beatblocks', 'mirror-solo'] },
  { id: 'sports', label: 'Sports', icon: '🏅', games: ['sportsday', 'goalie', 'archery', 'volley-solo', 'race-solo', 'bowling-solo'] },
  { id: 'adventure', label: 'Run, jump and fly', icon: '🚀', games: ['runner', 'spaceflap', 'shapewall'] },
  { id: 'together', label: 'Play together', icon: '👫', games: ['duel', 'volley', 'mirror', 'race', 'bowling'] }
]

const MORE: Omit<MenuGroup, 'games'> = { id: 'more', label: 'More games', icon: '🎮' }

/**
 * The rows with the games that exist, in menu order. `games` is every game in menu order.
 * Little ones comes first for the Little age preset and last for the others.
 */
export function menuRows<T extends { id: string }>(games: readonly T[], level: Level): { group: Omit<MenuGroup, 'games'>; games: T[] }[] {
  const byId = new Map(games.map((game) => [game.id, game]))
  const placed = new Set<string>()
  const rows: { group: Omit<MenuGroup, 'games'>; games: T[] }[] = MENU_GROUPS.map((group) => {
    const row = group.games.flatMap((id) => byId.get(id) ?? [])
    for (const game of row) placed.add(game.id)
    return { group, games: row }
  })
  const little = rows.findIndex((row) => row.group.id === 'little')
  if (level !== 0) rows.push(...rows.splice(little, 1))
  const rest = games.filter((game) => !placed.has(game.id))
  if (rest.length > 0) rows.push({ group: MORE, games: rest })
  return rows.filter((row) => row.games.length > 0)
}
