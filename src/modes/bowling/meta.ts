import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'bowling',
  title: 'Bowling Party',
  description: 'Swing your arm low to roll. Knock all pins!',
  art: 'bowling-card',
  card: { color: '#FF9F4A', deep: '#D9661F' },
  players: 2,
  age: 5,
  playerCount: 2,
  body: 'body',
  seated: 'adapted',
  customView: true,
  order: 54,
  findHint: 'Two players: stand side by side, Blue on the left, Pink on the right',
  calibration: ['tpose', 'swing'],
  sprites: ['bowling-ball-blue', 'bowling-ball-pink', 'bowling-pin']
}
