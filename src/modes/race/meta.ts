import type { ModeInfo } from '../types'

export const meta: ModeInfo = {
  id: 'race',
  title: 'Sprint Race',
  description: 'Run on the spot. Jump over the hurdles!',
  art: 'race-card',
  card: { color: '#FFD23F', deep: '#E8693F', ink: '#2B2D5B' },
  players: 2,
  age: 5,
  playerCount: 2,
  body: 'jump',
  seated: 'adapted',
  customView: true,
  scoreIsTime: true,
  order: 53,
  findHint: 'Two players: stand side by side, Blue on the left, Pink on the right',
  sprites: ['hills', 'race-hurdle', 'race-trophy', 'star']
}
