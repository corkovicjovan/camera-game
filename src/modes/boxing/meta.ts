import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'boxing',
  title: 'Robot Boxing',
  description: 'Punch the glowing spots. Block or dodge!',
  art: 'boxing-card',
  card: { color: '#FF7A59', deep: '#C94A2E' },
  players: 1,
  age: 5,
  playerCount: 1,
  body: 'arms',
  seated: 'chair',
  customView: true,
  order: 25,
  findHint: 'Step back so the camera sees your hands and head',
  sprites: [
    'boxing-glove-1', 'boxing-glove-2', 'boxing-glove-3', 'boxing-glove-player',
    'boxing-robot-1', 'boxing-robot-2', 'boxing-robot-3', 'star'
  ]
}
