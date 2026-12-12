import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'stars',
  title: 'Catch the Stars',
  description: 'Catch stars and hearts. Dodge clouds and red Xs.',
  art: 'star',
  card: { color: '#FFC93C', deep: '#E89A00', ink: '#2B2D5B' },
  players: 1,
  age: 3,
  playerCount: 1,
  body: 'body',
  seated: 'adapted',
  customView: true,
  order: 10,
  sprites: [
    'heart', 'hills', 'pu-double', 'pu-magnet', 'pu-shield', 'pu-slowmo', 'star', 'storm', 'x'
  ]
}
