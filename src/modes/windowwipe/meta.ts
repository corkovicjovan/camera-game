import type { ModeInfo } from '../types'

/** People who can wipe together: a kid and a parent, or two kids. */
export const MAX_PEOPLE = 2

export const meta: ModeInfo = {
  id: 'windowwipe',
  title: 'Window Wipe',
  description: 'Wipe the window clean with your hands. What is hiding?',
  art: 'rr-pup',
  card: { color: '#8FD8FF', deep: '#3F95C9', ink: '#2B2D5B' },
  players: 1,
  age: 3,
  playerCount: '1-2',
  body: 'arms',
  seated: 'chair',
  maxPeople: MAX_PEOPLE,
  order: 12,
  findHint: 'Step back so the camera sees you. A grown-up can help wipe!',
  sprites: [
    'balloon-blue', 'balloon-gold', 'balloon-green', 'balloon-pink', 'boxing-robot-1', 'disco',
    'mirror-cats', 'puppets-candy', 'puppets-cookie', 'puppets-donut', 'puppets-fish',
    'rr-pup', 'slice-apple', 'slice-banana', 'slice-watermelon', 'star'
  ]
}
