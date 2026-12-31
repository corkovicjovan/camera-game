import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'mirror',
  title: 'Copy Cat',
  description: 'Strike a pose. Your friend has to copy it!',
  art: 'mirror-cats',
  card: { color: '#C9B5FF', deep: '#7F5FD9', ink: '#2B2D5B' },
  players: 2,
  age: 5,
  playerCount: 2,
  body: 'body',
  feet: true,
  seated: 'adapted',
  order: 52,
  findHint: 'Two players: stand side by side, Blue on the left, Pink on the right',
  sprites: ['mirror-camera', 'star']
}
