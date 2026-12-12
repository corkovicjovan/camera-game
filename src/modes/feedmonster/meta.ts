import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'feedmonster',
  title: 'Feed the Monster',
  description: 'Hold a real banana, apple or orange up to the monster’s mouth!',
  art: 'slice-banana',
  card: { color: '#B9F27C', deep: '#6FBF2E', ink: '#2B2D5B' },
  players: 1,
  age: 3,
  playerCount: 1,
  body: 'arms',
  seated: 'chair',
  order: 17,
  findHint: 'Stand where the camera sees you and your hands',
  objects: true,
  sprites: ['slice-apple', 'slice-banana', 'slice-orange', 'heart']
}
