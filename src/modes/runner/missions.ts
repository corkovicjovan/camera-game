import type { Level } from '../../game/level'
import type { Tuning } from './levels'
import type { RunnerWorld } from './RunnerState'
import type { RunnerSave, SavedMission } from './save'
import { t, type TextKey } from './text'

/*
 * Missions: three goals for one run, such as "Collect 50 coins". A goal counts within one run.
 * A mission that is done pays coins into the shop bank, and the next run brings a new one in
 * its place. The goals grow with each three missions done (up to the last tier), and the age
 * preset scales them (levels.ts `missionScale`). Each age preset keeps its own three missions.
 */

export type MissionKind = 'coins' | 'hurdles' | 'bars' | 'trains' | 'meters' | 'powers'

interface MissionInfo {
  /** Goal for each tier at Big kid. */
  readonly goals: readonly number[]
  /** Key of its text in text.ts, with the goal as `n`. */
  readonly text: TextKey
  /** Sprite drawn next to the mission. */
  readonly icon: string
  /** What the world counted this run. */
  readonly count: (world: RunnerWorld) => number
}

export const MISSIONS: Record<MissionKind, MissionInfo> = {
  coins: { goals: [30, 50, 80, 120, 160], text: 'mission.coins', icon: 'coin', count: (w) => w.coins },
  hurdles: { goals: [4, 8, 12, 18, 25], text: 'mission.hurdles', icon: 'barrier', count: (w) => w.hurdlesJumped },
  bars: { goals: [3, 6, 10, 14, 20], text: 'mission.bars', icon: 'rr-bar', count: (w) => w.barsDucked },
  trains: { goals: [1, 2, 3, 5, 7], text: 'mission.trains', icon: 'rr-train-a', count: (w) => w.trainsRidden },
  meters: { goals: [300, 500, 800, 1200, 2000], text: 'mission.meters', icon: 'star', count: (w) => w.distance },
  powers: { goals: [1, 2, 3, 4, 5], text: 'mission.powers', icon: 'pu-magnet', count: (w) => w.powersGrabbed }
}

/** Seated play: missions that name a jump or a squat say what the arms do instead. */
const SEATED_TEXT: Partial<Record<MissionKind, TextKey>> = {
  hurdles: 'mission.hurdlesSeated',
  bars: 'mission.barsSeated'
}

/** The text of a mission, such as "Collect 50 coins", in the language of the player. */
export function missionText(mission: SavedMission, seated = false): string {
  const key = seated ? SEATED_TEXT[mission.kind] ?? MISSIONS[mission.kind].text : MISSIONS[mission.kind].text
  return t(key, { n: mission.goal })
}
const KINDS = Object.keys(MISSIONS) as MissionKind[]
const TIERS = MISSIONS.coins.goals.length
/** Coins a mission pays at Big kid: this much, plus this much per tier. */
const REWARD = 40
const REWARD_PER_TIER = 20
/** Missions shown at a time. */
export const MISSION_SLOTS = 3

export interface ActiveMission {
  readonly saved: SavedMission
  /** Progress this run, up to the goal. */
  progress: number
  /** Done during this run, and when (the check mark pops). */
  doneNow: boolean
  doneAt: number
}

export class Missions {
  readonly active: ActiveMission[] = []

  constructor(private readonly save: RunnerSave) {}

  /**
   * The missions for a new run: the missions done in an earlier run make room for new ones.
   * Kinds that the age preset cannot play (bars at Little) are left out.
   */
  start(level: Level, tuning: Tuning): void {
    const data = this.save.data
    const allowed = KINDS.filter((kind) => kind !== 'bars' || tuning.bars)
    const kept = data.missions[level].filter((m) => !m.done && allowed.includes(m.kind))
    while (kept.length < MISSION_SLOTS) {
      const tier = Math.min(TIERS - 1, Math.floor(data.missionsDone[level] / MISSION_SLOTS))
      const free = allowed.filter((kind) => !kept.some((m) => m.kind === kind))
      const kind = free[Math.floor(Math.random() * free.length)]
      let goal = Math.max(1, Math.round(MISSIONS[kind].goals[tier] * tuning.missionScale))
      // A run with a finish line never gets longer than the finish
      if (kind === 'meters' && tuning.finishMeters > 0) goal = Math.min(goal, Math.round(tuning.finishMeters * 0.8 / 100) * 100)
      if (kind === 'meters') goal = Math.max(100, Math.round(goal / 100) * 100)
      const reward = Math.round((REWARD + REWARD_PER_TIER * tier) * tuning.missionScale / 5) * 5
      kept.push({ kind, goal, reward, done: false })
    }
    data.missions[level] = kept
    this.save.write()
    this.active.length = 0
    for (const saved of kept) this.active.push({ saved, progress: 0, doneNow: false, doneAt: 0 })
  }

  /** Counts the run so far; returns the mission that got done now, or null. Saves at once. */
  update(world: RunnerWorld, level: Level, now: number): ActiveMission | null {
    for (const mission of this.active) {
      const { saved } = mission
      if (saved.done) continue
      mission.progress = Math.min(saved.goal, Math.floor(MISSIONS[saved.kind].count(world)))
      if (mission.progress < saved.goal) continue
      saved.done = true
      mission.doneNow = true
      mission.doneAt = now
      const data = this.save.data
      data.missionsDone[level]++
      data.bank += saved.reward
      this.save.write()
      return mission
    }
    return null
  }

  /** Missions done during this run. */
  get doneThisRun(): number {
    return this.active.filter((m) => m.doneNow).length
  }

  /** All the missions on the board are done. */
  get allDone(): boolean {
    return this.active.every((m) => m.saved.done)
  }
}
