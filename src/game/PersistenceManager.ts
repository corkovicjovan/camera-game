import type { Medal } from './stickers'

interface Stats {
  best: Record<string, number> // best score per game id (and level, see level.ts bestKey)
  /** Best sticker per game and level: 1 bronze, 2 silver, 3 gold. */
  medals: Record<string, Medal>
  /** The days (YYYY-MM-DD) on which the daily challenge was done; each is a sticker. */
  daily: string[]
  gamesPlayed: number
}

function isMedal(value: unknown): value is Medal {
  return value === 1 || value === 2 || value === 3
}

/** Saves best scores, stickers and daily challenges of one player profile in localStorage. */
export class PersistenceManager {
  private stats: Stats

  /** `key`: the localStorage key of the profile, see Profiles.statsKey. */
  constructor(private key: string) {
    this.stats = this.load()
  }

  /** Reads the scores of another profile. */
  use(key: string): void {
    if (key === this.key) return
    this.key = key
    this.stats = this.load()
  }

  private load(): Stats {
    const stats: Stats = { best: {}, medals: {}, daily: [], gamesPlayed: 0 }
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(this.key) ?? 'null')
      if (!stored || typeof stored !== 'object') return stats
      if ('best' in stored && stored.best && typeof stored.best === 'object') {
        for (const [id, score] of Object.entries(stored.best)) {
          if (typeof score === 'number') stats.best[id] = score
        }
      }
      if ('medals' in stored && stored.medals && typeof stored.medals === 'object') {
        for (const [id, medal] of Object.entries(stored.medals)) {
          if (isMedal(medal)) stats.medals[id] = medal
        }
      }
      if ('daily' in stored && Array.isArray(stored.daily)) {
        stats.daily = stored.daily.filter((day): day is string => typeof day === 'string')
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

  private save(): void {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.stats))
    } catch {
      // localStorage unavailable - fail silently
    }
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
    this.save()
    return isBest
  }

  /** The best sticker of a game at a level (see level.ts bestKey); 0 for none yet. */
  getMedal(id: string): Medal | 0 {
    return this.stats.medals[id] ?? 0
  }

  /** Keeps the stars of a round as a sticker. True when the sticker is new or better. */
  addMedal(id: string, stars: number): boolean {
    if (!isMedal(stars) || stars <= this.getMedal(id)) return false
    this.stats.medals[id] = stars
    this.save()
    return true
  }

  dailyDone(day: string): boolean {
    return this.stats.daily.includes(day)
  }

  markDaily(day: string): void {
    if (this.dailyDone(day)) return
    this.stats.daily.push(day)
    this.save()
  }

  /** How many daily challenges this player has done. */
  get dailyCount(): number {
    return this.stats.daily.length
  }
}
