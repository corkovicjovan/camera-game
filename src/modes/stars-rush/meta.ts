import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'stars-rush',
  title: 'Star Rush',
  description: 'Catch as many stars as you can in 90 seconds.',
  art: 'star',
  card: { color: '#FF9F1C', deep: '#D46F00', ink: '#2B2D5B' },
  players: 1,
  age: 5,
  playerCount: 1,
  body: 'body',
  seated: 'adapted',
  customView: true,
  order: 11,
  sprites: [
    'heart', 'hills', 'pu-double', 'pu-magnet', 'pu-shield', 'pu-slowmo', 'star', 'storm', 'x'
  ]
}
