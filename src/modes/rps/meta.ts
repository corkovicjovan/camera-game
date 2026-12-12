import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'rps',
  title: 'Rock Paper Scissors',
  description: 'Rock, paper, scissors, shoot! Beat the robot.',
  art: 'boxing-robot-1',
  card: { color: '#4FD8B0', deep: '#2A9C7C', ink: '#2B2D5B' },
  players: 1,
  // For 4 and up: Easy counts slowly and shows big pictures of the three hands
  age: 3,
  playerCount: 1,
  body: 'hands',
  seated: 'chair',
  order: 28,
  // A sit-close game: the gesture model needs a big, clear hand
  findHint: 'Sit close and hold one hand up near the camera',
  // One hand: the model gives the hand it is surest of, so a second hand does not get in the way
  hands: 1,
  needs: 'hands',
  sprites: ['boxing-robot-1']
}
