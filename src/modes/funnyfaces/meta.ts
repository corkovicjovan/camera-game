import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'funnyfaces',
  title: 'Funny Faces',
  description: 'Copy the funny faces: smile, puff, open wide!',
  art: 'rr-pup',
  card: { color: '#FF9E5E', deep: '#E06A2B' },
  players: 1,
  age: 3,
  // A second kid can join; each kid gets a point for each face
  playerCount: '1-2',
  body: 'arms',
  seated: 'chair',
  maxPeople: 2,
  order: 15,
  findHint: 'Stand where the camera sees your face. A friend can play too!',
  faces: 'expressions',
  sprites: ['star', 'heart']
}
