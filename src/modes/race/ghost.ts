import { bestKey, type Level } from '../../game/level'

/**
 * The time trial's ghost: the best run so far, kept in localStorage, one per age preset (the
 * hurdles and stride differ). `trace` is the racer's distance in meters every TRACE_MS of race
 * time (see RaceState), up to the finish line.
 */
export interface Ghost {
  time: number
  trace: number[]
}

const STORAGE_KEY = 'camera-game-race-ghost'

/** Big kid keeps the old key, so older ghosts stay its best run. */
export function loadGhost(level: Level): Ghost | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(bestKey(STORAGE_KEY, level)) ?? 'null')
    if (!stored || typeof stored !== 'object' || !('time' in stored) || !('trace' in stored)) return null
    const { time, trace } = stored
    if (typeof time !== 'number' || !Array.isArray(trace) || !trace.every((d) => typeof d === 'number')) return null
    return { time, trace }
  } catch {
    // localStorage unavailable or corrupted - no ghost
    return null
  }
}

export function saveGhost(ghost: Ghost, level: Level): void {
  try {
    // Centimeters are plenty, and keep the saved run small
    localStorage.setItem(bestKey(STORAGE_KEY, level), JSON.stringify({ time: ghost.time, trace: ghost.trace.map((d) => Math.round(d * 100) / 100) }))
  } catch {
    // localStorage unavailable - fail silently
  }
}
