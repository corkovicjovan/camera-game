const STORAGE_KEY = 'camera-game-stats'

interface Stats {
  best: Record<string, number> // best score per game id
  gamesPlayed: number
}

/** Saves best scores per game in localStorage. */
export class PersistenceManager {
  private readonly stats: Stats = this.load()

  private load(): Stats {
    const stats: Stats = { best: {}, gamesPlayed: 0 }
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
      if (!stored || typeof stored !== 'object') return stats
      if ('best' in stored && stored.best && typeof stored.best === 'object') {
        for (const [id, score] of Object.entries(stored.best)) {
          if (typeof score === 'number') stats.best[id] = score
        }
      }
      // Scores saved before the games had their own folders
      if ('starsHighScore' in stored && typeof stored.starsHighScore === 'number') {
        stats.best.stars ??= stored.starsHighScore
      }
      if ('runnerHighScore' in stored && typeof stored.runnerHighScore === 'number') {
        stats.best.runner ??= stored.runnerHighScore
      }
      if ('gamesPlayed' in stored && typeof stored.gamesPlayed === 'number') {
        stats.gamesPlayed = stored.gamesPlayed
      }
    } catch {
      // localStorage unavailable or corrupted - use defaults
    }
    return stats
  }

  getBest(id: string): number {
    return this.stats.best[id] ?? 0
  }

  /**
   * Records a finished round. Returns true for a new best score. With `lowest` (race times),
   * the lowest score above 0 is the best.
   */
  submit(id: string, score: number, record: boolean = true, lowest: boolean = false): boolean {
    this.stats.gamesPlayed++
    const best = this.getBest(id)
    const isBest = record && (lowest ? score > 0 && (best === 0 || score < best) : score > best)
    if (isBest) this.stats.best[id] = score
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.stats))
    } catch {
      // localStorage unavailable - fail silently
    }
    return isBest
  }
}
