import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'spaceflap',
  title: 'Space Flap',
  description: 'Flap your arms to fly. Lean to steer. Pop the stars!',
  art: 'spaceflap-card',
  card: { color: '#B57BFF', deep: '#7B4FD0' },
  players: 1,
  age: 5,
  playerCount: 1,
  body: 'arms',
  seated: 'chair',
  wideArms: true,
  order: 34,
  findHint: 'Step back so the camera can see both your arms',
  sprites: ['rock', 'star']
}
