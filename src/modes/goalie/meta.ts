import type { ModeInfo } from '../types'

/** A second kid can join; the shots then take turns between them. */
export const MAX_PLAYERS = 2

export const meta: ModeInfo = {
  id: 'goalie',
  title: 'Goalie',
  description: 'Stop the balls with your hands, head or body!',
  art: 'goalie-card',
  card: { color: '#3DDC97', deep: '#1E9E63', ink: '#2B2D5B' },
  players: 1,
  age: 5,
  playerCount: '1-2',
  body: 'body',
  seated: 'adapted',
  maxPeople: MAX_PLAYERS,
  order: 33,
  findHint: 'Step back so the camera sees you. A friend can play too!',
  sprites: []
}
