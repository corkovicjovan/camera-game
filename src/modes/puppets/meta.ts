import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'puppets',
  title: 'Puppet Show',
  description: 'Your hands are puppets. Open wide to chomp!',
  art: 'puppets-card',
  card: { color: '#E8434F', deep: '#B32635' },
  players: 1,
  age: 3,
  playerCount: '1-2',
  body: 'hands',
  seated: 'chair',
  order: 27,
  findHint: 'Hold up your hands so the camera can see them',
  // Every hand is a puppet, so friends can join in
  hands: 4,
  needs: 'hands',
  sprites: [
    'puppets-candy', 'puppets-cherry', 'puppets-cookie', 'puppets-donut', 'puppets-fish',
    'puppets-gold', 'puppets-sock'
  ]
}
