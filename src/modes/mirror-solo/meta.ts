import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'mirror-solo',
  title: 'Copy the Coach',
  description: 'Watch the coach strike a pose, then copy it!',
  art: 'mirror-camera',
  card: { color: '#C9B5FF', deep: '#5B47D6', ink: '#2B2D5B' },
  players: 1,
  age: 3,
  playerCount: 1,
  body: 'body',
  feet: true,
  seated: 'adapted',
  wideArms: true,
  order: 47,
  sprites: ['mirror-camera', 'star']
}
