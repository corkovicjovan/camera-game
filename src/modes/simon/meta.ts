import { PARTY_PEOPLE, partyActive } from '../../vision/party.ts'
import type { ModeInfo } from '../types'

/**
 * Up to this many friends can play together, as in Freeze Dance. Each more person costs pose
 * time on every camera frame, which a phone feels first. Party mode (vision/party) allows 6.
 */
export const MAX_PLAYERS = 4

export const meta: ModeInfo = {
  id: 'simon',
  title: 'Simon Says',
  description: 'Do the move, but only when Simon says!',
  art: 'star',
  card: { color: '#FFD23F', deep: '#D99A0B', ink: '#2B2D5B' },
  players: 1,
  age: 3,
  playerCount: '1-2',
  body: 'jump',
  seated: 'adapted',
  // Party mode (Settings): up to 6 kids, with MoveNet (vision/party)
  get maxPeople() { return partyActive() ? PARTY_PEOPLE : MAX_PLAYERS },
  wideArms: true,
  order: 43,
  findHint: 'Step back so the camera sees you from head to feet. Friends can play too!',
  sprites: ['heart', 'star']
}
