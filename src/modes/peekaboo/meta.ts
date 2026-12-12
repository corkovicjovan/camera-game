import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'peekaboo',
  title: 'Peekaboo',
  description: 'Hide behind your hands, then peek out!',
  art: 'mirror-cats',
  card: { color: '#FFD84D', deep: '#E0A400', ink: '#2B2D5B' },
  players: 1,
  age: 3,
  // A second kid can join; the chick plays with each kid in turn
  playerCount: '1-2',
  body: 'arms',
  seated: 'chair',
  maxPeople: 2,
  order: 14,
  findHint: 'Stand where the camera sees your face and your hands. A friend can play too!',
  faces: true,
  sprites: ['balloon-blue', 'balloon-gold', 'balloon-pink', 'heart', 'mirror-cats', 'rr-pup', 'star']
}
