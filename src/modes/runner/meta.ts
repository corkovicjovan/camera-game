import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'runner',
  title: 'Metro Dash',
  description: 'Change lanes, jump and squat to dodge.',
  art: 'coin',
  card: { color: '#FF5D8F', deep: '#C93367' },
  players: 1,
  age: 5,
  playerCount: 1,
  body: 'jump',
  seated: 'adapted',
  customView: true,
  order: 20,
  findHint: 'Step back so the camera sees all of you',
  sprites: [
    'barrier', 'coin', 'heart', 'pu-double', 'pu-magnet', 'pu-shield', 'pu-sneakers', 'rr-bar',
    'rr-pup', 'rr-train-a', 'rr-train-b', 'star', 'volley-palm'
  ]
}
