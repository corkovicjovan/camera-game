import type { ModeInfo } from '../modes/types'

/**
 * Why a phone held upright must turn sideways for a game: 'two' for 2-player games, 'friends'
 * when friends can join (`maxPeople`), 'arms' for wide arm moves (`wideArms`). A phone held
 * upright shows only about 60 % of the view width. The module reads no browser API, so
 * `node --test` can test it.
 */
export type RotateReason = 'two' | 'friends' | 'arms'

/** The reason to ask, or null when the game fits a phone held upright. */
export function rotateReason(mode: Pick<ModeInfo, 'players' | 'maxPeople' | 'wideArms' | 'needs'>): RotateReason | null {
  if (mode.needs === 'hands') return null
  if (mode.players === 2) return 'two'
  if ((mode.maxPeople ?? mode.players) > 1) return 'friends'
  return mode.wideArms ? 'arms' : null
}
