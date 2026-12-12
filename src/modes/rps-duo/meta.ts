import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'rps-duo',
  title: 'Rock Paper Scissors Duel',
  description: 'Rock, paper, scissors, shoot! Beat your friend.',
  art: 'boxing-glove-player',
  card: { color: '#7FD1FF', deep: '#E0609A', ink: '#2B2D5B' },
  players: 2,
  age: 3,
  playerCount: 2,
  body: 'hands',
  seated: 'chair',
  order: 55,
  findHint: 'Two players: sit side by side, Blue on the left, Pink on the right. Hold one hand up each',
  // One hand each, and room for a second hand that a kid holds up as well
  hands: 4,
  needs: 'hands',
  sprites: []
}
