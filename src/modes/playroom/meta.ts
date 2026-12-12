import type { ModeInfo } from '../types'

/** Kids that can play at once. */
export const MAX_PEOPLE = 4

export const meta: ModeInfo = {
  id: 'playroom',
  title: 'Magic Playroom',
  description: 'Snow, leaves and bubbles play with you. Move, wiggle and shake!',
  art: 'snowflake',
  card: { color: '#7FD3FF', deep: '#4F7FD9', ink: '#2B2D5B' },
  players: 1,
  age: 3,
  playerCount: '1-2',
  body: 'body',
  seated: 'chair',
  maxPeople: MAX_PEOPLE,
  order: 13,
  findHint: 'Step back so the camera sees you. Friends can play too!',
  sprites: ['snowflake']
}
