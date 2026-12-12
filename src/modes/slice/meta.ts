import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'slice',
  title: 'Super Slice',
  description: 'Swipe to slice fruit. Miss the bombs!',
  art: 'slice-watermelon',
  card: { color: '#3DDC97', deep: '#1FA86C', ink: '#2B2D5B' },
  players: 1,
  age: 5,
  playerCount: 1,
  body: 'arms',
  seated: 'chair',
  wideArms: true,
  order: 30,
  findHint: 'Step back so the camera can see your hands',
  sprites: [
    'heart', 'pu-slowmo', 'slice-apple', 'slice-banana', 'slice-bomb', 'slice-orange',
    'slice-pineapple', 'slice-strawberry', 'slice-watermelon', 'star', 'x'
  ]
}
