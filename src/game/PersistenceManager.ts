import type { GameStats, GameMode } from './types'

const STORAGE_KEY = 'camera-game-stats'

const DEFAULT_STATS: GameStats = {
  starsHighScore: 0,
  starsMaxLevel: 1,
  starsMaxCombo: 0,
  runnerHighScore: 0,
  runnerHighLevel: 1,
  totalPlayTime: 0,
  gamesPlayed: 0
}

export class PersistenceManager {
  private stats: GameStats

  constructor() {
    this.stats = this.loadStats()
  }

  private loadStats(): GameStats {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        // Merge with defaults in case new fields were added
        return { ...DEFAULT_STATS, ...parsed }
      }
    } catch {
      // localStorage unavailable or corrupted - use defaults
    }
    return { ...DEFAULT_STATS }
  }

  private saveStats(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.stats))
    } catch {
      // localStorage unavailable - fail silently
    }
  }

  getStats(): GameStats {
    return { ...this.stats }
  }

  getHighScore(mode: GameMode): number {
    return mode === 'stars' ? this.stats.starsHighScore : this.stats.runnerHighScore
  }

  getHighLevel(mode: GameMode): number {
    return mode === 'stars' ? this.stats.starsMaxLevel : this.stats.runnerHighLevel
  }

  updateStarsScore(score: number, level: number, maxCombo: number): boolean {
    let isNewHighScore = false

    if (score > this.stats.starsHighScore) {
      this.stats.starsHighScore = score
      isNewHighScore = true
    }

    if (level > this.stats.starsMaxLevel) {
      this.stats.starsMaxLevel = level
    }

    if (maxCombo > this.stats.starsMaxCombo) {
      this.stats.starsMaxCombo = maxCombo
    }

    this.stats.gamesPlayed++
    this.saveStats()
    return isNewHighScore
  }

  updateRunnerScore(score: number, level: number): boolean {
    let isNewHighScore = false

    if (score > this.stats.runnerHighScore) {
      this.stats.runnerHighScore = score
      isNewHighScore = true
    }

    if (level > this.stats.runnerHighLevel) {
      this.stats.runnerHighLevel = level
    }

    this.stats.gamesPlayed++
    this.saveStats()
    return isNewHighScore
  }

  addPlayTime(seconds: number): void {
    this.stats.totalPlayTime += seconds
    this.saveStats()
  }
}
