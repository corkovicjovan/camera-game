import type { ModeInfo } from '../types'

/** Two kids side by side share one wall; each gets a hole of their own. */
export const MAX_PLAYERS = 2

export const meta: ModeInfo = {
  id: 'shapewall',
  title: 'Shape Wall',
  description: 'A wall with a hole is coming! Make the same shape to fit through.',
  art: 'shapewall-card',
  card: { color: '#FF8A3D', deep: '#C9541A' },
  players: 1,
  age: 5,
  playerCount: '1-2',
  body: 'body',
  seated: 'adapted',
  maxPeople: MAX_PLAYERS,
  order: 44,
  findHint: 'Step back so the camera sees you. A friend can join!',
  sprites: ['star']
}
