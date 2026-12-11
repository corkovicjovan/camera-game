import { MISSIONS, type MissionKind } from './missions'
import { isGlow, isHat, SHOP, type GlowId, type Hat } from './wardrobe'

/** One saved mission; the progress of a run is not saved. */
export interface SavedMission {
  kind: MissionKind
  goal: number
  reward: number
  done: boolean
}

export interface RunnerSaveData {
  /** Coins to spend in the shop: every coin of every run, plus the mission rewards. */
  bank: number
  /** Ids of the shop items bought (wardrobe.ts SHOP). */
  owned: string[]
  /** The costume worn, or null for none. */
  hat: Hat | null
  glow: GlowId
  /** Arms-only control, chosen in the runner menu. */
  armsOnly: boolean
  /** The three missions of each age preset, and how many each preset has done. */
  missions: [SavedMission[], SavedMission[], SavedMission[]]
  missionsDone: [number, number, number]
}

const STORAGE_KEY = 'camera-game-runner'

/** The runner's coins, wardrobe, missions and arms-only choice, saved in the browser. */
export class RunnerSave {
  readonly data: RunnerSaveData = load()

  write(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data))
    } catch {
      // localStorage unavailable - the progress lasts until the page closes
    }
  }
}

function readStored(): Partial<Record<keyof RunnerSaveData, unknown>> | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Record<keyof RunnerSaveData, unknown>> | null
  } catch {
    // localStorage unavailable or corrupted - start fresh
    return null
  }
}

/** The saved data, checked field by field: a bad or old field falls back to its default. */
function load(): RunnerSaveData {
  const stored = readStored()
  const owned = Array.isArray(stored?.owned) ? stored.owned.filter((id): id is string => SHOP.some((item) => item.id === id)) : []
  const hat = isHat(stored?.hat) && owned.includes(stored.hat) ? stored.hat : null
  const glow = isGlow(stored?.glow) && (stored.glow === 'white' || owned.includes(`glow-${stored.glow}`)) ? stored.glow : 'white'
  const missions = Array.isArray(stored?.missions) ? stored.missions : []
  const done = Array.isArray(stored?.missionsDone) ? stored.missionsDone : []
  const count = (value: unknown) => (typeof value === 'number' && value >= 0 ? Math.floor(value) : 0)
  return {
    bank: count(stored?.bank),
    owned,
    hat,
    glow,
    armsOnly: stored?.armsOnly === true,
    missions: [validMissions(missions[0]), validMissions(missions[1]), validMissions(missions[2])],
    missionsDone: [count(done[0]), count(done[1]), count(done[2])]
  }
}

function validMissions(value: unknown): SavedMission[] {
  if (!Array.isArray(value)) return []
  return value.filter((m): m is SavedMission =>
    typeof m === 'object' && m !== null && m.kind in MISSIONS &&
    typeof m.goal === 'number' && m.goal > 0 && typeof m.reward === 'number' && typeof m.done === 'boolean')
}
