import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'archery',
  title: 'Bow Hero',
  description: 'Arm out, pull back, let go to shoot!',
  art: 'archery-card',
  card: { color: '#FFB547', deep: '#E0862A', ink: '#2B2D5B' },
  players: 1,
  age: 7,
  playerCount: 1,
  body: 'arms',
  seated: 'chair',
  customView: true,
  wideArms: true,
  order: 26,
  findHint: 'Step back so the camera can see both your arms',
  calibration: ['tpose', 'reach'],
  sprites: [
    'archery-apple', 'archery-balloon-blue', 'archery-balloon-gold', 'archery-balloon-red',
    'archery-bow', 'archery-scarecrow', 'archery-target', 'hills'
  ]
}
