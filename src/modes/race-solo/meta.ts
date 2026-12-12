import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'race-solo',
  title: 'Race the Clock',
  description: 'Run on the spot. Beat your best time!',
  art: 'race-trophy',
  card: { color: '#FFD23F', deep: '#E0A100', ink: '#2B2D5B' },
  players: 1,
  age: 5,
  playerCount: 1,
  body: 'jump',
  seated: 'adapted',
  customView: true,
  scoreIsTime: true,
  order: 48,
  sprites: ['hills', 'race-hurdle', 'race-trophy', 'star']
}
