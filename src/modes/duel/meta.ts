import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'duel',
  title: 'Balloon Battle',
  description: 'Pop balloons in your color. Beat your friend!',
  art: 'balloon-duo',
  card: { color: '#7FD1FF', deep: '#E0609A', ink: '#2B2D5B' },
  players: 2,
  age: 5,
  playerCount: 2,
  body: 'body',
  seated: 'chair',
  order: 50,
  teamShirts: true,
  findHint: 'Two players: stand side by side, Blue on the left, Pink on the right',
  sprites: [
    'balloon-blue', 'balloon-gold', 'balloon-green', 'balloon-ice', 'balloon-orange',
    'balloon-pink', 'balloon-spiky', 'hills', 'star'
  ]
}
