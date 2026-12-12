import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'showfind',
  title: 'Show and Find',
  description: 'Find the thing the voice asks for and hold it up!',
  art: 'mirror-camera',
  card: { color: '#7FD4FF', deep: '#3A9FD6', ink: '#2B2D5B' },
  players: 1,
  age: 3,
  // A second kid can help: the thing counts in the hands of either kid
  playerCount: '1-2',
  body: 'arms',
  seated: 'chair',
  maxPeople: 2,
  order: 16,
  findHint: 'Stand where the camera sees you and your hands. A friend can help!',
  objects: true,
  sprites: ['slice-apple', 'slice-banana', 'slice-orange', 'star']
}
