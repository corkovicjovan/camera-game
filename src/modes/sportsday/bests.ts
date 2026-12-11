import type { EventId } from './SportsState'

/*
 * The best distance of each Sports Day event, kept in localStorage next to the best score that
 * the shell saves for the whole game (the two events together).
 */

const STORAGE_KEY = 'camera-game-sportsday'

export function loadBests(): Record<EventId, number> {
  const bests: Record<EventId, number> = { longjump: 0, javelin: 0 }
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (stored && typeof stored === 'object') {
      for (const id of Object.keys(bests) as EventId[]) {
        const value = (stored as Record<string, unknown>)[id]
        if (typeof value === 'number' && value > 0) bests[id] = value
      }
    }
  } catch {
    // localStorage unavailable or corrupted - start from 0
  }
  return bests
}

export function saveBests(bests: Record<EventId, number>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bests))
  } catch {
    // localStorage unavailable - the bests last until the page closes
  }
}
