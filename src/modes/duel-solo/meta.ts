import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'duel-solo',
  title: 'Balloon Pop',
  description: 'Pop the blue balloons with your hands or head!',
  art: 'balloon-blue',
  card: { color: '#7FD1FF', deep: '#2569C9', ink: '#2B2D5B' },
  players: 1,
  age: 3,
  playerCount: 1,
  body: 'body',
  seated: 'chair',
  wideArms: true,
  order: 45,
  sprites: [
    'balloon-blue', 'balloon-gold', 'balloon-green', 'balloon-ice', 'balloon-orange',
    'balloon-pink', 'balloon-spiky', 'hills', 'star'
  ]
}
