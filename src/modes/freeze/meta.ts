import { PARTY_PEOPLE, partyActive } from '../../vision/party.ts'
import type { ModeInfo } from '../types'

/** Up to this many friends can dance together; Party mode (vision/party) allows 6. */
export const MAX_PLAYERS = 4

export const meta: ModeInfo = {
  id: 'freeze',
  title: 'Freeze Dance',
  description: 'Dance to the music. When it stops, freeze!',
  art: 'snowflake',
  card: { color: '#4FB6F0', deep: '#2368B8' },
  players: 1,
  age: 3,
  playerCount: '1-2',
  body: 'body',
  seated: 'chair',
  // Party mode (Settings): up to 6 kids, with MoveNet (vision/party)
  get maxPeople() { return partyActive() ? PARTY_PEOPLE : MAX_PLAYERS },
  order: 42,
  findHint: 'Step back so the camera sees you. Friends can dance too!',
  sprites: ['heart', 'snowflake']
}
