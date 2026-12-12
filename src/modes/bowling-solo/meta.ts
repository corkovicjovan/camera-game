import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'bowling-solo',
  title: 'Solo Bowling',
  description: 'Step to aim, swing your arm low to roll!',
  art: 'bowling-card',
  card: { color: '#FF9F4A', deep: '#D9661F' },
  players: 1,
  age: 5,
  playerCount: 1,
  body: 'body',
  seated: 'adapted',
  customView: true,
  order: 35,
  calibration: ['tpose', 'swing'],
  sprites: ['bowling-ball-blue', 'bowling-ball-pink', 'bowling-pin']
}
