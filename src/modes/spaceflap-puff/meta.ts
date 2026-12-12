import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'spaceflap-puff',
  title: 'Space Flap: Puff',
  description: 'Puff your cheeks to fly. Lean to steer. Pop the stars!',
  art: 'spaceflap-card',
  card: { color: '#FF8FC7', deep: '#D45A98' },
  players: 1,
  age: 5,
  playerCount: 1,
  body: 'arms',
  // The face flies the bird and a lean of the shoulders steers: it plays the same from a chair
  seated: 'chair',
  order: 34.5,
  findHint: 'Stand where the camera sees your face and your shoulders',
  faces: 'expressions',
  sprites: ['rock', 'star']
}
